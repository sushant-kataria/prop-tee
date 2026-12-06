import { apiRequest } from './api';

export type TenantFiles = {
  id: number | string;
  photo?: string | null;
  id_type_1?: string | null;
  id_file_1?: string | null;
  id_type_2?: string | null;
  id_file_2?: string | null;
};

type FileRow = {
  id?: number | string | null;
  id_file_1?: string | null;
  id_file_2?: string | null;
};

const loaded = new Map<string, Promise<TenantFiles>>();

export function loadTenantFiles(id: number | string): Promise<TenantFiles> {
  const key = String(id);
  let promise = loaded.get(key);
  if (!promise) {
    promise = apiRequest<{ data: TenantFiles }>(`/admin/tenants/${encodeURIComponent(key)}/files`).then(
      (res) => res.data
    );
    promise.catch(() => loaded.delete(key));
    loaded.set(key, promise);
  }
  return promise;
}

/** The scan itself, from the row if it's there, otherwise fetched once. */
export async function resolveTenantFile(row: FileRow, key: 'id_file_1' | 'id_file_2'): Promise<string | null> {
  if (row[key]) return row[key] || null;
  if (row.id === undefined || row.id === null) return null;
  const files = await loadTenantFiles(row.id);
  return files[key] || null;
}

if (typeof window !== 'undefined') {
  window.addEventListener('pg:invalidate', () => loaded.clear());
}
