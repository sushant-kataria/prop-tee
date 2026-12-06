import { apiRequest } from './api';

// One shared copy of each owner table, so the header and the page don't each
// download it, and switching tabs shows the last copy straight away while a
// fresh one loads in the background.

// Tenants and applications are fetched without ID scans (they were ~90% of the
// download); the app loads a scan only when someone opens it.
const LITE_TABLES = new Set(['tenants', 'applications']);
const FRESH_MS = 20_000;

type Entry = { data: unknown; at: number; gen: number };

const cache = new Map<string, Entry>();
const inflight = new Map<string, { gen: number; promise: Promise<unknown> }>();
const generation = new Map<string, number>();
let cacheUser = '';

const genOf = (name: string) => generation.get(name) || 0;

/** Forget everything when a different person signs in. */
export function setCacheUser(user: string) {
  if (user === cacheUser) return;
  cacheUser = user;
  cache.clear();
  inflight.clear();
  generation.clear();
}

export function getCachedTable<T = unknown>(name: string): T | undefined {
  return cache.get(name)?.data as T | undefined;
}

/** Mark a table out of date, so the next read fetches it again. */
export function markTableStale(name: string) {
  generation.set(name, genOf(name) + 1);
}

export function fetchTable<T = unknown>(name: string): Promise<T> {
  const gen = genOf(name);
  const entry = cache.get(name);
  if (entry && entry.gen === gen && Date.now() - entry.at < FRESH_MS) {
    return Promise.resolve(entry.data as T);
  }
  const running = inflight.get(name);
  if (running && running.gen === gen) return running.promise as Promise<T>;

  const query = `/admin/table?name=${encodeURIComponent(name)}${LITE_TABLES.has(name) ? '&lite=1' : ''}`;
  const promise = apiRequest<{ data: unknown }>(query)
    .then((res) => {
      const data = res?.data ?? null;
      const current = cache.get(name);
      if (!current || current.gen <= gen) cache.set(name, { data, at: Date.now(), gen });
      return data;
    })
    .finally(() => {
      if (inflight.get(name)?.promise === promise) inflight.delete(name);
    });
  inflight.set(name, { gen, promise });
  return promise as Promise<T>;
}

if (typeof window !== 'undefined') {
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
