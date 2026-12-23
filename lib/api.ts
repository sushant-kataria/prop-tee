import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase';

type TokenGetter = () => Promise<string | null | undefined>;

let accessTokenGetter: TokenGetter | null = null;

export function setAccessTokenGetter(getter: TokenGetter | null) {
  accessTokenGetter = getter;
}

export async function getWorkosAccessToken(): Promise<string | null> {
  if (!accessTokenGetter) return null;
  try {
    const token = await accessTokenGetter();
    return token || null;
  } catch {
    return null;
  }
}

export const PG_API_BASE = `${SUPABASE_URL}/functions/v1/pg-api`;

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  if (path === '/my/dashboard') {
    const { getDemoTableData } = await import('./demoData');
    const id = Number(new URLSearchParams(location.search).get('t') || 104);
    return { tenant: getDemoTableData('tenants').find(t => t.id === id), monthBilled: true, complaints: [], claims: [],
      roomHistory: getDemoTableData('room_history').filter(h => h.tenant_id === id), payments: getDemoTableData('payments').filter(p => p.tenantId === id) } as any;
  }
  const { skipAuth = false, headers: customHeaders, ...rest } = options;

  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    ...(customHeaders as Record<string, string> | undefined),
  };

  if (rest.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  if (!skipAuth) {
    const token = await getWorkosAccessToken();
    if (!token) {
      throw new Error('Authentication required. Please sign in again.');
    }
    headers['x-workos-token'] = token;
  }

  const res = await fetch(`${PG_API_BASE}${path}`, {
    ...rest,
    headers,
  });

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { error: text };
  }

  if (!res.ok) {
    throw new Error(parsed?.error || `Request failed (${res.status})`);
  }

  return parsed as T;
}

export function invalidateTables(...tables: string[]) {
  if (typeof window === 'undefined') return;
  for (const table of tables) {
    window.dispatchEvent(new CustomEvent('pg:invalidate', { detail: { table } }));
  }
}

export function subscribeTableInvalidation(table: string, callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<{ table?: string }>).detail;
    if (!detail?.table || detail.table === table || detail.table === '*') {
      callback();
    }
  };
  window.addEventListener('pg:invalidate', handler);
  return () => window.removeEventListener('pg:invalidate', handler);
}
