// Sends each tenant a WhatsApp reminder on the day they promised to pay (tenants.followup_date),
// through Meta's WhatsApp Cloud API with an approved "utility" template.
//
// Safe by default: nothing is sent unless WHATSAPP_REMINDERS_ENABLED is "true" AND the WhatsApp
// secrets are set. Otherwise (or with {"dry_run": true}) it only returns who would be reminded.
// Called once a day by pg_cron (see supabase/whatsapp_reminders_cron.sql) with the shared secret
// in the x-cron-secret header. Setup steps: supabase/WHATSAPP_REMINDERS.md.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CRON_SECRET = Deno.env.get("REMINDERS_CRON_SECRET") || "";
const ENABLED = (Deno.env.get("WHATSAPP_REMINDERS_ENABLED") || "").toLowerCase() === "true";
const WA_TOKEN = Deno.env.get("WHATSAPP_TOKEN") || "";
const WA_PHONE_NUMBER_ID = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") || "";
const WA_TEMPLATE = Deno.env.get("WHATSAPP_TEMPLATE_NAME") || "promised_rent_reminder";
const WA_TEMPLATE_LANG = Deno.env.get("WHATSAPP_TEMPLATE_LANG") || "en";
const WA_GRAPH_VERSION = Deno.env.get("WHATSAPP_GRAPH_VERSION") || "v23.0";

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Today's date in India (the PG's time zone), as YYYY-MM-DD. */
function todayIST(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function whatsappNumber(phone: unknown): string {
  const ten = String(phone || "").replace(/\D/g, "").slice(-10);
  return ten.length === 10 ? `91${ten}` : "";
}

type Pay = { tenantId: number | string; amount: number; date: string | null; billing_month: string | null; type: string | null };
type Hist = { tenant_id: number | null; billing_month: string | null; event_type: string; monthly_rent: number | null };

/**
 * Rent still owed, by month, as of `month`. Same rules as lib/balances.ts
 * (computeTenantBalanceSummary): expected rent per month comes from the room_history snapshots,
 * later overpayments clear the oldest dues first.
 */
function dues(tenant: any, month: string, payments: Pay[], allHistory: Hist[]) {
  const tid = String(tenant.id);
  const pays = payments.filter((p) => String(p.tenantId) === tid && (p.type || "Rent") === "Rent");
  const hist = allHistory.filter(
    (h) =>
      h.tenant_id != null &&
      String(h.tenant_id) === tid &&
      ["Stay", "Moved Out", "Transferred"].includes(h.event_type)
  );
  const billMonth = (p: Pay) => p.billing_month || (p.date ? p.date.slice(0, 7) : "");
  const months = new Set<string>();
  hist.forEach((h) => h.billing_month && h.billing_month <= month && months.add(h.billing_month));
  pays.forEach((p) => {
    const bm = billMonth(p);
    if (bm && bm <= month) months.add(bm);
  });
  if (tenant.status !== "Left") months.add(month);
  const snapshotMonths = new Set(allHistory.map((h) => h.billing_month).filter(Boolean) as string[]);

  const items = [...months].sort().map((ym) => {
    const forMonth = hist.filter((h) => h.billing_month === ym);
    const expected = forMonth.length
      ? forMonth.reduce((mx, h) => Math.max(mx, Number(h.monthly_rent ?? 0)), 0)
      : ym === month && tenant.status !== "Left" && !snapshotMonths.has(ym)
      ? Number(tenant.rentAmount || 0)
      : 0;
    const paid = pays.filter((p) => billMonth(p) === ym).reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const raw = expected - paid;
    return { month: ym, expected, raw, due: Math.max(0, raw) };
  });
  let credit = 0;
  items.forEach((i) => {
    if (i.expected > 0 && i.raw < 0) {
      credit += -i.raw;
      i.due = 0;
    }
  });
  for (const i of items) {
    if (i.due > 0 && credit > 0) {
      const used = Math.min(i.due, credit);
      i.due -= used;
      credit -= used;
    }
  }
  const owing = items.filter((i) => i.due > 0);
  return {
    total: owing.reduce((s, i) => s + i.due, 0),
    months: (owing.length ? owing.map((i) => i.month) : [month]).map(monthLabel).join(" + "),
  };
}

async function sendTemplate(to: string, params: string[]) {
  const res = await fetch(
    `https://graph.facebook.com/${WA_GRAPH_VERSION}/${WA_PHONE_NUMBER_ID}/messages`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${WA_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: WA_TEMPLATE,
          language: { code: WA_TEMPLATE_LANG },
          components: [
            { type: "body", parameters: params.map((text) => ({ type: "text", text })) },
          ],
        },
      }),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message || `WhatsApp API error ${res.status}`);
  return String(body?.messages?.[0]?.id || "");
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!CRON_SECRET || req.headers.get("x-cron-secret") !== CRON_SECRET) {
    return json({ error: "Unauthorized" }, 401);
  }
  const input = await req.json().catch(() => ({} as Record<string, unknown>));
  const today = typeof input.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : todayIST();
  const month = today.slice(0, 7);
  const canSend = ENABLED && WA_TOKEN && WA_PHONE_NUMBER_ID && input.dry_run !== true;

  const { data: tenants, error } = await db
    .from("tenants")
    .select("id, name, phone, roomNumber, rentAmount, status, followup_date")
    .neq("status", "Left")
    .eq("followup_date", today);
  if (error) return json({ error: error.message }, 500);
  if (!tenants?.length) return json({ date: today, mode: canSend ? "send" : "dry_run", reminders: [] });

  const ids = tenants.map((t: any) => t.id);
  const [payRes, histRes, logRes] = await Promise.all([
    db.from("payments").select("tenantId, amount, date, billing_month, type").in("tenantId", ids),
    // All snapshots: a month with any snapshot means "no snapshot for you" counts as 0 owed.
    db.from("room_history").select("tenant_id, billing_month, event_type, monthly_rent").range(0, 9999),
    db.from("reminder_log").select("tenant_id").eq("promised_date", today).eq("status", "sent").in("tenant_id", ids),
  ]);
  if (payRes.error || histRes.error || logRes.error) {
    return json({ error: (payRes.error || histRes.error || logRes.error)!.message }, 500);
  }
  const alreadySent = new Set((logRes.data || []).map((r: any) => String(r.tenant_id)));

  const reminders: Record<string, unknown>[] = [];
  for (const t of tenants as any[]) {
    const owed = dues(t, month, payRes.data as Pay[], histRes.data as Hist[]);
    const to = whatsappNumber(t.phone);
    const row: Record<string, unknown> = {
      tenant_id: t.id,
      name: t.name,
      room: t.roomNumber,
      amount: owed.total,
      months: owed.months,
    };
    if (owed.total <= 0) { reminders.push({ ...row, result: "skipped: nothing owed" }); continue; }
    if (!to) { reminders.push({ ...row, result: "skipped: no valid mobile number" }); continue; }
    if (alreadySent.has(String(t.id))) { reminders.push({ ...row, result: "skipped: already sent today" }); continue; }
    if (!canSend) { reminders.push({ ...row, result: "would send" }); continue; }

    const first = String(t.name || "").trim().split(/\s+/)[0] || "there";
    const params = [first, String(t.roomNumber || "N/A"), Math.round(owed.total).toLocaleString("en-IN"), owed.months];
    try {
      const messageId = await sendTemplate(to, params);
      await db.from("reminder_log").insert({
        tenant_id: t.id, promised_date: today, amount: owed.total, status: "sent", wa_message_id: messageId,
      });
      reminders.push({ ...row, result: "sent" });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await db.from("reminder_log").insert({
        tenant_id: t.id, promised_date: today, amount: owed.total, status: "failed", error: msg.slice(0, 500),
      });
      reminders.push({ ...row, result: `failed: ${msg}` });
    }
  }
  return json({ date: today, mode: canSend ? "send" : "dry_run", reminders });
});
