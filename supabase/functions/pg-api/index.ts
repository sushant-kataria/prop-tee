import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
import { buildModelList, generateWithFallback } from "./gemini.ts";
import { isKycPending, mobileKey, phoneMatches } from "./kyc.ts";

const WORKOS_CLIENT_ID =
  Deno.env.get("WORKOS_CLIENT_ID") || "client_01M0BQQ014XD4ZCKA9MCA0AG7N";
const WORKOS_API_KEY = Deno.env.get("WORKOS_API_KEY") || "";
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") || "";

const DEFAULT_ADMIN_EMAILS = [
  "admin@ashirwadpg.com",
  "sushantkat@gmail.com",
  "sudhirkataria8765@gmail.com",
];
const EXTRA_ADMIN_EMAILS = (Deno.env.get("ADMIN_EMAILS") || "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);
const ADMIN_EMAILS = new Set([...DEFAULT_ADMIN_EMAILS, ...EXTRA_ADMIN_EMAILS]);
// View-only staff logins (the PG caretaker). Kept in the CARETAKER_EMAILS secret,
// comma separated, so the address is not written in this public repo. These
// logins can read rooms, tenants, payments and room history and nothing else:
// every other route answers 403 (see the caretaker gate after authenticateRequest).
const CARETAKER_EMAILS = new Set(
  (Deno.env.get("CARETAKER_EMAILS") || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);
/** Addresses that may never be used for a tenant record or tenant login. */
function isReservedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const e = email.toLowerCase().trim();
  return ADMIN_EMAILS.has(e) || CARETAKER_EMAILS.has(e);
}
/** Tables a caretaker may read through GET /admin/table. */
const CARETAKER_TABLES = new Set(["rooms", "tenants", "payments", "room_history"]);
/** Tenant fields a caretaker never receives (ID scans, private details, login links). */
const CARETAKER_HIDDEN_TENANT_FIELDS = [
  "email",
  "auth_user_id",
  "workos_user_id",
  "address",
  "home_address",
  "photo",
  "id_type_1",
  "id_file_1",
  "id_type_2",
  "id_file_2",
  "office_name",
  "office_address",
  "father_name",
  "emergency_name",
  "emergency_phone",
  "notes",
  "application_token",
  "application_submitted_at",
  "rejected_at",
  "approved_at",
  "has_photo",
  "has_id_file_1",
  "has_id_file_2",
];
/**
 * Whether the KYC form is still to be filled goes out as one yes/no value, worked
 * out here because the fields it depends on are the ones being removed.
 */
function caretakerTenantRow(row: any) {
  const out: Record<string, unknown> = { ...row, kyc_pending: isKycPending(row) };
  for (const f of CARETAKER_HIDDEN_TENANT_FIELDS) delete out[f];
  return out;
}
/** Tenant columns too big for lists: the photo and the two ID scans (about 7 MB in all). */
const TENANT_HEAVY_COLUMNS = ["photo", "id_file_1", "id_file_2"] as const;
/**
 * Every other tenants column, for list loads. Postgres then never reads the big
 * columns at all. Add a new tenants column here too, or lists won't show it.
 */
function depositMethod(value: unknown): string {
  if (value === "Cash" || value === "UPI" || value === "Bank transfer") return value;
  throw new HttpError("Confirm how the ₹2,000 deposit was paid. Refresh the app if this option is missing.", 400);
}

const TENANT_LIST_COLUMNS = [
  "deposit_amount", "deposit_received_at", "deposit_method", "deposit_refunded_at", "deposit_refund_method",
  "id", "owner_id", "name", "roomNumber", "joinDate", "status", "rentStatus",
  "phone", "email", "rentAmount", "created_at", "auth_user_id", "address",
  "application_status", "id_type_1", "id_type_2", "home_address",
  "emergency_name", "emergency_phone", "office_name", "office_address",
  "father_name", "workos_user_id", "rejected_at", "approved_at", "left_date",
  "notes", "application_token", "application_submitted_at", "followup_date",
  "followup_label", "occupancy", "uses_geyser", "rent_override",
].join(",");

/** Adds has_photo / has_id_file_1 / has_id_file_2 to list rows, without reading the files. */
async function withHeavyFlags(rows: any[]): Promise<any[]> {
  const present: Record<string, Set<string>> = {};
  await Promise.all(
    TENANT_HEAVY_COLUMNS.map(async (col) => {
      const { data, error } = await supabaseAdmin
        .from("tenants")
        .select("id")
        .not(col, "is", null)
        .neq(col, "");
      if (error) throw new HttpError(error.message, 500);
      present[col] = new Set((data || []).map((r: any) => String(r.id)));
    })
  );
  return rows.map((r) => ({
    ...r,
    photo: null,
    id_file_1: null,
    id_file_2: null,
    has_photo: present.photo.has(String(r.id)),
    has_id_file_1: present.id_file_1.has(String(r.id)),
    has_id_file_2: present.id_file_2.has(String(r.id)),
  }));
}
const AI_ADMIN_EMAILS = new Set([
  "sudhirkataria8765@gmail.com",
  "sushantkat@gmail.com",
]);
const GEMINI_MODEL = Deno.env.get("GEMINI_MODEL") || "gemini-3.1-flash-lite";
// Tried in order when the main model is busy or not available to this key.
const GEMINI_FALLBACK_MODELS = (
  Deno.env.get("GEMINI_FALLBACK_MODELS") || "gemini-3.5-flash-lite,gemini-3.5-flash"
).split(",");

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const JWKS = createRemoteJWKSet(
  new URL(`https://api.workos.com/sso/jwks/${WORKOS_CLIENT_ID}`)
);

const workosUserEmailCache = new Map<
  string,
  { email: string; expiresAt: number }
>();

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-workos-token",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  // Lets the phone skip the extra permission check before each call for a day
  // (browsers cap it lower, Chrome at 2 hours).
  "Access-Control-Max-Age": "86400",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function errResponse(message: string, status = 400): Response {
  return json({ error: message }, status);
}

async function resolveWorkosEmail(
  sub: string,
  jwtPayload: Record<string, unknown>
): Promise<string | null> {
  if (
    typeof jwtPayload.email === "string" &&
    jwtPayload.email.includes("@") &&
    jwtPayload.email_verified === true
  ) {
    return jwtPayload.email.toLowerCase().trim();
  }

  const cached = workosUserEmailCache.get(sub);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.email;
  }

  if (!WORKOS_API_KEY) return null;

  try {
    const res = await fetch(
      `https://api.workos.com/user_management/users/${encodeURIComponent(sub)}`,
      {
        headers: { Authorization: `Bearer ${WORKOS_API_KEY}` },
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const email =
      data?.email_verified === true && typeof data.email === "string" ? data.email.toLowerCase().trim() : null;
    if (email) {
      workosUserEmailCache.set(sub, {
        email,
        expiresAt: Date.now() + 5 * 60 * 1000,
      });
    }
    return email;
  } catch (e) {
    console.error("Failed to fetch WorkOS user email:", e);
    return null;
  }
}

interface VerifiedCaller {
  workosUserId: string;
  email: string | null;
  role: "owner" | "tenant" | "caretaker";
}

async function authenticateRequest(req: Request): Promise<VerifiedCaller> {
  const token = req.headers.get("x-workos-token")?.trim();
  if (!token) {
    throw new HttpError("Missing WorkOS authentication token.", 401);
  }

  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(token, JWKS);
    payload = verified.payload as Record<string, unknown>;
  } catch (e) {
    console.error("WorkOS JWT verification failed:", e);
    throw new HttpError("Invalid or expired session. Please sign in again.", 401);
  }

  const sub = typeof payload.sub === "string" ? payload.sub : "";
  if (!sub) {
    throw new HttpError("Token missing subject claim.", 401);
  }

  const verifiedEmail = await resolveWorkosEmail(sub, payload);

  // Checked first, so a caretaker login can never be treated as owner or tenant.
  if (verifiedEmail && CARETAKER_EMAILS.has(verifiedEmail)) {
    return { workosUserId: sub, email: verifiedEmail, role: "caretaker" };
  }

  const { data: adminRow, error: adminErr } = await supabaseAdmin
    .from("app_admins")
    .select("workos_user_id, email")
    .eq("workos_user_id", sub)
    .maybeSingle();

  if (adminErr) {
    console.error("app_admins lookup error:", adminErr);
    throw new HttpError("Authorization lookup failed.", 500);
  }

  if (adminRow) {
    return {
      workosUserId: sub,
      email: verifiedEmail || adminRow.email || null,
      role: "owner",
    };
  }

  if (verifiedEmail && ADMIN_EMAILS.has(verifiedEmail)) {
    await supabaseAdmin
      .from("app_admins")
      .upsert(
        { workos_user_id: sub, email: verifiedEmail },
        { onConflict: "workos_user_id" }
      );
    return { workosUserId: sub, email: verifiedEmail, role: "owner" };
  }

  if (!verifiedEmail) throw new HttpError("Verify your email before signing in.", 403);
  return { workosUserId: sub, email: verifiedEmail, role: "tenant" };
}

class HttpError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

// Prepare a passwordless identity, never a session. Only verified sign-in links it.
async function prepareResident(email: string) {
  if (!WORKOS_API_KEY || isReservedEmail(email) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
  try {
    const { data: row, error } = await supabaseAdmin.from("tenants")
      .select("status,application_status,application_submitted_at,workos_user_id")
      .eq("email", email).maybeSingle();
    if (error || !row || row.workos_user_id || row.status === "Left" ||
        row.application_status === "rejected" ||
        (!row.application_submitted_at && row.application_status !== "approved")) return;

    const url = "https://api.workos.com/user_management/users";
    const headers = { Authorization: "Bearer " + WORKOS_API_KEY, "Content-Type": "application/json" };
    const signal = AbortSignal.timeout(4500);
    const lookup = await fetch(url + "?email=" + encodeURIComponent(email), { headers, signal });
    if (!lookup.ok) throw new Error();
    const users = (await lookup.json()).data;
    if (!Array.isArray(users) || users.length) return;
    const created = await fetch(url, {
      method: "POST", headers, signal, body: JSON.stringify({ email, email_verified: false }),
    });
    if (!created.ok) console.warn("Resident provisioning failed", created.status);
    await created.body?.cancel();
  } catch {
    // The KYC submission is durable. A later login retries without resubmitting KYC.
    console.warn("Resident provisioning unavailable");
  }
}

async function findCallerTenant(caller: VerifiedCaller) {
  const { data: byWorkos, error: byWorkosErr } = await supabaseAdmin
    .from("tenants")
    .select("*")
    .eq("workos_user_id", caller.workosUserId)
    .maybeSingle();

  if (byWorkosErr) throw new HttpError(byWorkosErr.message, 500);
  if (byWorkos) return byWorkos;

  if (caller.email) {
    const { data: byEmail, error: byEmailErr } = await supabaseAdmin
      .from("tenants")
      .select("*")
      .eq("email", caller.email)
      .maybeSingle();

    if (byEmailErr) throw new HttpError(byEmailErr.message, 500);
    if (byEmail) {
      if (byEmail.workos_user_id && byEmail.workos_user_id !== caller.workosUserId) return null;
      if (!byEmail.workos_user_id) {
        const { data: linked } = await supabaseAdmin
          .from("tenants")
          .update({ workos_user_id: caller.workosUserId })
          .eq("id", byEmail.id).eq("email", caller.email).is("workos_user_id", null)
          .select("id").maybeSingle();
        if (!linked) return await supabaseAdmin.from("tenants").select("*")
          .eq("workos_user_id", caller.workosUserId).maybeSingle().then(r => r.data);
      }
      return byEmail;
    }
  }

  return null;
}

interface RentRates {
  single: number;
  doubleBed: number;
  doubleWhole: number;
  tripleBed: number;
  geyser: number;
}

const DEFAULT_RENT_RATES: RentRates = {
  single: 6500,
  doubleBed: 4500,
  doubleWhole: 8000,
  tripleBed: 3500,
  geyser: 300,
};

type Occupancy = "bed" | "whole_room";

async function getRentRates(): Promise<RentRates> {
  const { data } = await supabaseAdmin
    .from("settings")
    .select("*")
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();
  const num = (v: unknown, fallback: number) =>
    v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : fallback;
  return {
    single: num(data?.rate_single, DEFAULT_RENT_RATES.single),
    doubleBed: num(data?.rate_double_bed, DEFAULT_RENT_RATES.doubleBed),
    doubleWhole: num(data?.rate_double_whole, DEFAULT_RENT_RATES.doubleWhole),
    tripleBed: num(data?.rate_triple_bed, DEFAULT_RENT_RATES.tripleBed),
    geyser: num(data?.geyser_charge, DEFAULT_RENT_RATES.geyser),
  };
}

function baseRentFor(roomType: string, occupancy: Occupancy, rates: RentRates): number | null {
  switch (roomType) {
    case "Single":
      return rates.single;
    case "Double":
      return occupancy === "whole_room" ? rates.doubleWhole : rates.doubleBed;
    case "Triple":
      return rates.tripleBed;
    default:
      return null;
  }
}

async function getRoomByNumber(roomNumber: string | null | undefined) {
  const clean = roomNumber ? String(roomNumber).trim() : "";
  if (!clean) return null;
  const { data } = await supabaseAdmin
    .from("rooms")
    .select("*")
    .eq("number", clean)
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data || null;
}

function parseOccupancy(v: unknown): Occupancy {
  return v === "whole_room" ? "whole_room" : "bed";
}

/**
 * Works out a tenant's monthly rent from their room type, bed or whole room, and geyser.
 * A custom rent (rent_override) always wins. Returns null when there is nothing to work from.
 */
async function resolveTenantRent(
  t: { roomNumber?: string | null; occupancy?: string | null; uses_geyser?: boolean | null; rent_override?: number | null },
  rates?: RentRates
): Promise<number | null> {
  if (t.rent_override !== null && t.rent_override !== undefined && Number.isFinite(Number(t.rent_override))) {
    return Number(t.rent_override);
  }
  const room = await getRoomByNumber(t.roomNumber);
  if (!room) return null;
  const r = rates || (await getRentRates());
  const base = baseRentFor(String(room.type || ""), parseOccupancy(t.occupancy), r);
  if (base === null) return null;
  return base + (t.uses_geyser ? r.geyser : 0);
}

/** A double room taken whole by one tenant can't take a second tenant, and the other way round. */
async function assertRoomFits(
  roomNumber: string | null | undefined,
  tenantId: number | number[] | null,
  occupancy: Occupancy
) {
  const clean = roomNumber ? String(roomNumber).trim() : "";
  if (!clean) return;
  const { data: others } = await supabaseAdmin
    .from("tenants")
    .select("id, name, occupancy")
    .eq("roomNumber", clean)
    .neq("status", "Left");
  const skip = new Set((Array.isArray(tenantId) ? tenantId : tenantId ? [tenantId] : []).map(Number));
  const list = (others || []).filter((o: any) => !skip.has(Number(o.id)));
  const whole = list.find((o: any) => o.occupancy === "whole_room");
  if (whole) {
    throw new HttpError(`Room ${clean} is taken as a whole room by ${whole.name}.`, 409);
  }
  if (occupancy === "whole_room" && list.length > 0) {
    throw new HttpError(
      `Room ${clean} already has ${list.map((o: any) => o.name).join(", ")}, so it can't be taken as a whole room.`,
      409
    );
  }
}

/** Sets a room's occupancy and status from the tenants actually in it. */
async function recomputeRoomOccupancy(roomNumber: string | null | undefined) {
  const roomRow = await getRoomByNumber(roomNumber);
  if (!roomRow) return;
  const { data: active } = await supabaseAdmin
    .from("tenants")
    .select("id, rentAmount, occupancy")
    .eq("roomNumber", roomRow.number)
    .neq("status", "Left");
  const list = active || [];
  const cap = Number(roomRow.capacity || 1);
  const takenWhole = list.some((t: any) => t.occupancy === "whole_room");
  const legacyWhole =
    cap === 2 && list.length === 1 && list[0].occupancy == null && Number(list[0].rentAmount || 0) >= 7500;
  const nextOcc = takenWhole || legacyWhole ? cap : Math.min(cap, list.length);
  const nextStatus = nextOcc === 0 ? "Available" : nextOcc >= cap ? "Occupied" : "Available";
  await supabaseAdmin
    .from("rooms")
    .update({ current_occupancy: nextOcc, status: nextStatus })
    .eq("id", roomRow.id);
}

// Kept for older call sites: the delta is ignored and the room is recounted instead.
async function adjustRoomOccupancy(roomNumber: string | null | undefined, _delta: number) {
  await recomputeRoomOccupancy(roomNumber);
}

/** Sets this month's rent snapshot for one tenant (used when a rent change should apply now). */
async function setCurrentMonthRentSnapshot(tenantRow: any, rent: number) {
  const month = new Date().toISOString().slice(0, 7);
  const { data: stay } = await supabaseAdmin
    .from("room_history")
    .select("id")
    .eq("tenant_id", tenantRow.id)
    .eq("billing_month", month)
    .eq("event_type", "Stay")
    .limit(1)
    .maybeSingle();
  if (stay?.id) {
    await supabaseAdmin.from("room_history").update({ monthly_rent: rent }).eq("id", stay.id).is("custom_rent_reason", null);
  } else if (tenantRow.roomNumber) {
    await supabaseAdmin.from("room_history").insert({
      room_number: tenantRow.roomNumber,
      tenant_id: tenantRow.id,
      tenant_name: tenantRow.name,
      tenant_phone: tenantRow.phone || null,
      billing_month: month,
      event_type: "Stay",
      monthly_rent: rent,
      notes: "Rent changed this month",
    });
  }
}

/**
 * Puts a tenant in another room. Their profile, documents and payments stay with them; only the
 * room, the rent the new room works out to, and the chosen month's rent snapshot change. Earlier
 * months keep the room they were billed in. Callers check the room fits and recount rooms.
 */
async function relocateTenant(
  existing: any,
  toRoomNumber: string,
  opts: {
    occupancy: Occupancy;
    usesGeyser: boolean;
    rentOverride: number | null;
    effectiveMonth: string;
    moveCurrentMonthPayments: boolean;
    note: string;
  }
) {
  const fromRoom = existing.roomNumber ? String(existing.roomNumber).trim() : null;
  const nextRent =
    (await resolveTenantRent({
      roomNumber: toRoomNumber,
      occupancy: opts.occupancy,
      uses_geyser: opts.usesGeyser,
      rent_override: opts.rentOverride,
    })) ?? Number(existing.rentAmount || 0);

  const { data: updated, error: updErr } = await supabaseAdmin
    .from("tenants")
    .update({
      roomNumber: toRoomNumber,
      rentAmount: nextRent,
      occupancy: opts.occupancy,
      uses_geyser: opts.usesGeyser,
      rent_override: opts.rentOverride,
    })
    .eq("id", existing.id)
    .select("*")
    .single();
  if (updErr) throw new HttpError(updErr.message, 500);

  // The chosen month's rent snapshot follows the tenant to the new room; earlier months stay as they were.
  const { data: existingStay } = await supabaseAdmin
    .from("room_history")
    .select("id,custom_rent_reason")
    .eq("tenant_id", existing.id)
    .eq("billing_month", opts.effectiveMonth)
    .eq("event_type", "Stay")
    .limit(1)
    .maybeSingle();
  if (existingStay?.id) {
    await supabaseAdmin
      .from("room_history")
      .update({ room_number: toRoomNumber, ...(existingStay.custom_rent_reason ? {} : { monthly_rent: nextRent, notes: opts.note }) })
      .eq("id", existingStay.id);
  } else {
    await supabaseAdmin.from("room_history").insert({
      room_number: toRoomNumber,
      tenant_id: existing.id,
      tenant_name: existing.name,
      tenant_phone: existing.phone || "",
      billing_month: opts.effectiveMonth,
      event_type: "Stay",
      monthly_rent: nextRent,
      notes: opts.note,
    });
  }

  // Permanent record of the move, shown on the tenant's room timeline.
  await supabaseAdmin.from("room_history").insert({
    room_number: toRoomNumber,
    tenant_id: existing.id,
    tenant_name: existing.name,
    tenant_phone: existing.phone || "",
    billing_month: opts.effectiveMonth,
    event_type: "Transferred",
    from_room: fromRoom,
    to_room: toRoomNumber,
    monthly_rent: nextRent,
    notes: opts.note,
  });

  if (opts.moveCurrentMonthPayments) {
    await supabaseAdmin
      .from("payments")
      .update({ room_number: toRoomNumber })
      .eq("tenantId", existing.id)
      .eq("billing_month", opts.effectiveMonth);
  }
  return updated;
}

function parseEffectiveMonth(raw: unknown): string {
  return typeof raw === "string" && /^\d{4}-\d{2}$/.test(raw) ? raw : new Date().toISOString().slice(0, 7);
}

let lastSnapshotCheck = { month: "", at: 0 };

/**
 * Makes sure every active tenant has a rent snapshot for the current month. Dues are worked out
 * from these snapshots, so without one a tenant would show nothing due for the month, and a rent
 * change made during the month would rewrite what this month was billed.
 */
async function ensureMonthlySnapshots() {
  const month = new Date().toISOString().slice(0, 7);
  if (lastSnapshotCheck.month === month && Date.now() - lastSnapshotCheck.at < 60_000) return;
  lastSnapshotCheck = { month, at: Date.now() };

  const [tenRes, histRes] = await Promise.all([
    supabaseAdmin
      .from("tenants")
      .select("id, name, phone, roomNumber, rentAmount, status, application_status")
      .neq("status", "Left")
      .not("roomNumber", "is", null),
    supabaseAdmin
      .from("room_history")
      .select("tenant_id")
      .eq("billing_month", month)
      .eq("event_type", "Stay"),
  ]);
  if (tenRes.error || histRes.error) return;
  const have = new Set((histRes.data || []).map((h: any) => String(h.tenant_id)));
  const missing = (tenRes.data || []).filter(
    (t: any) =>
      t.roomNumber &&
      t.application_status !== "pending" &&
      t.application_status !== "rejected" &&
      !have.has(String(t.id))
  );
  if (missing.length === 0) return;
  await supabaseAdmin.from("room_history").insert(
    missing.map((t: any) => ({
      room_number: t.roomNumber,
      tenant_id: t.id,
      tenant_name: t.name,
      tenant_phone: t.phone || null,
      billing_month: month,
      event_type: "Stay",
      monthly_rent: Number(t.rentAmount || 0),
      notes: "Monthly rent snapshot",
    }))
  );
}

function getCapacityForType(type: string): number {
  switch (type) {
    case "Double":
      return 2;
    case "Triple":
      return 3;
    default:
      return 1;
  }
}

function generateInviteToken(): string {
  const randomBytes = new Uint8Array(18);
  crypto.getRandomValues(randomBytes);
  return Array.from(randomBytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Read only identifiers for candidate selection. Never prefill by mobile alone.
async function currentMobileMatches(phone: string) {
  const { data, error } = await supabaseAdmin.from("tenants")
    .select("id,phone,roomNumber,status").neq("status", "Left")
    .like("phone", "%" + phone.split("").join("%") + "%");
  if (error) throw new HttpError("Could not check the mobile number. Try again.", 503);
  return phoneMatches(data || [], phone);
}

async function checkNewLoginEmail(email: string, exclude?: number) {
  if (!email) return;
  const { data, error } = await supabaseAdmin.from("tenants").select("id").eq("email", email);
  if (error) throw new HttpError("Could not verify email. Try again.", 503);
  if (data?.some(row => Number(row.id) !== exclude)) {
    throw new HttpError("Check the registered mobile and email with the PG office before continuing.", 409);
  }
}

async function ownerMobile(value: unknown, exclude?: number) {
  const phone = mobileKey(value);
  if (!phone) throw new HttpError("Enter a 10-digit mobile number, optionally with +91.", 400);
  if ((await currentMobileMatches(phone)).some(row => Number(row.id) !== exclude)) {
    throw new HttpError("Mobile already in use. Check Tenants and Applications before adding another record.", 409);
  }
  return phone;
}

async function findTenantByRoomAndPhone(room: string, phone: string) {
  const matches = await currentMobileMatches(phone);
  if (!matches.length) return null;
  if (matches.length !== 1 || (room && String(matches[0].roomNumber || "") !== room)) {
    throw new HttpError("Check the room and mobile or ask the office for your personal KYC link.", 409);
  }
  const { data, error } = await supabaseAdmin.from("tenants").select("*")
    .eq("id", matches[0].id).eq("phone", matches[0].phone).neq("status", "Left").single();
  if (error || !data) throw new HttpError("Resident details changed. Please try again.", 409);
  return data;
}

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!user || !domain) return "***";
  const prefix = user.slice(0, Math.min(2, user.length));
  return `${prefix}***@${domain}`;
}

async function parseJson(req: Request): Promise<Record<string, any>> {
  try {
    return (await req.json()) || {};
  } catch {
    throw new HttpError("Invalid JSON request body.", 400);
  }
}

const SCREENSHOT_BUCKET = "payment-screenshots";
const SCREENSHOT_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_SCREENSHOT_BYTES = 3 * 1024 * 1024;

async function uploadPaymentScreenshot(tenantId: number, dataUrl: string): Promise<string> {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl);
  if (!match) {
    throw new HttpError("Screenshot must be a JPG, PNG or WebP image.", 400);
  }
  const mime = match[1];
  const binary = atob(match[2].replace(/\s+/g, ""));
  if (binary.length > MAX_SCREENSHOT_BYTES) {
    throw new HttpError("Screenshot is too large. Please upload a smaller image.", 400);
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const path = `${tenantId}/${crypto.randomUUID()}.${SCREENSHOT_TYPES[mime]}`;
  const { error } = await supabaseAdmin.storage
    .from(SCREENSHOT_BUCKET)
    .upload(path, bytes, { contentType: mime, upsert: false });
  if (error) {
    console.error("Screenshot upload failed:", error);
    throw new HttpError("Could not save the screenshot. Please try again.", 500);
  }
  return path;
}

// Inserts a payment and marks this month's rent as Paid once the month is fully covered.
async function insertPaymentForTenant(
  tenantRow: any,
  opts: {
    amount: number;
    billingMonth: string;
    date: string;
    method: string;
    type: string;
    notes: string | null;
    roomNumber?: string | null;
  }
) {
  const { data: payment, error: insErr } = await supabaseAdmin
    .from("payments")
    .insert({
      tenantId: tenantRow.id,
      tenantName: tenantRow.name,
      room_number: opts.roomNumber ?? tenantRow.roomNumber ?? null,
      billing_month: opts.billingMonth,
      amount: opts.amount,
      date: opts.date,
      type: opts.type,
      method: opts.method,
      notes: opts.notes,
      owner_id: tenantRow.owner_id || null,
    })
    .select("*")
    .single();
  if (insErr) throw new HttpError(insErr.message, 500);

  const currentCalMonth = new Date().toISOString().slice(0, 7);
  if (opts.type === "Rent" && opts.billingMonth >= currentCalMonth && tenantRow.status !== "Left") {
    const { data: monthPays } = await supabaseAdmin
      .from("payments")
      .select("amount")
      .eq("tenantId", tenantRow.id)
      .eq("billing_month", opts.billingMonth);
    const totalPaidForMonth = (monthPays || []).reduce(
      (sum: number, p: any) => sum + Number(p.amount || 0),
      0
    );
    if (totalPaidForMonth >= Number(tenantRow.rentAmount || 0)) {
      await supabaseAdmin.from("tenants").update({ rentStatus: "Paid" }).eq("id", tenantRow.id);
    }
  }
  if (opts.type === "Rent" && opts.billingMonth === new Date(Date.now()+19800000).toISOString().slice(0,7))
    await refreshTenantRentStatus(tenantRow.id);
  return payment;
}

function isRealIsoDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/**
 * After a payment is changed or removed, brings the tenant's stored rentStatus back in line
 * with what they have paid for the current calendar month. Dues on screen are worked out from
 * the payments themselves; this only keeps the stored flag (used by the AI assistant) honest.
 */
async function refreshTenantRentStatus(tenantId: unknown) {
  const id = Number(tenantId);
  if (!id) return;
  try {
    const { data: t } = await supabaseAdmin
      .from("tenants")
      .select("id, status, rentAmount, rentStatus")
      .eq("id", id)
      .maybeSingle();
    if (!t || t.status === "Left") return;
    const month = new Date(Date.now()+19800000).toISOString().slice(0, 7);
    const { data: pays } = await supabaseAdmin
      .from("payments")
      .select("amount, type")
      .eq("tenantId", id)
      .eq("billing_month", month);
    const paid = (pays || [])
      .filter((p: any) => (p.type || "Rent") === "Rent")
      .reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0);
    const { data: custom, error: rentError } = await supabaseAdmin.from("room_history")
      .select("monthly_rent").eq("tenant_id",id).eq("billing_month",month)
      .not("custom_rent_reason","is",null).limit(1).maybeSingle();
    if (rentError) return;
    const rent = Number(custom?.monthly_rent ?? t.rentAmount ?? 0);
    const next = rent > 0 && paid >= rent ? "Paid" : "Pending";
    if (t.rentStatus !== next && !(next === "Pending" && t.rentStatus === "Overdue")) {
      await supabaseAdmin.from("tenants").update({ rentStatus: next }).eq("id", id);
    }
  } catch (e) {
    console.error("refreshTenantRentStatus failed", e);
  }
}

const CLAIM_PUBLIC_FIELDS =
  "id, tenant_id, tenant_name, room_number, amount, billing_month, method, utr, status, reject_reason, payment_id, created_at, reviewed_at";

function routePath(url: URL): string {
  const idx = url.pathname.indexOf("/pg-api");
  if (idx >= 0) {
    const rest = url.pathname.slice(idx + "/pg-api".length);
    return rest || "/";
  }
  return url.pathname || "/";
}

/** The table names asked for in GET /admin/tables?names=a,b,c (no duplicates). */
function tableNamesParam(url: URL): string[] {
  const raw = (url.searchParams.get("names") || "").split(",").map((n) => n.trim()).filter(Boolean);
  return [...new Set(raw)];
}

async function handleRequest(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const url = new URL(req.url);
  const path = routePath(url);
  const method = req.method.toUpperCase();

  try {
    // Public: preview an invitation by token (no bulk listing)
    if (method === "GET" && path === "/invite-preview") {
      const token = url.searchParams.get("token")?.trim();
      if (!token) throw new HttpError("Missing invitation token.", 400);

      const { data, error } = await supabaseAdmin
        .from("invitations")
        .select("id, tenant_name, tenant_email, is_accepted, expires_at")
        .eq("token", token)
        .maybeSingle();

      if (error) throw new HttpError(error.message, 500);
      if (!data) return json({ found: false }, 404);

      const expired = new Date(data.expires_at).getTime() < Date.now();
      return json({
        found: true,
        is_accepted: data.is_accepted,
        expired,
        tenant_name: data.tenant_name,
        tenant_email_masked: maskEmail(data.tenant_email),
        expires_at: data.expires_at,
      });
    }

    // Public: load prefilled application form.
    // - With the owner's per-tenant link (token): full details, so the tenant can review and edit them.
    // - With room + 10-digit phone: only the name, so the tenant can confirm it is their record.
    //   Nothing else is returned, because anyone who knows a room and a mobile could ask.
    if (method === "GET" && path === "/application-form") {
      const token = url.searchParams.get("token")?.trim();
      const room = url.searchParams.get("room")?.trim();
      const phoneDigits = mobileKey(url.searchParams.get("phone"));

      if (token) {
        const { data, error } = await supabaseAdmin
          .from("tenants")
          .select(
            "id, name, roomNumber, phone, email, father_name, home_address, address, office_name, office_address, emergency_name, emergency_phone, photo, id_type_1, id_file_1, id_type_2, id_file_2, application_token, application_submitted_at, application_status"
          )
          .eq("application_token", token)
          .neq("status", "Left")
          .maybeSingle();
        if (error) throw new HttpError(error.message, 500);
        if (!data) return json({ found: false }, 404);
        return json({ found: true, access: "full", tenant: data });
      }

      if (room && phoneDigits.length === 10) {
        const matched = await findTenantByRoomAndPhone(room, phoneDigits);
        if (!matched) return json({ found: false }, 404);
        return json({
          found: true,
          access: "limited",
          tenant: {
            name: matched.name,
            roomNumber: matched.roomNumber,
            phone: phoneDigits,
          },
        });
      }

      throw new HttpError("Provide an application token or both room number and 10-digit phone.", 400);
    }

    // Same response for every address. No code, tenant data or session is returned.
    if (method === "POST" && path === "/resident-login") {
      const body = await parseJson(req);
      await prepareResident(String(body.email || "").trim().toLowerCase());
      return json({ ok: true });
    }

    // Public: submit the tenant KYC/application form (or a new applicant's form).
    // - With the owner's link (token): may update every field.
    // - Matched by room + phone with no token: only fills details that are still blank, so nobody
    //   who merely knows a room and a mobile can change a resident's existing details.
    // - No match: creates a new pending application.
    if (method === "POST" && path === "/application-form") {
      const body = await parseJson(req);
      const token = typeof body.token === "string" ? body.token.trim() : "";
      const input = {
        name: String(body.name || "").trim().toUpperCase(),
        father_name: String(body.fatherName || "").trim().toUpperCase(),
        home_address: String(body.homeAddress || "").trim(),
        phone: mobileKey(body.phone),
        email: typeof body.email === "string" ? body.email.toLowerCase().trim() : "",
        office_name: String(body.officeName || "").trim(),
        office_address: String(body.officeAddress || "").trim(),
        emergency_name: String(body.emergencyName || "").trim().toUpperCase(),
        emergency_phone: String(body.emergencyPhone || "").replace(/\D/g, "").slice(-10),
        photo:
          typeof body.photo === "string" && body.photo.startsWith("data:image") ? body.photo : "",
        id_type_1: body.idType1 ? String(body.idType1) : "",
        id_file_1:
          typeof body.idFile1 === "string" && body.idFile1.startsWith("data:") ? body.idFile1 : "",
        id_type_2: body.idType2 ? String(body.idType2) : "",
        id_file_2:
          typeof body.idFile2 === "string" && body.idFile2.startsWith("data:") ? body.idFile2 : "",
      };
      const roomNumber = body.roomNumber ? String(body.roomNumber).trim() : "";

      if (!/^\d{10}$/.test(input.phone)) {
        throw new HttpError("Mobile number must be exactly 10 digits.", 400);
      }
      if (input.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
        throw new HttpError("Enter a valid email for your sign-in codes.", 400);
      }
      if (isReservedEmail(input.email)) {
        throw new HttpError("This email is reserved for admin.", 403);
      }

      let existing: any = null;
      let access: "full" | "limited" | "new" = "new";
      if (token) {
        const { data } = await supabaseAdmin
          .from("tenants")
          .select("*")
          .eq("application_token", token)
          .neq("status", "Left")
          .maybeSingle();
        if (!data) {
          throw new HttpError("This form link is no longer valid. Ask the PG office for a new one.", 404);
        }
        existing = data;
        access = "full";
        if (mobileKey(existing.phone) && mobileKey(existing.phone) !== input.phone) {
          throw new HttpError("Ask the office to update your mobile number before submitting.", 409);
        }
        if (!mobileKey(existing.phone) && (await currentMobileMatches(input.phone)).some(row => row.id !== existing.id)) {
          throw new HttpError("Please confirm your registered mobile with the office.", 409);
        }
      } else {
        existing = await findTenantByRoomAndPhone(roomNumber, input.phone);
        if (existing) access = "limited";
        if (existing && !existing.email) {
          throw new HttpError("Ask the office for your personal KYC link to register your email.", 409);
        }
      }

      if (existing && (access === "limited" || existing.workos_user_id) &&
          String(existing.email || "").trim().toLowerCase() !== input.email) {
        throw new HttpError("Use your registered email or ask the office for help with your KYC link.", 400);
      }

      if (!existing || existing.email !== input.email) {
        await checkNewLoginEmail(input.email, existing ? Number(existing.id) : undefined);
      }
      // Work out the values the record will hold after this submission.
      const blank = (v: unknown) => v === null || v === undefined || String(v).trim() === "";
      const pick = (field: keyof typeof input, current: unknown) => {
        const incoming = input[field];
        if (access === "limited") return blank(current) ? incoming || null : current;
        return incoming || (blank(current) ? null : current);
      };

      const next: Record<string, any> = {};
      if (access === "full" || access === "new") {
        next.name = input.name;
        next.phone = input.phone;
        next.father_name = input.father_name;
        next.home_address = input.home_address;
        next.address = input.home_address;
        next.emergency_name = input.emergency_name;
        next.emergency_phone = input.emergency_phone;
        next.email = input.email || existing?.email || "";
        next.office_name = input.office_name || existing?.office_name || null;
        next.office_address = input.office_address || existing?.office_address || null;
        next.photo = input.photo || existing?.photo || null;
        next.id_file_1 = input.id_file_1 || existing?.id_file_1 || null;
        next.id_type_1 = input.id_file_1 ? input.id_type_1 || null : existing?.id_type_1 || input.id_type_1 || null;
        next.id_file_2 = input.id_file_2 || existing?.id_file_2 || null;
        next.id_type_2 = input.id_file_2 ? input.id_type_2 || null : existing?.id_type_2 || null;
      } else {
        next.father_name = pick("father_name", existing.father_name);
        next.home_address = pick("home_address", existing.home_address);
        if (blank(existing.address)) next.address = next.home_address;
        next.email = input.email;
        next.office_name = pick("office_name", existing.office_name);
        next.office_address = pick("office_address", existing.office_address);
        next.emergency_name = pick("emergency_name", existing.emergency_name);
        next.emergency_phone = pick("emergency_phone", existing.emergency_phone);
        next.photo = pick("photo", existing.photo);
        next.id_file_1 = pick("id_file_1", existing.id_file_1);
        if (blank(existing.id_file_1) && input.id_file_1) next.id_type_1 = input.id_type_1 || null;
        next.id_file_2 = pick("id_file_2", existing.id_file_2);
        if (blank(existing.id_file_2) && input.id_file_2) next.id_type_2 = input.id_type_2 || null;
      }

      const finalName = next.name ?? existing?.name;
      const finalPhone = String(next.phone ?? existing?.phone ?? "").replace(/\D/g, "").slice(-10);
      const finalGuardianPhone = String(next.emergency_phone || "").replace(/\D/g, "");

      if (blank(finalName) || blank(next.father_name) || blank(next.home_address)) {
        throw new HttpError("Name, father's name, and permanent address are required.", 400);
      }
      if (blank(next.emergency_name)) {
        throw new HttpError("Parent / guardian name is required.", 400);
      }
      if (!/^\d{10}$/.test(finalGuardianPhone)) {
        throw new HttpError("Parent / guardian mobile number must be exactly 10 digits.", 400);
      }
      if (finalGuardianPhone === finalPhone) {
        throw new HttpError("Parent / guardian mobile must be different from the applicant's mobile.", 400);
      }
      if (blank(next.photo)) {
        throw new HttpError("Profile photo is required.", 400);
      }
      if (blank(next.id_file_1) && blank(next.id_file_2)) {
        throw new HttpError("Upload at least one ID document (POI or POR).", 400);
      }

      const nowIso = new Date().toISOString();
      next.application_submitted_at = nowIso;

      if (existing) {
        let update = supabaseAdmin.from("tenants").update(next)
          .eq("id", existing.id).neq("status", "Left");
        for (const field of ["phone", "email", "roomNumber", "application_submitted_at"]) {
          update = existing[field] == null ? update.is(field, null) : update.eq(field, existing[field]);
        }
        if (token) update = update.eq("application_token", token);
        const { data: updated, error: updErr } = await update
          .select("id, name, roomNumber, application_status, application_submitted_at")
          .maybeSingle();
        if (updErr || !updated) throw new HttpError("Could not save KYC. Refresh and confirm your details.", 409);
        await prepareResident(input.email);
        return json({ ok: true, mode: "updated", access, tenant: updated });
      }

      const newToken = generateInviteToken().slice(0, 24);
      const { data: inserted, error: insErr } = await supabaseAdmin
        .from("tenants")
        .insert({
          ...next,
          roomNumber: roomNumber || null,
          rentAmount: 0,
          rentStatus: "Pending",
          status: "Notice Period",
          application_status: "pending",
          application_token: newToken,
          joinDate: nowIso.slice(0, 10),
          owner_id: null,
        })
        .select("id, name, roomNumber, application_status, application_submitted_at")
        .single();
      if (insErr) throw new HttpError(insErr.message, 500);
      await prepareResident(input.email);
      return json({ ok: true, mode: "created", access, tenant: inserted }, 201);
    }

    // All remaining routes require a cryptographically verified WorkOS JWT
    const caller = await authenticateRequest(req);

    // Caretaker logins are view-only: allow /me and reading the four tables the
    // caretaker screen needs. Everything else, including every write, is refused here.
    if (caller.role === "caretaker") {
      const tableName = url.searchParams.get("name") || "";
      const allowed =
        (method === "GET" && path === "/me") ||
        (method === "GET" && path === "/admin/table" && CARETAKER_TABLES.has(tableName)) ||
        (method === "GET" &&
          path === "/admin/tables" &&
          tableNamesParam(url).every((n) => CARETAKER_TABLES.has(n)));
      if (!allowed) {
        throw new HttpError("This is a view-only login. It can't change anything.", 403);
      }
    }

    if (method === "GET" && path === "/me") {
      const tenant =
        caller.role === "tenant" ? await findCallerTenant(caller) : null;
      return json({
        workosUserId: caller.workosUserId,
        email: caller.email,
        role: caller.role,
        tenant,
      });
    }

    // Several tables in one call, so the app's first screen needs one request
    // instead of eight. Each table goes through GET /admin/table, with the same
    // checks, so this adds no new way to read anything.
    if (method === "GET" && path === "/admin/tables") {
      const names = tableNamesParam(url);
      if (names.length === 0 || names.length > 12) {
        throw new HttpError("Ask for between 1 and 12 tables.", 400);
      }
      const liteNames = new Set(
        (url.searchParams.get("lite") || "").split(",").map((n) => n.trim()).filter(Boolean)
      );
      const data: Record<string, unknown> = {};
      const errors: Record<string, string> = {};
      await Promise.all(
        names.map(async (name) => {
          const sub = new URL(req.url);
          sub.pathname = sub.pathname.replace(/\/admin\/tables$/, "/admin/table");
          sub.search = "";
          sub.searchParams.set("name", name);
          if (liteNames.has(name)) sub.searchParams.set("lite", "1");
          const res = await handleRequest(new Request(sub, { method: "GET", headers: req.headers }));
          const body = await res.json().catch(() => null);
          if (res.ok) data[name] = body?.data ?? null;
          else errors[name] = body?.error || `Request failed (${res.status})`;
        })
      );
      return json({ data, errors });
    }

    if (method === "POST" && path === "/accept-invite") {
      const body = await parseJson(req);
      const token = typeof body.token === "string" ? body.token.trim() : "";
      if (!token) throw new HttpError("Missing invitation token.", 400);

      const { data: invite, error: invErr } = await supabaseAdmin
        .from("invitations")
        .select("*")
        .eq("token", token)
        .maybeSingle();

      if (invErr) throw new HttpError(invErr.message, 500);
      if (!invite) throw new HttpError("Invalid invitation link.", 404);
      if (invite.is_accepted) {
        throw new HttpError("This invitation has already been accepted.", 409);
      }
      if (new Date(invite.expires_at).getTime() < Date.now()) {
        throw new HttpError("This invitation link has expired.", 410);
      }
      if (
        caller.email &&
        caller.email !== invite.tenant_email.toLowerCase().trim()
      ) {
        throw new HttpError(
          "Signed-in email does not match this invitation.",
          403
        );
      }

      const { error: accErr } = await supabaseAdmin
        .from("invitations")
        .update({
          is_accepted: true,
          accepted_at: new Date().toISOString(),
        })
        .eq("id", invite.id);
      if (accErr) throw new HttpError(accErr.message, 500);

      const { data: tenant, error: tenErr } = await supabaseAdmin
        .from("tenants")
        .update({
          workos_user_id: caller.workosUserId,
          status: "Active",
          application_status: "approved",
        })
        .eq("id", invite.tenant_id)
        .select("*")
        .single();

      if (tenErr) throw new HttpError(tenErr.message, 500);

      return json({ ok: true, tenant });
    }

    // Tenant portal routes
    if (method === "GET" && path === "/my/dashboard") {
      if (caller.role === "owner") {
        throw new HttpError("Use admin endpoints for owner role.", 403);
      }
      const tenant = await findCallerTenant(caller);
      if (!tenant) {
        return json({ tenant: null, payments: [], complaints: [] });
      }
      if (
        tenant.application_status === "pending" ||
        tenant.application_status === "rejected"
      ) {
        return json({
          tenant: {
            id: tenant.id,
            name: tenant.name,
            email: tenant.email,
            application_status: tenant.application_status,
          },
          payments: [],
          complaints: [],
        });
      }

      // Same monthly charges the owner's screens use, so both show the same dues.
      try {
        await ensureMonthlySnapshots();
      } catch (e) {
        console.error("Monthly snapshot check failed:", e);
      }
      const indiaMonth = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7);

      const [paymentsRes, complaintsRes, claimsRes, historyRes, billedRes] = await Promise.all([
        supabaseAdmin
          .from("payments")
          .select("*")
          .eq("tenantId", tenant.id)
          .order("date", { ascending: false }),
        supabaseAdmin
          .from("complaints")
          .select("*")
          .eq("tenantId", tenant.id)
          .order("created_at", { ascending: false }),
        supabaseAdmin
          .from("payment_claims")
          .select(CLAIM_PUBLIC_FIELDS)
          .eq("tenant_id", tenant.id)
          .order("created_at", { ascending: false })
          .limit(20),
        supabaseAdmin
          .from("room_history")
          .select("tenant_id, billing_month, event_type, monthly_rent, waived_rent, next_cycle_start")
          .eq("tenant_id", tenant.id),
        supabaseAdmin
          .from("room_history")
          .select("id")
          .eq("billing_month", indiaMonth)
          .limit(1),
      ]);
      // Without these the total would be wrong, so show an error instead of a wrong amount.
      const duesErr = paymentsRes.error || historyRes.error || billedRes.error;
      if (duesErr) throw new HttpError(duesErr.message, 500);

      return json({
        tenant,
        roomHistory: historyRes.data || [],
        monthBilled: (billedRes.data || []).length > 0,
        payments: paymentsRes.data || [],
        complaints: complaintsRes.data || [],
        claims: claimsRes.data || [],
      });
    }

    if (method === "POST" && path === "/my/application") {
      if (caller.role === "owner") {
        throw new HttpError("Admin accounts cannot submit tenant applications.", 403);
      }
      const body = await parseJson(req);

      const existingByWorkos = await supabaseAdmin
        .from("tenants")
        .select("*")
        .eq("workos_user_id", caller.workosUserId)
        .maybeSingle();

      if (existingByWorkos.data) {
        return json({ tenant: existingByWorkos.data });
      }

      const rawEmail =
        caller.email ||
        (typeof body.email === "string" ? body.email.toLowerCase().trim() : "");
      if (!rawEmail) {
        throw new HttpError("Email is required for tenant application.", 400);
      }
      if (isReservedEmail(rawEmail)) {
        throw new HttpError("This email is reserved for admin.", 403);
      }

      if (caller.email) {
        const { data: existingByEmail } = await supabaseAdmin
          .from("tenants")
          .select("*")
          .eq("email", caller.email)
          .maybeSingle();

        if (existingByEmail) {
          if (
            !existingByEmail.workos_user_id ||
            existingByEmail.workos_user_id === caller.workosUserId
          ) {
            const { data: linked } = await supabaseAdmin
              .from("tenants")
              .update({ workos_user_id: caller.workosUserId })
              .eq("id", existingByEmail.id)
              .select("*")
              .single();
            return json({ tenant: linked || existingByEmail });
          }
          throw new HttpError(
            "An application with this email is already linked to another login.",
            409
          );
        }
      }

      const name = String(body.name || rawEmail.split("@")[0]).trim();
      const homeAddress = String(body.homeAddress || "").trim();
      const fatherName = String(body.fatherName || "").trim();

      const row = {
        name,
        email: rawEmail,
        phone: String(body.phone || "").trim(),
        address: homeAddress,
        home_address: homeAddress,
        father_name: fatherName,
        emergency_name: fatherName,
        photo:
          typeof body.photo === "string" && body.photo.startsWith("data:image")
            ? body.photo
            : null,
        id_type_1: body.idType1 ? String(body.idType1) : null,
        id_file_1:
          typeof body.idFile1 === "string" && body.idFile1.startsWith("data:")
            ? body.idFile1
            : null,
        id_type_2: body.idFile2 && body.idType2 ? String(body.idType2) : null,
        id_file_2:
          typeof body.idFile2 === "string" && body.idFile2.startsWith("data:")
            ? body.idFile2
            : null,
        application_status: "pending",
        status: "Notice Period",
        rentStatus: "Pending",
        roomNumber: null,
        rentAmount: 0,
        workos_user_id: caller.workosUserId,
        joinDate: new Date().toISOString().split("T")[0],
        owner_id: null,
      };

      const { data: inserted, error: insErr } = await supabaseAdmin
        .from("tenants")
        .insert(row)
        .select("*")
        .single();

      if (insErr) throw new HttpError(insErr.message, 500);
      return json({ tenant: inserted }, 201);
    }

    // A tenant reports a payment. It becomes a claim for the owner to check, not a payment.
    if (method === "POST" && path === "/my/payments") {
      const tenant = await findCallerTenant(caller);
      if (!tenant || tenant.application_status === "pending" || tenant.application_status === "rejected") {
        throw new HttpError("Approved tenant account required.", 403);
      }
      const body = await parseJson(req);
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new HttpError("Payment amount must be a positive number.", 400);
      }
      const methodVal = ["UPI", "Cash", "Bank Transfer", "Card"].includes(String(body.method || ""))
        ? String(body.method)
        : "UPI";
      const billingMonth =
        typeof body.billingMonth === "string" && /^\d{4}-\d{2}$/.test(body.billingMonth.trim())
          ? body.billingMonth.trim()
          : new Date().toISOString().slice(0, 7);
      const utr = String(body.utr || "").trim().slice(0, 64) || null;
      const screenshot = typeof body.screenshot === "string" ? body.screenshot : "";


      const { count: pendingCount } = await supabaseAdmin
        .from("payment_claims")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenant.id)
        .eq("status", "pending");
      if ((pendingCount || 0) >= 5) {
        throw new HttpError("You already have 5 payments waiting for the owner's check.", 429);
      }

      const screenshotPath = screenshot ? await uploadPaymentScreenshot(tenant.id, screenshot) : null;

      const { data, error } = await supabaseAdmin
        .from("payment_claims")
        .insert({
          tenant_id: tenant.id,
          tenant_name: tenant.name,
          room_number: tenant.roomNumber || null,
          amount,
          billing_month: billingMonth,
          method: methodVal,
          utr,
          screenshot_path: screenshotPath,
          status: "pending",
        })
        .select(CLAIM_PUBLIC_FIELDS)
        .single();

      if (error) throw new HttpError(error.message, 500);
      return json({ claim: data }, 201);
    }

    if (method === "POST" && path === "/my/complaints") {
      const tenant = await findCallerTenant(caller);
      if (!tenant || tenant.application_status === "pending" || tenant.application_status === "rejected") {
        throw new HttpError("Approved tenant account required.", 403);
      }
      const body = await parseJson(req);
      const title = String(body.title || "").trim();
      const description = String(body.description || "").trim();
      const priority = ["Low", "Medium", "High"].includes(String(body.priority))
        ? String(body.priority)
        : "Medium";

      if (!title || !description) {
        throw new HttpError("Title and description are required.", 400);
      }

      const { data, error } = await supabaseAdmin
        .from("complaints")
        .insert({
          tenantId: tenant.id,
          tenantName: tenant.name,
          title,
          description,
          priority,
          status: "Pending",
          date: new Date().toISOString().slice(0, 10),
          owner_id: tenant.owner_id || null,
        })
        .select("*")
        .single();

      if (error) throw new HttpError(error.message, 500);
      return json({ complaint: data }, 201);
    }

    // All /admin/* routes require verified owner role (a caretaker only reaches
    // here for the reads allowed by the caretaker gate above).
    if (path.startsWith("/admin")) {
      if (caller.role !== "owner" && caller.role !== "caretaker") {
        throw new HttpError(
          `Admin access required (WorkOS user ${caller.workosUserId} is not an authorized owner).`,
          403
        );
      }

      if (method === "GET" && path === "/admin/table") {
        const name = url.searchParams.get("name") || "";
        if (name === "tenants" || name === "room_history") {
          try {
            await ensureMonthlySnapshots();
          } catch (e) {
            console.error("Monthly snapshot check failed:", e);
          }
        }
        if (name === "rooms") {
          const { data, error } = await supabaseAdmin
            .from("rooms")
            .select("*")
            .order("id", { ascending: true });
          if (error) throw new HttpError(error.message, 500);
          return json({ data: data || [] });
        }
        // lite=1 leaves out the photo and the ID scans (nearly all of the table's
        // size) and only says whether each one exists; the app loads them when a
        // profile or the tenants list needs them.
        const lite = url.searchParams.get("lite") === "1";
        if (name === "tenants") {
          const { data, error } = await supabaseAdmin
            .from("tenants")
            .select(lite ? TENANT_LIST_COLUMNS : "*")
            .or("application_status.is.null,application_status.neq.pending")
            .order("id", { ascending: true });
          if (error) throw new HttpError(error.message, 500);
          if (caller.role === "caretaker") {
            const rows = lite ? await withHeavyFlags(data || []) : data || [];
            return json({ data: rows.map(caretakerTenantRow) });
          }
          return json({ data: lite ? await withHeavyFlags(data || []) : data || [] });
        }
        if (name === "applications") {
          const { data, error } = await supabaseAdmin
            .from("tenants")
            .select(lite ? TENANT_LIST_COLUMNS : "*")
            .order("application_submitted_at", { ascending: false, nullsFirst: false })
            .order("created_at", { ascending: false });
          if (error) throw new HttpError(error.message, 500);
          return json({ data: lite ? await withHeavyFlags(data || []) : data || [] });
        }
        if (name === "payments") {
          const { data, error } = await supabaseAdmin
            .from("payments")
            .select("*")
            .order("id", { ascending: true });
          if (error) throw new HttpError(error.message, 500);
          return json({ data: data || [] });
        }
        if (name === "expenses") {
          const { data, error } = await supabaseAdmin
            .from("expenses")
            .select("*")
            .order("id", { ascending: true });
          if (error) throw new HttpError(error.message, 500);
          return json({ data: data || [] });
        }
        if (name === "complaints") {
          const [compRes, tenRes] = await Promise.all([
            supabaseAdmin
              .from("complaints")
              .select("*")
              .order("created_at", { ascending: false }),
            supabaseAdmin.from("tenants").select("id, name"),
          ]);
          if (compRes.error) throw new HttpError(compRes.error.message, 500);
          const tenantMap = new Map(
            (tenRes.data || []).map((t: any) => [t.id, t.name])
          );
          const enriched = (compRes.data || []).map((c: any) => ({
            ...c,
            tenantName: tenantMap.get(c.tenantId) || c.tenantName || "Unknown Tenant",
          }));
          return json({ data: enriched });
        }
        if (name === "settings") {
          const { data, error } = await supabaseAdmin
            .from("settings")
            .select("*")
            .order("id", { ascending: true })
            .limit(1)
            .maybeSingle();
          if (error) throw new HttpError(error.message, 500);
          return json({ data: data || null });
        }
        if (name === "payment_claims") {
          const { data, error } = await supabaseAdmin
            .from("payment_claims")
            .select(CLAIM_PUBLIC_FIELDS + ", screenshot_path")
            .order("created_at", { ascending: false })
            .limit(500);
          if (error) throw new HttpError(error.message, 500);
          return json({ data: data || [] });
        }
        if (name === "room_history") {
          const { data, error } = await supabaseAdmin
            .from("room_history")
            .select("*")
            .order("billing_month", { ascending: false })
            .order("id", { ascending: false });
          if (error) throw new HttpError(error.message, 500);
          return json({ data: data || [] });
        }
        throw new HttpError(`Unsupported table: ${name}`, 400);
      }

      const roomHistoryMatch = path.match(/^\/admin\/rooms\/([^/]+)\/history$/);
      if (method === "GET" && roomHistoryMatch) {
        const roomNumber = decodeURIComponent(roomHistoryMatch[1]).trim();
        const [histRes, tenRes, payRes] = await Promise.all([
          supabaseAdmin
            .from("room_history")
            .select("*")
            .or(`room_number.eq.${roomNumber},from_room.eq.${roomNumber},to_room.eq.${roomNumber}`)
            .order("billing_month", { ascending: false })
            .order("id", { ascending: false }),
          supabaseAdmin
            .from("tenants")
            .select("*")
            .eq("roomNumber", roomNumber)
            .order("status", { ascending: true })
            .order("name", { ascending: true }),
          supabaseAdmin
            .from("payments")
            .select("*")
            .eq("room_number", roomNumber)
            .order("billing_month", { ascending: false })
            .order("date", { ascending: false }),
        ]);
        if (histRes.error) throw new HttpError(histRes.error.message, 500);
        if (tenRes.error) throw new HttpError(tenRes.error.message, 500);
        if (payRes.error) throw new HttpError(payRes.error.message, 500);
        return json({
          history: histRes.data || [],
          tenants: tenRes.data || [],
          payments: payRes.data || [],
        });
      }

      if (method === "POST" && path === "/admin/rooms") {
        const body = await parseJson(req);
        const number = String(body.number || "").trim();
        const type = String(body.type || "Single").trim();
        const price = Number(body.price);
        const floor = Number(body.floor ?? 1);
        const status = String(body.status || "Available").trim();

        if (!number) throw new HttpError("Room number is required.", 400);
        if (!Number.isFinite(price) || price < 0) {
          throw new HttpError("Valid room price is required.", 400);
        }

        const capacity = Number(body.capacity) || getCapacityForType(type);

        const { data, error } = await supabaseAdmin
          .from("rooms")
          .insert({
            number,
            type,
            price,
            floor: Number.isFinite(floor) ? floor : 1,
            status,
            capacity,
            current_occupancy: 0,
            owner_id: null,
          })
          .select("*")
          .single();

        if (error) throw new HttpError(error.message, 500);
        return json({ room: data }, 201);
      }

      const roomMatch = path.match(/^\/admin\/rooms\/(\d+)$/);
      if (roomMatch) {
        const id = Number(roomMatch[1]);
        if (method === "PATCH") {
          const body = await parseJson(req);
          const updates: Record<string, unknown> = {};
          if (typeof body.status === "string") updates.status = body.status;
          if (body.price !== undefined) updates.price = Number(body.price);
          if (typeof body.type === "string") updates.type = body.type;
          if (body.floor !== undefined) updates.floor = Number(body.floor);

          const { data, error } = await supabaseAdmin
            .from("rooms")
            .update(updates)
            .eq("id", id)
            .select("*")
            .maybeSingle();
          if (error) throw new HttpError(error.message, 500);
          if (!data) throw new HttpError("Room not found.", 404);
          return json({ room: data });
        }
        if (method === "DELETE") {
          const { data: room, error: fetchErr } = await supabaseAdmin
            .from("rooms")
            .select("*")
            .eq("id", id)
            .maybeSingle();
          if (fetchErr) throw new HttpError(fetchErr.message, 500);
          if (!room) throw new HttpError("Room not found.", 404);

          const { data: activeOccupants } = await supabaseAdmin
            .from("tenants")
            .select("id, name")
            .eq("roomNumber", room.number)
            .neq("status", "Left");

          if (activeOccupants && activeOccupants.length > 0) {
            throw new HttpError(
              `Room ${room.number} still has active tenant(s). Unassign or delete them first.`,
              409
            );
          }

          const { data: deleted, error: delErr } = await supabaseAdmin
            .from("rooms")
            .delete()
            .eq("id", id)
            .select("*");
          if (delErr) throw new HttpError(delErr.message, 500);
          if (!deleted || deleted.length === 0) {
            throw new HttpError("Room not found.", 404);
          }
          return json({ deleted: deleted[0] });
        }
      }

      if (method === "POST" && path === "/admin/tenants") {
        const body = await parseJson(req);
        const name = String(body.name || "").trim();
        const email = String(body.email || "").toLowerCase().trim();
        const phone = await ownerMobile(body.phone);
        const roomNumber = body.roomNumber ? String(body.roomNumber).trim() : null;
        const createRoom = await getRoomByNumber(roomNumber);
        const occupancy: Occupancy =
          createRoom?.type === "Double" ? parseOccupancy(body.occupancy) : "bed";
        const usesGeyser = Boolean(body.uses_geyser);
        const rentOverride =
          body.rent_override !== undefined && body.rent_override !== null && body.rent_override !== ""
            ? Number(body.rent_override)
            : null;
        if (rentOverride !== null && (!Number.isFinite(rentOverride) || rentOverride < 0)) {
          throw new HttpError("Custom rent must be a number.", 400);
        }
        await assertRoomFits(roomNumber, null, occupancy);
        const usesRentRules =
          body.occupancy !== undefined || body.uses_geyser !== undefined || body.rent_override !== undefined;
        const rentAmount = usesRentRules
          ? (await resolveTenantRent({ roomNumber, occupancy, uses_geyser: usesGeyser, rent_override: rentOverride })) ??
            (Number(body.rentAmount) || 0)
          : Number(body.rentAmount) || 0;
        const joinDate =
          String(body.joinDate || "").trim() ||
          new Date().toISOString().split("T")[0];

        if (!name) throw new HttpError("Name is required.", 400);
        if (email && (isReservedEmail(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
          throw new HttpError("Enter a valid resident email.", 400);
        }
        await checkNewLoginEmail(email);
        if (roomNumber && (!createRoom || createRoom.status !== "Available" ||
            Number(createRoom.current_occupancy) >= Number(createRoom.capacity))) {
          throw new HttpError("Room unavailable. Refresh the room list.", 409);
        }
        if (roomNumber) {
          const { count, error } = await supabaseAdmin.from("tenants")
            .select("id", { count: "exact", head: true }).eq("roomNumber", roomNumber)
            .neq("status", "Left").eq("application_status", "approved");
          if (error || count == null || count >= Number(createRoom.capacity)) {
            throw new HttpError("No confirmed vacancy. Refresh the room list.", 409);
          }
        }

        const { data: newTenant, error: tenErr } = await supabaseAdmin
          .from("tenants")
          .insert({
            deposit_method: depositMethod(body.depositMethod),
            name,
            email: email || null,
            phone,
            roomNumber,
            rentAmount,
            occupancy,
            uses_geyser: usesGeyser,
            rent_override: usesRentRules ? rentOverride : rentAmount,
            joinDate,
            rentStatus: "Pending",
            status: "Active",
            application_status: "approved",
            approved_at: new Date().toISOString(),
            owner_id: null,
          })
          .select("*")
          .single();

        if (tenErr) throw new HttpError(tenErr.message, 500);
        if (roomNumber) {
          await recomputeRoomOccupancy(roomNumber);
          await supabaseAdmin.from("room_history").insert({
            room_number: roomNumber,
            tenant_id: newTenant.id,
            tenant_name: name,
            tenant_phone: phone || null,
            billing_month: joinDate.slice(0, 7),
            event_type: "Stay",
            monthly_rent: rentAmount,
            notes: `Added on ${joinDate}`,
          });
        }
        return json({ tenant: newTenant }, 201);
      }

      const appLinkMatch = path.match(/^\/admin\/tenants\/(\d+)\/application-link$/);
      if (method === "POST" && appLinkMatch) {
        const id = Number(appLinkMatch[1]);
        const { data: existing, error: exErr } = await supabaseAdmin
          .from("tenants")
          .select("id, name, application_token")
          .eq("id", id)
          .maybeSingle();
        if (exErr) throw new HttpError(exErr.message, 500);
        if (!existing) throw new HttpError("Tenant not found.", 404);

        let token = existing.application_token;
        if (!token) {
          token = generateInviteToken().slice(0, 24);
          const { error: updErr } = await supabaseAdmin
            .from("tenants")
            .update({ application_token: token })
            .eq("id", id);
          if (updErr) throw new HttpError(updErr.message, 500);
        }
        return json({ token, tenantId: existing.id });
      }

      const moveRoomMatch = path.match(/^\/admin\/tenants\/(\d+)\/move-room$/);
      if (method === "POST" && moveRoomMatch) {
        const id = Number(moveRoomMatch[1]);
        const body = await parseJson(req);
        const toRoomNumber = String(body.toRoomNumber || "").trim();
        const effectiveMonth =
          typeof body.effectiveMonth === "string" && /^\d{4}-\d{2}$/.test(body.effectiveMonth)
            ? body.effectiveMonth
            : new Date().toISOString().slice(0, 7);
        const moveCurrentMonthPayments = body.moveCurrentMonthPayments !== false;
        const moveNotes = String(body.notes || "").trim();

        if (!toRoomNumber) {
          throw new HttpError("Destination room number is required.", 400);
        }

        const { data: existing, error: exErr } = await supabaseAdmin
          .from("tenants")
          .select("*")
          .eq("id", id)
          .maybeSingle();
        if (exErr) throw new HttpError(exErr.message, 500);
        if (!existing) throw new HttpError("Tenant not found.", 404);
        if (existing.status === "Left") throw new HttpError(`${existing.name} has already left.`, 400);

        const fromRoom = existing.roomNumber ? String(existing.roomNumber).trim() : null;
        if (fromRoom === toRoomNumber) {
          throw new HttpError(`Tenant is already assigned to Room ${toRoomNumber}.`, 400);
        }

        const destRoom = await getRoomByNumber(toRoomNumber);
        const nextOccupancy: Occupancy =
          destRoom?.type === "Double"
            ? parseOccupancy(body.occupancy !== undefined ? body.occupancy : existing.occupancy)
            : "bed";
        const nextGeyser =
          body.uses_geyser !== undefined ? Boolean(body.uses_geyser) : Boolean(existing.uses_geyser);
        // A custom rent typed in the move dialog sticks; otherwise the rent follows the new room.
        const nextOverride =
          body.newRentAmount !== undefined && Number(body.newRentAmount) > 0 ? Number(body.newRentAmount) : null;
        await assertRoomFits(toRoomNumber, id, nextOccupancy);
        const updated = await relocateTenant(existing, toRoomNumber, {
          occupancy: nextOccupancy,
          usesGeyser: nextGeyser,
          rentOverride: nextOverride,
          effectiveMonth,
          moveCurrentMonthPayments,
          note: moveNotes || `Moved from Room ${fromRoom || "None"} to Room ${toRoomNumber}`,
        });

        // Recalculate accurate occupancy on both source and destination rooms
        await Promise.all([recomputeRoomOccupancy(fromRoom), recomputeRoomOccupancy(toRoomNumber)]);

        return json({ tenant: updated });
      }

      if (method === "POST" && path === "/admin/tenants/swap") {
        const body = await parseJson(req);
        const idA = Number(body.tenantId);
        const idB = Number(body.otherTenantId);
        if (!idA || !idB || idA === idB) throw new HttpError("Pick two different tenants to swap.", 400);
        const effectiveMonth = parseEffectiveMonth(body.effectiveMonth);
        const moveCurrentMonthPayments = body.moveCurrentMonthPayments !== false;
        const swapNotes = String(body.notes || "").trim();

        const { data: pair, error: pairErr } = await supabaseAdmin.from("tenants").select("*").in("id", [idA, idB]);
        if (pairErr) throw new HttpError(pairErr.message, 500);
        const a = (pair || []).find((t: any) => Number(t.id) === idA);
        const b = (pair || []).find((t: any) => Number(t.id) === idB);
        if (!a || !b) throw new HttpError("Tenant not found.", 404);
        for (const t of [a, b]) {
          if (t.status === "Left") throw new HttpError(`${t.name} has already left.`, 400);
          if (!t.roomNumber) throw new HttpError(`${t.name} has no room to swap.`, 400);
        }
        const roomA = String(a.roomNumber).trim();
        const roomB = String(b.roomNumber).trim();
        if (roomA === roomB) throw new HttpError(`${a.name} and ${b.name} are both in Room ${roomA}.`, 400);

        const [roomRowA, roomRowB] = await Promise.all([getRoomByNumber(roomA), getRoomByNumber(roomB)]);
        // Each keeps their own geyser and any custom rent; whole room only carries over into a double room.
        const occA: Occupancy = roomRowB?.type === "Double" ? parseOccupancy(a.occupancy) : "bed";
        const occB: Occupancy = roomRowA?.type === "Double" ? parseOccupancy(b.occupancy) : "bed";
        await assertRoomFits(roomB, [idA, idB], occA);
        await assertRoomFits(roomA, [idA, idB], occB);

        const overrideOf = (t: any) =>
          t.rent_override === null || t.rent_override === undefined ? null : Number(t.rent_override);
        const updatedA = await relocateTenant(a, roomB, {
          occupancy: occA,
          usesGeyser: Boolean(a.uses_geyser),
          rentOverride: overrideOf(a),
          effectiveMonth,
          moveCurrentMonthPayments,
          note: `Swapped rooms with ${b.name}: Room ${roomA} to Room ${roomB}${swapNotes ? `. ${swapNotes}` : ""}`,
        });
        const updatedB = await relocateTenant(b, roomA, {
          occupancy: occB,
          usesGeyser: Boolean(b.uses_geyser),
          rentOverride: overrideOf(b),
          effectiveMonth,
          moveCurrentMonthPayments,
          note: `Swapped rooms with ${a.name}: Room ${roomB} to Room ${roomA}${swapNotes ? `. ${swapNotes}` : ""}`,
        });
        await Promise.all([recomputeRoomOccupancy(roomA), recomputeRoomOccupancy(roomB)]);
        return json({ tenants: [updatedA, updatedB] });
      }

      const moveOutMatch = path.match(/^\/admin\/tenants\/(\d+)\/move-out$/);
      if (method === "POST" && moveOutMatch) {
        const id = Number(moveOutMatch[1]);
        const body = await parseJson(req);
        const leftDate =
          typeof body.leftDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.leftDate.trim())
            ? body.leftDate.trim()
            : new Date().toISOString().slice(0, 10);
        const outNotes = String(body.notes || "").trim();

        const { data: existing, error: exErr } = await supabaseAdmin
          .from("tenants")
          .select("*")
          .eq("id", id)
          .maybeSingle();
        if (exErr) throw new HttpError(exErr.message, 500);
        if (!existing) throw new HttpError("Tenant not found.", 404);
        if (existing.status === "Left") throw new HttpError(`${existing.name} has already left.`, 400);

        // The room number stays on the profile so the room keeps them in its past tenants.
        const { data: updated, error: updErr } = await supabaseAdmin
          .from("tenants")
          .update({ status: "Left", left_date: leftDate })
          .eq("id", id)
          .select("*")
          .single();
        if (updErr) throw new HttpError(updErr.message, 500);

        // Months after the one they left in are not charged. The month they left in is charged unless
        // the owner says not to. The snapshot rows stay, with rent 0 and a note, so the record is kept.
        const leftMonth = leftDate.slice(0, 7);
        const chargeLeftMonth = body.chargeLeftMonth !== false;
        let clearQ = supabaseAdmin
          .from("room_history")
          .update({ monthly_rent: 0, notes: `Not charged: left on ${leftDate}` })
          .eq("tenant_id", id)
          .eq("event_type", "Stay");
        clearQ = chargeLeftMonth ? clearQ.gt("billing_month", leftMonth) : clearQ.gte("billing_month", leftMonth);
        const { error: clearErr } = await clearQ;
        if (clearErr) throw new HttpError(clearErr.message, 500);

        // No rent on this record: moving out never adds a charge.
        await supabaseAdmin.from("room_history").insert({
          room_number: existing.roomNumber || "",
          tenant_id: id,
          tenant_name: existing.name,
          tenant_phone: existing.phone || "",
          billing_month: leftDate.slice(0, 7),
          event_type: "Moved Out",
          from_room: existing.roomNumber || null,
          monthly_rent: null,
          notes: outNotes || `Left Room ${existing.roomNumber || "?"} on ${leftDate}`,
        });
        await recomputeRoomOccupancy(existing.roomNumber);
        return json({ tenant: updated });
      }

      // Every tenant photo in one go, for the avatars on the Tenants and
      // Applications pages. Lists leave photos out so the app opens fast.
      if (method === "GET" && path === "/admin/tenant-photos") {
        const { data, error } = await supabaseAdmin
          .from("tenants")
          .select("id, photo")
          .not("photo", "is", null)
          .neq("photo", "");
        if (error) throw new HttpError(error.message, 500);
        const photos: Record<string, string> = {};
        for (const r of data || []) photos[String((r as any).id)] = (r as any).photo;
        return json({ data: photos });
      }

      const tenantFilesMatch = path.match(/^\/admin\/tenants\/(\d+)\/files$/);
      if (method === "GET" && tenantFilesMatch) {
        const { data, error } = await supabaseAdmin
          .from("tenants")
          .select("id, photo, id_type_1, id_file_1, id_type_2, id_file_2")
          .eq("id", Number(tenantFilesMatch[1]))
          .maybeSingle();
        if (error) throw new HttpError(error.message, 500);
        if (!data) throw new HttpError("Tenant not found.", 404);
        return json({ data });
      }

      const customMatch = path.match(/^\/admin\/tenants\/(\d+)\/custom-rent$/);
      if (method === "POST" && customMatch) {
        if (caller.role !== "owner") throw new HttpError("Owner access required.", 403);
        const body = await parseJson(req);
        const { amount, month, expected, start } = body;
        const reason = String(body.reason || "").trim();
        if (!Number.isSafeInteger(amount) || amount < 1 || amount > 999999 ||
            !Number.isFinite(expected) || expected <= 0 || !reason || reason.length > 240 ||
            !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
            (start && (!isRealIsoDate(start) || start.slice(0,7) !== month)))
          throw new HttpError("Check the amount, month, cycle date and reason.", 400);
        const id = Number(customMatch[1]);
        const { data, error } = await supabaseAdmin.rpc("set_custom_month_rent", {
          p_tenant: id, p_month: month, p_expected: expected, p_amount: amount,
          p_reason: reason, p_start: start || null,
        });
        if (error) throw new HttpError("Could not update this month's rent.", 500);
        if (!data) throw new HttpError("Refresh and check for a changed charge or pending payment claim.", 409);
        if (month === new Date(Date.now()+19800000).toISOString().slice(0,7)) await refreshTenantRentStatus(id);
        return json({ updated: true });
      }

      const waiverMatch = path.match(/^\/admin\/tenants\/(\d+)\/waive-rent$/);
      if (method === "POST" && waiverMatch) {
        if (caller.role !== "owner") throw new HttpError("Owner access required.", 403);
        const body = await parseJson(req);
        const reason = String(body.reason || "").trim();
        const expected = Number(body.expected);
        if (!reason || reason.length > 240 || !Number.isFinite(expected) || expected <= 0)
          throw new HttpError("Enter a reason and check the rent amount.", 400);
        const { data, error } = await supabaseAdmin.rpc("waive_unpaid_month", {
          p_tenant: Number(waiverMatch[1]), p_month: String(body.month || ""),
          p_expected: expected, p_reason: reason,
        });
        if (error) throw new HttpError("Could not verify the rent charge. Refresh and check the balance.", 500);
        if (!data) throw new HttpError("Check for a changed charge, credit, payment or pending claim before waiving rent.", 409);
        return json({ waived: true });
      }

      const refundMatch = path.match(/^\/admin\/tenants\/(\d+)\/deposit-refund$/);
      if (method === "POST" && refundMatch) {
        if (caller.role !== "owner") throw new HttpError("Owner access required.", 403);
        const body = await parseJson(req);
        const { data, error } = await supabaseAdmin.from("tenants")
          .update({ deposit_refund_method: depositMethod(body.method) })
          .eq("id", Number(refundMatch[1])).eq("status", "Left")
          .eq("deposit_amount", 2000).is("deposit_refunded_at", null)
          .select("*").maybeSingle();
        if (error) throw new HttpError(error.message, 500);
        if (!data) throw new HttpError("No outstanding deposit for this former resident. Refresh the profile.", 409);
        return json({ tenant: data });
      }

      const tenantMatch = path.match(/^\/admin\/tenants\/(\d+)$/);
      if (tenantMatch) {
        const id = Number(tenantMatch[1]);
        if (method === "GET") {
          const [tenRes, payRes, claimRes, moveRes, firstStayRes] = await Promise.all([
            supabaseAdmin.from("tenants").select("*").eq("id", id).maybeSingle(),
            supabaseAdmin
              .from("payments")
              .select("*")
              .eq("tenantId", id)
              .order("date", { ascending: false }),
            supabaseAdmin
              .from("payment_claims")
              .select(CLAIM_PUBLIC_FIELDS + ", screenshot_path")
              .eq("tenant_id", id)
              .order("created_at", { ascending: false })
              .limit(30),
            supabaseAdmin
              .from("room_history")
              .select("id, room_number, billing_month, event_type, from_room, to_room, monthly_rent, notes, created_at")
              .eq("tenant_id", id)
              .in("event_type", ["Transferred", "Moved Out"])
              .order("created_at", { ascending: true }),
            supabaseAdmin
              .from("room_history")
              .select("room_number, billing_month")
              .eq("tenant_id", id)
              .eq("event_type", "Stay")
              .order("billing_month", { ascending: true })
              .order("id", { ascending: true })
              .limit(1)
              .maybeSingle(),
          ]);
          if (tenRes.error) throw new HttpError(tenRes.error.message, 500);
          if (payRes.error) throw new HttpError(payRes.error.message, 500);
          return json({
            tenant: tenRes.data || null,
            payments: payRes.data || [],
            claims: claimRes.data || [],
            roomEvents: moveRes.data || [],
            firstRoom: firstStayRes.data?.room_number || null,
          });
        }
        if (method === "PATCH") {
          const body = await parseJson(req);
          const { data: existing, error: exErr } = await supabaseAdmin
            .from("tenants")
            .select("*")
            .eq("id", id)
            .maybeSingle();
          if (exErr) throw new HttpError(exErr.message, 500);
          if (!existing) throw new HttpError("Tenant not found.", 404);

          const updates: Record<string, unknown> = {};
          if (body.name !== undefined) updates.name = String(body.name).trim();
          if (body.phone !== undefined) {
            updates.phone = await ownerMobile(body.phone, Number(id));
            if (updates.phone !== mobileKey(existing.phone)) updates.application_token = null;
          }
          if (body.email !== undefined) {
            const email = String(body.email || "").toLowerCase().trim();
            if (isReservedEmail(email)) throw new HttpError("Enter a resident email.", 400);
            await checkNewLoginEmail(email, Number(id));
            updates.email = email || null;
          }
          if (body.rentAmount !== undefined) {
            updates.rentAmount = Number(body.rentAmount) || 0;
          }
          if (body.joinDate !== undefined) updates.joinDate = String(body.joinDate);
          if (body.status !== undefined) updates.status = String(body.status);
          if (body.rentStatus !== undefined) {
            updates.rentStatus = String(body.rentStatus);
          }
          if (body.notes !== undefined) {
            updates.notes = body.notes ? String(body.notes).trim() : null;
          }
          if (body.followup_date !== undefined) {
            updates.followup_date =
              typeof body.followup_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.followup_date.trim())
                ? body.followup_date.trim()
                : null;
          }
          if (body.followup_label !== undefined) {
            updates.followup_label = body.followup_label ? String(body.followup_label).trim() : null;
          }
          if (body.occupancy !== undefined) updates.occupancy = parseOccupancy(body.occupancy);
          if (body.uses_geyser !== undefined) updates.uses_geyser = Boolean(body.uses_geyser);
          if (body.rent_override !== undefined) {
            const raw = body.rent_override;
            const val = raw === null || raw === "" ? null : Number(raw);
            if (val !== null && (!Number.isFinite(val) || val < 0)) {
              throw new HttpError("Custom rent must be a number.", 400);
            }
            updates.rent_override = val;
          }

          const nextRoomNumber =
            body.roomNumber !== undefined
              ? body.roomNumber
                ? String(body.roomNumber).trim()
                : null
              : existing.roomNumber;

          const roomChanged = body.roomNumber !== undefined && nextRoomNumber !== existing.roomNumber;
          const rentRulesTouched =
            body.occupancy !== undefined || body.uses_geyser !== undefined || body.rent_override !== undefined;
          if (rentRulesTouched || roomChanged) {
            const nextRoom = await getRoomByNumber(nextRoomNumber);
            const merged = {
              roomNumber: nextRoomNumber,
              occupancy: (updates.occupancy ?? existing.occupancy) as string,
              uses_geyser: (updates.uses_geyser ?? existing.uses_geyser) as boolean,
              rent_override: (updates.rent_override !== undefined ? updates.rent_override : existing.rent_override) as
                | number
                | null,
            };
            if (nextRoom?.type !== "Double" && merged.occupancy === "whole_room") {
              merged.occupancy = "bed";
              updates.occupancy = "bed";
            }
            if (updates.status !== "Left" && existing.status !== "Left") {
              await assertRoomFits(nextRoomNumber, existing.id, parseOccupancy(merged.occupancy));
            }
            if (rentRulesTouched || (existing.occupancy != null && body.rentAmount === undefined)) {
              const computed = await resolveTenantRent(merged);
              if (computed !== null) updates.rentAmount = computed;
            }
          }

          if (roomChanged) {
            updates.roomNumber = nextRoomNumber;
            await supabaseAdmin.from("room_history").insert({
              room_number: nextRoomNumber || existing.roomNumber || "",
              tenant_id: existing.id,
              tenant_name: String(updates.name || existing.name),
              tenant_phone: String(updates.phone ?? existing.phone ?? ""),
              billing_month: new Date().toISOString().slice(0, 7),
              event_type: nextRoomNumber ? "Transferred" : "Moved Out",
              from_room: existing.roomNumber || null,
              to_room: nextRoomNumber || null,
              monthly_rent: Number(updates.rentAmount ?? existing.rentAmount) || null,
              notes: `Room updated from ${existing.roomNumber || "None"} to ${nextRoomNumber || "Unassigned"}`,
            });
          }

          if (updates.status === "Left" && existing.status !== "Left") {
            updates.left_date = new Date().toISOString().slice(0, 10);
            if (existing.roomNumber) {
              await supabaseAdmin.from("room_history").insert({
                room_number: existing.roomNumber,
                tenant_id: existing.id,
                tenant_name: String(updates.name || existing.name),
                tenant_phone: String(updates.phone ?? existing.phone ?? ""),
                billing_month: new Date().toISOString().slice(0, 7),
                event_type: "Moved Out",
                from_room: existing.roomNumber,
                monthly_rent: Number(updates.rentAmount ?? existing.rentAmount) || null,
                notes: "Marked Left by admin",
              });
            }
          }

          if (
            body.recordPayment === true &&
            updates.rentStatus === "Paid" &&
            existing.rentStatus !== "Paid"
          ) {
            const today = new Date().toISOString().split("T")[0];
            await supabaseAdmin.from("payments").insert({
              tenantId: existing.id,
              tenantName: updates.name || existing.name,
              room_number: nextRoomNumber || existing.roomNumber || null,
              billing_month: today.slice(0, 7),
              amount: Number(updates.rentAmount ?? existing.rentAmount) || 0,
              date: today,
              type: "Rent",
              method: "Cash",
              owner_id: existing.owner_id || null,
            });
          }

          const { data: updated, error: updErr } = await supabaseAdmin
            .from("tenants")
            .update(updates)
            .eq("id", id)
            .select("*")
            .single();
          if (updErr) throw new HttpError(updErr.message, 500);

          if (roomChanged || updates.occupancy !== undefined || updates.status !== undefined) {
            await Promise.all([
              recomputeRoomOccupancy(existing.roomNumber),
              roomChanged ? recomputeRoomOccupancy(nextRoomNumber) : Promise.resolve(),
            ]);
          }
          if (
            body.applyThisMonth === true &&
            updates.rentAmount !== undefined &&
            Number(updates.rentAmount) !== Number(existing.rentAmount)
          ) {
            await setCurrentMonthRentSnapshot(updated, Number(updates.rentAmount));
          }
          return json({ tenant: updated });
        }
        if (method === "DELETE") {
          const { data: existing, error: exErr } = await supabaseAdmin
            .from("tenants")
            .select("*")
            .eq("id", id)
            .maybeSingle();
          if (exErr) throw new HttpError(exErr.message, 500);
          if (!existing) throw new HttpError("Tenant not found.", 404);

          if (existing.deposit_amount) throw new HttpError("Keep the deposit history. Use move out instead of deleting this resident.", 409);
          const { data: deleted, error: delErr } = await supabaseAdmin
            .from("tenants")
            .delete()
            .eq("id", id)
            .select("*");
          if (delErr) throw new HttpError(delErr.message, 500);
          if (!deleted || deleted.length === 0) {
            throw new HttpError("Tenant not found.", 404);
          }
          await recomputeRoomOccupancy(existing.roomNumber);
          return json({ deleted: deleted[0] });
        }
      }

      const appApproveMatch = path.match(/^\/admin\/applications\/(\d+)\/approve$/);
      if (method === "POST" && appApproveMatch) {
        const id = Number(appApproveMatch[1]);
        const body = await parseJson(req);
        const roomNumber = String(body.roomNumber || "").trim();
        if (!roomNumber) throw new HttpError("Assign a room number before approving.", 400);
        const approveRoom = await getRoomByNumber(roomNumber);
        const occupancy: Occupancy = approveRoom?.type === "Double" ? parseOccupancy(body.occupancy) : "bed";
        const usesGeyser = Boolean(body.uses_geyser);
        const rentOverride =
          body.rent_override !== undefined && body.rent_override !== null && body.rent_override !== ""
            ? Number(body.rent_override)
            : null;
        const usesRentRules =
          body.occupancy !== undefined || body.uses_geyser !== undefined || body.rent_override !== undefined;
        const rentAmount = usesRentRules
          ? (await resolveTenantRent({ roomNumber, occupancy, uses_geyser: usesGeyser, rent_override: rentOverride })) ??
            Number(body.rentAmount)
          : Number(body.rentAmount);
        if (!Number.isFinite(rentAmount) || rentAmount <= 0) {
          throw new HttpError("Enter a valid monthly rent.", 400);
        }
        await assertRoomFits(roomNumber, id, occupancy);

        const { data: existing, error: exErr } = await supabaseAdmin
          .from("tenants")
          .select("*")
          .eq("id", id)
          .maybeSingle();
        if (exErr) throw new HttpError(exErr.message, 500);
        if (!existing) throw new HttpError("Application not found.", 404);
        const joining = ["pending", "rejected"].includes(existing.application_status) && !existing.approved_at && !existing.deposit_amount;

        const { error: updErr } = await supabaseAdmin
          .from("tenants")
          .update({
            application_status: "approved",
            ...(joining ? { deposit_method: depositMethod(body.depositMethod) } : {}),
            status: "Active",
            roomNumber,
            rentAmount,
            occupancy,
            uses_geyser: usesGeyser,
            rent_override: usesRentRules ? rentOverride : rentAmount,
            approved_at: existing.approved_at || new Date().toISOString(),
          })
          .eq("id", id);
        if (updErr) throw new HttpError(updErr.message, 500);

        if (existing.roomNumber !== roomNumber) {
          if (existing.roomNumber) {
            await adjustRoomOccupancy(existing.roomNumber, -1);
          }
          const { data: roomData } = await supabaseAdmin
            .from("rooms")
            .select("*")
            .eq("number", roomNumber)
            .limit(1)
            .maybeSingle();
          if (roomData) {
            await recomputeRoomOccupancy(roomNumber);
          } else {
            await supabaseAdmin.from("rooms").insert({
              number: roomNumber,
              type: "Single",
              status: "Occupied",
              price: rentAmount,
              floor: 1,
              capacity: 1,
              current_occupancy: 1,
              owner_id: null,
            });
          }
          const currentBm = new Date().toISOString().slice(0, 7);
          const { data: existingStay } = await supabaseAdmin
            .from("room_history")
            .select("id")
            .eq("tenant_id", id)
            .eq("billing_month", currentBm)
            .eq("room_number", roomNumber)
            .maybeSingle();
          if (!existingStay) {
            await supabaseAdmin.from("room_history").insert({
              room_number: roomNumber,
              tenant_id: id,
              tenant_name: existing.name,
              tenant_phone: existing.phone || null,
              billing_month: currentBm,
              event_type: "Stay",
              monthly_rent: rentAmount,
              notes: "Application approved",
            });
          }
        }
        return json({ ok: true });
      }

      const appRejectMatch = path.match(/^\/admin\/applications\/(\d+)\/reject$/);
      if (method === "POST" && appRejectMatch) {
        const id = Number(appRejectMatch[1]);
        const { error } = await supabaseAdmin
          .from("tenants")
          .update({
            application_status: "rejected",
            status: "Left",
            rejected_at: new Date().toISOString(),
          })
          .eq("id", id);
        if (error) throw new HttpError(error.message, 500);
        return json({ ok: true });
      }

      if (method === "POST" && path === "/admin/payments") {
        const body = await parseJson(req);
        const tenantId = Number(body.tenantId);
        const amount = Number(body.amount);
        const date = String(body.date || "").trim() || new Date().toISOString().split("T")[0];
        const billingMonth =
          typeof body.billing_month === "string" && /^\d{4}-\d{2}$/.test(body.billing_month.trim())
            ? body.billing_month.trim()
            : date.slice(0, 7);
        const methodVal = String(body.method || "Cash").trim() || "Cash";
        const typeVal = String(body.type || "Rent").trim() || "Rent";
        if (typeVal === "Security Deposit") throw new HttpError("Record deposits during admission, separately from rent.", 400);
        const notes = body.notes ? String(body.notes).trim() : null;

        if (!tenantId || !Number.isFinite(amount) || amount <= 0) {
          throw new HttpError("Valid tenantId and positive amount are required.", 400);
        }

        const { data: tenantRow, error: tenErr } = await supabaseAdmin
          .from("tenants")
          .select("*")
          .eq("id", tenantId)
          .maybeSingle();
        if (tenErr) throw new HttpError(tenErr.message, 500);
        if (!tenantRow) throw new HttpError("Tenant not found.", 404);

        const roomNumber = body.room_number
          ? String(body.room_number).trim()
          : tenantRow.roomNumber || null;

        const payment = await insertPaymentForTenant(tenantRow, {
          amount,
          billingMonth,
          date,
          method: methodVal,
          type: typeVal,
          notes,
          roomNumber,
        });

        return json({ payment }, 201);
      }

      const claimShotMatch = path.match(/^\/admin\/payment-claims\/(\d+)\/screenshot$/);
      if (method === "GET" && claimShotMatch) {
        const id = Number(claimShotMatch[1]);
        const { data: claim, error } = await supabaseAdmin
          .from("payment_claims")
          .select("id, screenshot_path")
          .eq("id", id)
          .maybeSingle();
        if (error) throw new HttpError(error.message, 500);
        if (!claim) throw new HttpError("Payment claim not found.", 404);
        if (!claim.screenshot_path) throw new HttpError("No screenshot was attached.", 404);
        const { data: signed, error: signErr } = await supabaseAdmin.storage
          .from(SCREENSHOT_BUCKET)
          .createSignedUrl(claim.screenshot_path, 600);
        if (signErr || !signed?.signedUrl) {
          throw new HttpError("Could not open the screenshot.", 500);
        }
        return json({ url: signed.signedUrl });
      }

      const claimDecisionMatch = path.match(/^\/admin\/payment-claims\/(\d+)\/(approve|reject)$/);
      if (method === "POST" && claimDecisionMatch) {
        const id = Number(claimDecisionMatch[1]);
        const decision = claimDecisionMatch[2];
        const body = await parseJson(req);

        const { data: claim, error: claimErr } = await supabaseAdmin
          .from("payment_claims")
          .select("*")
          .eq("id", id)
          .maybeSingle();
        if (claimErr) throw new HttpError(claimErr.message, 500);
        if (!claim) throw new HttpError("Payment claim not found.", 404);
        if (claim.status !== "pending") {
          throw new HttpError(`This payment was already ${claim.status}.`, 409);
        }

        const reviewedAt = new Date().toISOString();
        if (decision === "reject") {
          const reason = String(body.reason || "").trim().slice(0, 200) || null;
          const { data, error } = await supabaseAdmin
            .from("payment_claims")
            .update({
              status: "rejected",
              reject_reason: reason,
              reviewed_at: reviewedAt,
              reviewed_by: caller.email,
            })
            .eq("id", id)
            .eq("status", "pending")
            .select(CLAIM_PUBLIC_FIELDS)
            .maybeSingle();
          if (error) throw new HttpError(error.message, 500);
          if (!data) throw new HttpError("This payment was already checked.", 409);
          return json({ claim: data });
        }

        const amount =
          body.amount !== undefined && Number(body.amount) > 0 ? Number(body.amount) : Number(claim.amount);
        const billingMonth =
          typeof body.billing_month === "string" && /^\d{4}-\d{2}$/.test(body.billing_month.trim())
            ? body.billing_month.trim()
            : claim.billing_month;

        // Claim the row first so two quick taps can't create two payments.
        const { data: locked, error: lockErr } = await supabaseAdmin
          .from("payment_claims")
          .update({ status: "approved", reviewed_at: reviewedAt, reviewed_by: caller.email })
          .eq("id", id)
          .eq("status", "pending")
          .select("id")
          .maybeSingle();
        if (lockErr) throw new HttpError(lockErr.message, 500);
        if (!locked) throw new HttpError("This payment was already checked.", 409);

        const { data: tenantRow, error: tenErr } = await supabaseAdmin
          .from("tenants")
          .select("*")
          .eq("id", claim.tenant_id)
          .maybeSingle();
        if (tenErr || !tenantRow) {
          await supabaseAdmin
            .from("payment_claims")
            .update({ status: "pending", reviewed_at: null, reviewed_by: null })
            .eq("id", id);
          throw new HttpError("Tenant not found for this payment.", 404);
        }

        let payment: any;
        try {
          payment = await insertPaymentForTenant(tenantRow, {
            amount,
            billingMonth,
            date: String(claim.created_at || reviewedAt).slice(0, 10),
            method: claim.method || "UPI",
            type: "Rent",
            notes: claim.utr ? `UTR ${claim.utr} (checked from tenant's screenshot)` : "Checked from tenant's report",
            roomNumber: claim.room_number,
          });
        } catch (e) {
          await supabaseAdmin
            .from("payment_claims")
            .update({ status: "pending", reviewed_at: null, reviewed_by: null })
            .eq("id", id);
          throw e;
        }

        const { data: updatedClaim } = await supabaseAdmin
          .from("payment_claims")
          .update({ payment_id: payment.id, amount, billing_month: billingMonth })
          .eq("id", id)
          .select(CLAIM_PUBLIC_FIELDS)
          .maybeSingle();
        return json({ claim: updatedClaim, payment });
      }

      const paymentMatch = path.match(/^\/admin\/payments\/(\d+)$/);
      if (method === "PATCH" && paymentMatch) {
        const id = Number(paymentMatch[1]);
        const body = await parseJson(req);

        const { data: existing, error: findErr } = await supabaseAdmin
          .from("payments")
          .select("*")
          .eq("id", id)
          .maybeSingle();
        if (findErr) throw new HttpError(findErr.message, 500);
        if (!existing) throw new HttpError("Payment not found.", 404);

        const updates: Record<string, unknown> = {};
        if (body.amount !== undefined) {
          const amount = Number(body.amount);
          if (!Number.isFinite(amount) || amount <= 0) {
            throw new HttpError("Amount must be more than 0.", 400);
          }
          updates.amount = amount;
        }
        if (body.date !== undefined) {
          const date = String(body.date || "").trim();
          if (!isRealIsoDate(date)) throw new HttpError("Enter a valid payment date.", 400);
          updates.date = date;
        }
        if (body.billing_month !== undefined) {
          const bm = String(body.billing_month || "").trim();
          if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bm)) throw new HttpError("Enter a valid rent month.", 400);
          updates.billing_month = bm;
        }
        if (body.method !== undefined) {
          const m = String(body.method || "").trim().slice(0, 60);
          if (!m) throw new HttpError("Choose a payment mode.", 400);
          updates.method = m;
        }
        if (body.type !== undefined) {
          const t = String(body.type || "").trim();
          if (t === "Security Deposit" && existing.type !== t) throw new HttpError("Deposits are recorded during admission.", 400);
          if (!["Rent", "Security Deposit", "Bill", "Other"].includes(t)) {
            throw new HttpError("Unknown payment type.", 400);
          }
          updates.type = t;
        }
        if (body.notes !== undefined) {
          const n = body.notes === null ? "" : String(body.notes).trim().slice(0, 500);
          updates.notes = n || null;
        }
        if (Object.keys(updates).length === 0) {
          throw new HttpError("Nothing to change.", 400);
        }

        const { data, error } = await supabaseAdmin
          .from("payments")
          .update(updates)
          .eq("id", id)
          .select("*")
          .maybeSingle();
        if (error) throw new HttpError(error.message, 500);
        if (!data) throw new HttpError("Payment not found.", 404);
        await refreshTenantRentStatus(existing.tenantId);
        return json({ payment: data });
      }

      if (method === "DELETE" && paymentMatch) {
        const id = Number(paymentMatch[1]);
        const { data, error } = await supabaseAdmin
          .from("payments")
          .delete()
          .eq("id", id)
          .select("*");
        if (error) throw new HttpError(error.message, 500);
        if (!data || data.length === 0) throw new HttpError("Payment not found.", 404);
        await refreshTenantRentStatus(data[0].tenantId);
        return json({ deleted: data[0] });
      }

      if (method === "POST" && path === "/admin/expenses") {
        const body = await parseJson(req);
        const title = String(body.title || "").trim();
        const amount = Number(body.amount);
        const category = String(body.category || "Maintenance").trim();
        const date =
          String(body.date || "").trim() ||
          new Date().toISOString().split("T")[0];
        const description = String(body.description || "").trim();

        if (!title || !Number.isFinite(amount) || amount < 0) {
          throw new HttpError("Valid title and amount are required.", 400);
        }

        const { data, error } = await supabaseAdmin
          .from("expenses")
          .insert({
            title,
            amount,
            category,
            date,
            description,
            owner_id: null,
          })
          .select("*")
          .single();
        if (error) throw new HttpError(error.message, 500);
        return json({ expense: data }, 201);
      }

      const expenseMatch = path.match(/^\/admin\/expenses\/(\d+)$/);
      if (method === "DELETE" && expenseMatch) {
        const id = Number(expenseMatch[1]);
        const { data, error } = await supabaseAdmin
          .from("expenses")
          .delete()
          .eq("id", id)
          .select("*");
        if (error) throw new HttpError(error.message, 500);
        if (!data || data.length === 0) throw new HttpError("Expense not found.", 404);
        return json({ deleted: data[0] });
      }

      const complaintMatch = path.match(/^\/admin\/complaints\/(\d+)$/);
      if (complaintMatch) {
        const id = Number(complaintMatch[1]);
        if (method === "PATCH") {
          const body = await parseJson(req);
          const status = String(body.status || "");
          if (!["Pending", "In Progress", "Resolved"].includes(status)) {
            throw new HttpError("Invalid complaint status.", 400);
          }
          const { data, error } = await supabaseAdmin
            .from("complaints")
            .update({ status })
            .eq("id", id)
            .select("*")
            .maybeSingle();
          if (error) throw new HttpError(error.message, 500);
          if (!data) throw new HttpError("Complaint not found.", 404);
          return json({ complaint: data });
        }
        if (method === "DELETE") {
          const { data, error } = await supabaseAdmin
            .from("complaints")
            .delete()
            .eq("id", id)
            .select("*");
          if (error) throw new HttpError(error.message, 500);
          if (!data || data.length === 0) {
            throw new HttpError("Complaint not found.", 404);
          }
          return json({ deleted: data[0] });
        }
      }

      // Applies the current rates to every tenant without a custom rent. This month's dues are
      // already fixed by this month's snapshot, so the new rents count from next month.
      if (method === "POST" && path === "/admin/rent/recalculate") {
        await ensureMonthlySnapshots();
        const rates = await getRentRates();
        const { data: list, error } = await supabaseAdmin
          .from("tenants")
          .select("id, name, roomNumber, rentAmount, occupancy, uses_geyser, rent_override, status, application_status")
          .neq("status", "Left")
          .not("roomNumber", "is", null);
        if (error) throw new HttpError(error.message, 500);
        const changed: Array<{ id: number; name: string; from: number; to: number }> = [];
        for (const t of list || []) {
          if (t.application_status === "pending" || t.application_status === "rejected") continue;
          if (t.rent_override !== null && t.rent_override !== undefined) continue;
          const next = await resolveTenantRent(t, rates);
          if (next === null || Number(next) === Number(t.rentAmount || 0)) continue;
          changed.push({ id: t.id, name: t.name, from: Number(t.rentAmount || 0), to: next });
        }
        if (url.searchParams.get("preview") === "1") return json({ preview: true, changed });
        for (const c of changed) {
          await supabaseAdmin.from("tenants").update({ rentAmount: c.to }).eq("id", c.id);
        }
        return json({ preview: false, changed });
      }

      if (method === "PUT" && path === "/admin/settings") {
        const body = await parseJson(req);
        const payload = {
          id: Number(body.id) || 1,
          pgName: String(body.pgName || "").trim(),
          address: String(body.address || "").trim(),
          defaultRentDay: Number(body.defaultRentDay) || 1,
          managerName: String(body.managerName || "").trim(),
          managerPhone: String(body.managerPhone || "").trim(),
        };
        const rateFields: Array<[string, string]> = [
          ["rate_single", "rate_single"],
          ["rate_double_bed", "rate_double_bed"],
          ["rate_double_whole", "rate_double_whole"],
          ["rate_triple_bed", "rate_triple_bed"],
          ["geyser_charge", "geyser_charge"],
        ];
        for (const [key, col] of rateFields) {
          if (body[key] !== undefined && body[key] !== null && body[key] !== "") {
            const v = Number(body[key]);
            if (!Number.isFinite(v) || v < 0) throw new HttpError("Rent rates must be numbers.", 400);
            (payload as Record<string, unknown>)[col] = v;
          }
        }
        const { data, error } = await supabaseAdmin
          .from("settings")
          .upsert(payload)
          .select("*")
          .single();
        if (error) throw new HttpError(error.message, 500);
        return json({ settings: data });
      }

      if (method === "POST" && path === "/admin/invitations") {
        const body = await parseJson(req);
        const tenantId = Number(body.tenantId);
        const tenantEmail = String(body.tenantEmail || "").toLowerCase().trim();
        const tenantName = String(body.tenantName || "").trim();
        if (!tenantId || !tenantEmail || !tenantName) {
          throw new HttpError("Missing tenantId, tenantEmail, or tenantName.", 400);
        }

        const { data: recentInvite } = await supabaseAdmin
          .from("invitations")
          .select("*")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (recentInvite && !recentInvite.is_accepted) {
          const ageMs = Date.now() - new Date(recentInvite.created_at).getTime();
          if (ageMs < 60 * 60 * 1000) {
            return json({ invitation: recentInvite, reused: true });
          }
        }

        const token = generateInviteToken();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        const { data: created, error } = await supabaseAdmin
          .from("invitations")
          .insert({
            token,
            tenant_id: tenantId,
            tenant_email: tenantEmail,
            tenant_name: tenantName,
            is_accepted: false,
            expires_at: expiresAt,
          })
          .select("*")
          .single();
        if (error) throw new HttpError(error.message, 500);
        return json({ invitation: created, reused: false }, 201);
      }

      if (method === "POST" && path === "/admin/ai") {
        if (caller.email) {
          if (!AI_ADMIN_EMAILS.has(caller.email)) {
            throw new HttpError(
              "AI Assistant is restricted to sudhirkataria8765@gmail.com and sushantkat@gmail.com.",
              403
            );
          }
        } else if (caller.workosUserId !== "user_01M0BTHY1GA12RB5MQ7T8TV9MB") {
          throw new HttpError(
            "Add WORKOS_API_KEY to Supabase Edge Function secrets to verify your admin email for AI access.",
            403
          );
        }

        const body = await parseJson(req);
        const queryText = String(body.query || "").trim();
        if (!queryText) throw new HttpError("Query is required.", 400);
        if (!GEMINI_API_KEY) {
          return json({
            configured: false,
            text: "AI Assistant is not configured yet. Add GEMINI_API_KEY in Supabase Edge Function secrets to enable it.",
          });
        }

        const [tenRes, roomRes, payRes, expRes] = await Promise.all([
          supabaseAdmin.from("tenants").select("name, roomNumber, status, rentStatus, phone, left_date"),
          supabaseAdmin.from("rooms").select("number, type, status, price"),
          supabaseAdmin.from("payments").select("amount, billing_month, date, method"),
          supabaseAdmin.from("expenses").select("amount"),
        ]);

        const tenantsList = tenRes.data || [];
        const activeTenantsList = tenantsList.filter((t: any) => t.status !== "Left");
        const leftTenantsList = tenantsList.filter((t: any) => t.status === "Left");
        const roomsList = roomRes.data || [];
        const totalRevenue = (payRes.data || []).reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
        const byMonth: Record<string, number> = {};
        (payRes.data || []).forEach((p: any) => {
          const m = p.billing_month || (p.date ? String(p.date).slice(0, 7) : "Unknown");
          byMonth[m] = (byMonth[m] || 0) + Number(p.amount || 0);
        });
        const totalExpenses = (expRes.data || []).reduce((s: number, e: any) => s + Number(e.amount || 0), 0);
        const occupiedRooms = roomsList.filter((r: any) => r.status === "Occupied").length;

        const prompt = `You are an AI assistant for Ashirwad PG Management Dashboard.
CURRENT STATUS:
- Active Tenants: ${activeTenantsList.length} (Former/Left Tenants in History: ${leftTenantsList.length})
- Total Rooms: ${roomsList.length}
- Occupied Rooms: ${occupiedRooms}
- Revenue By Billing Month: ${Object.entries(byMonth).sort().map(([m, amt]) => `${m}: ₹${amt}`).join(", ")}
- Total All-Time Revenue: ₹${totalRevenue}
- Total All-Time Expenses: ₹${totalExpenses}

ACTIVE TENANTS:
${activeTenantsList.map((t: any) => `- ${t.name} (Room ${t.roomNumber}): ${t.status}, Rent: ${t.rentStatus}, Phone: ${t.phone || "N/A"}`).join("\n")}

FORMER / LEFT TENANTS:
${leftTenantsList.map((t: any) => `- ${t.name} (Room ${t.roomNumber}, Left: ${t.left_date || "Oct 2026"}): Phone: ${t.phone || "N/A"}`).join("\n")}

ROOM LIST:
${roomsList.map((r: any) => `- ${r.number} (${r.type}): ${r.status}, ₹${r.price}`).join("\n")}

User Query: ${queryText}
Be concise, professional, and helpful.`;

        const result = await generateWithFallback(prompt, {
          apiKey: GEMINI_API_KEY,
          models: buildModelList(GEMINI_MODEL, GEMINI_FALLBACK_MODELS),
        });
        if (!result.ok) {
          console.error(
            `Gemini gave no answer after ${result.tries} tries (last status ${result.lastStatus ?? "none"})`
          );
          throw new HttpError(
            result.busy
              ? "Google's AI is very busy right now, so I couldn't get an answer. Please try again in a minute."
              : "The AI service couldn't answer that just now. Please try again in a bit.",
            result.busy ? 503 : 502
          );
        }
        const text = result.text || "I couldn't generate a response based on the current data.";
        return json({ configured: true, text });
      }
    }

    throw new HttpError(`Route not found: ${method} ${path}`, 404);
  } catch (err) {
    if (err instanceof HttpError) {
      return errResponse(err.message, err.status);
    }
    console.error("Unhandled pg-api error:", err);
    return errResponse("Internal server error.", 500);
  }
}

Deno.serve(handleRequest);
