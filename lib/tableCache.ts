import { apiRequest } from './api';

// One shared copy of each owner table, so the header and the page don't each
// download it, and switching tabs shows the last copy straight away while a
// fresh one loads in the background.
//
// The last copy is also saved on the phone, so the app shows it the moment it
// opens and then refreshes it quietly. Tables asked for at the same moment are
// fetched together in one request.

// Tenants and applications are fetched without photos and ID scans (they were
// ~90% of the download); the app loads those only when someone opens them.
const LITE_TABLES = new Set(['tenants', 'applications']);
const FRESH_MS = 20_000;
const SAVED_KEY = 'pg_saved_tables_v1';
// Columns never saved on the phone: they are large, and lists don't need them.
const UNSAVED_COLUMNS = ['photo', 'id_file_1', 'id_file_2'];

type Entry = { data: unknown; at: number; gen: number };

const cache = new Map<string, Entry>();
const inflight = new Map<string, { gen: number; promise: Promise<unknown> }>();
const generation = new Map<string, number>();
let cacheUser = '';

const genOf = (name: string) => generation.get(name) || 0;
const norm = (user: string) => (user || '').trim().toLowerCase();

// ---------- saved copy on the phone ----------

function readSaved(): { user: string; tables: Record<string, unknown> } | null {
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.user !== 'string' || !parsed.tables || typeof parsed.tables !== 'object') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Load the saved copy for this person into memory, marked old so it gets refreshed. */
function loadSaved(user: string) {
  if (!user) return;
  const saved = readSaved();
  if (!saved || saved.user !== user) return;
  for (const [name, data] of Object.entries(saved.tables)) {
    if (!cache.has(name)) cache.set(name, { data, at: 0, gen: -1 });
  }
}

const slim = (data: unknown): unknown => {
  if (!Array.isArray(data)) return data;
  return data.map((row) => {
    if (!row || typeof row !== 'object') return row;
    let out: Record<string, unknown> | null = null;
    for (const col of UNSAVED_COLUMNS) {
      if ((row as Record<string, unknown>)[col]) {
        out = out || { ...(row as Record<string, unknown>) };
        out[col] = null;
      }
    }
    return out || row;
  });
};

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleSave() {
  if (typeof window === 'undefined' || !cacheUser) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tables: Record<string, unknown> = {};
    for (const [name, entry] of cache) tables[name] = slim(entry.data);
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify({ user: cacheUser, tables }));
    } catch (e) {
      // Phone storage full or blocked: the app still works, it just won't open instantly.
      console.warn('Could not save tables on this device:', e);
    }
  }, 400);
}

/** Forget the saved copy, for sign-out. */
export function clearSavedTables() {
  if (saveTimer) clearTimeout(saveTimer);
  cache.clear();
  inflight.clear();
  generation.clear();
  cacheUser = '';
  try {
    localStorage.removeItem(SAVED_KEY);
  } catch {
    /* ignore */
  }
}

// ---------- in-memory cache ----------

/** Forget everything when a different person signs in. */
export function setCacheUser(user: string) {
  const next = norm(user);
  if (next === cacheUser) return;
  cacheUser = next;
  cache.clear();
  inflight.clear();
  generation.clear();
  loadSaved(next);
}

export function getCachedTable<T = unknown>(name: string): T | undefined {
  return cache.get(name)?.data as T | undefined;
}

/** Mark a table out of date, so the next read fetches it again. */
export function markTableStale(name: string) {
  generation.set(name, genOf(name) + 1);
}

// ---------- fetching, several tables per request ----------

type Waiter = { resolve: (v: unknown) => void; reject: (e: unknown) => void };
const queued = new Map<string, Waiter[]>();
let flushScheduled = false;
// Set when the server doesn't know /admin/tables yet (an older pg-api).
let bundleUnsupported = false;

function store(name: string, gen: number, data: unknown) {
  const current = cache.get(name);
  if (!current || current.gen <= gen) {
    cache.set(name, { data, at: Date.now(), gen });
    scheduleSave();
  }
}

function fetchOne(name: string): Promise<unknown> {
  const query = `/admin/table?name=${encodeURIComponent(name)}${LITE_TABLES.has(name) ? '&lite=1' : ''}`;
  return apiRequest<{ data: unknown }>(query).then((res) => res?.data ?? null);
}

async function flush() {
  flushScheduled = false;
  const batch = new Map(queued);
  queued.clear();
  const names = [...batch.keys()];
  if (names.length === 0) return;

  const settle = (name: string, ok: boolean, value: unknown) => {
    for (const w of batch.get(name) || []) (ok ? w.resolve : w.reject)(value);
  };
  const one = (name: string) =>
    fetchOne(name).then(
      (data) => settle(name, true, data),
      (err) => settle(name, false, err)
    );

  if (names.length === 1 || bundleUnsupported) {
    await Promise.all(names.map(one));
    return;
  }

  let res: { data?: Record<string, unknown>; errors?: Record<string, string> } | null = null;
  try {
    const lite = names.filter((n) => LITE_TABLES.has(n));
    res = await apiRequest(
      `/admin/tables?names=${encodeURIComponent(names.join(','))}${
        lite.length ? `&lite=${encodeURIComponent(lite.join(','))}` : ''
      }`
    );
  } catch (err) {
    // Older server without /admin/tables: fetch each table on its own.
    if (err instanceof Error && /route not found/i.test(err.message)) bundleUnsupported = true;
    await Promise.all(names.map(one));
    return;
  }
  for (const name of names) {
    if (res?.data && name in res.data) settle(name, true, res.data[name] ?? null);
    else settle(name, false, new Error(res?.errors?.[name] || `Could not load ${name}.`));
  }
}

function enqueue(name: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const list = queued.get(name) || [];
    list.push({ resolve, reject });
    queued.set(name, list);
    if (!flushScheduled) {
      flushScheduled = true;
      // Wait one tick, so every part of a screen that asks while it opens joins in.
      setTimeout(() => void flush(), 0);
    }
  });
}

export function fetchTable<T = unknown>(name: string): Promise<T> {
  const gen = genOf(name);
  const entry = cache.get(name);
  if (entry && entry.gen === gen && Date.now() - entry.at < FRESH_MS) {
    return Promise.resolve(entry.data as T);
  }
  const running = inflight.get(name);
  if (running && running.gen === gen) return running.promise as Promise<T>;

  const promise = enqueue(name)
    .then((data) => {
      store(name, gen, data);
      return data;
    })
    .finally(() => {
      if (inflight.get(name)?.promise === promise) inflight.delete(name);
    });
  inflight.set(name, { gen, promise });
  return promise as Promise<T>;
}

if (typeof window !== 'undefined') {
  // Show the last saved copy from the very first screen, before sign-in finishes.
  try {
    const savedUser = norm(localStorage.getItem('pg_user_email') || '');
    if (savedUser) {
      cacheUser = savedUser;
      loadSaved(savedUser);
    }
  } catch {
    /* ignore */
  }

  // Registered when this module loads, so it runs before any screen's own
  // listener and they all fetch the new copy once, together.
  window.addEventListener('pg:invalidate', (event) => {
    const table = (event as CustomEvent<{ table?: string }>).detail?.table;
    if (!table || table === '*') {
      for (const name of new Set([...cache.keys(), ...generation.keys()])) markTableStale(name);
    } else {
      markTableStale(table);
    }
  });
}
