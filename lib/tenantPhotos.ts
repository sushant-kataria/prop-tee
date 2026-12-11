import { useEffect, useState } from 'react';
import { apiRequest } from './api';
import { loadTenantFiles } from './tenantFiles';

// Tenant lists come without photos so the app opens fast. The Tenants and
// Applications pages load every photo here once, after the list is on screen.

type PhotoMap = Record<string, string>;

let photos: PhotoMap | null = null;
let inflight: Promise<PhotoMap> | null = null;

export function loadTenantPhotos(): Promise<PhotoMap> {
  if (photos) return Promise.resolve(photos);
  if (!inflight) {
    inflight = apiRequest<{ data: PhotoMap }>('/admin/tenant-photos')
      .then((res) => {
        photos = res?.data || {};
        return photos;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** All tenant photos by tenant id; empty until they arrive. */
export function useTenantPhotos(enabled = true): PhotoMap {
  const [map, setMap] = useState<PhotoMap>(() => photos || {});
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () =>
      loadTenantPhotos()
        .then((m) => alive && setMap(m))
        .catch((e) => console.warn('Tenant photos failed to load:', e));
    load();
    const onInvalidate = (event: Event) => {
      const table = (event as CustomEvent<{ table?: string }>).detail?.table;
      if (!table || table === '*' || table === 'tenants' || table === 'applications') {
        photos = null;
        load();
      }
    };
    window.addEventListener('pg:invalidate', onInvalidate);
    return () => {
      alive = false;
      window.removeEventListener('pg:invalidate', onInvalidate);
    };
  }, [enabled]);
  return map;
}

/** The tenant's photo, from the row if it's there, otherwise fetched once. */
export async function resolveTenantPhoto(row: {
  id?: number | string | null;
  photo?: string | null;
  has_photo?: boolean;
}): Promise<string | null> {
  if (row.photo) return row.photo;
  if (row.id === undefined || row.id === null || row.has_photo === false) return null;
  const files = await loadTenantFiles(row.id);
  return files.photo || null;
}
