import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { CloudTenant } from './cloudTenants';
import { resolveTenantPhoto } from './tenantPhotos';

export const PVR_DEFAULTS = {
  addressToVerify: '1903-H, Gali NO.8, Rajiv Nagar, Gurugram',
  policeStation: 'Sector 14, Gurgaon',
  purpose:
    'Verification of paying guest (PG) resident for rental accommodation compliance and security records.',
};

function wrap(text: string, max = 62): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > max) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

async function embedPhoto(doc: PDFDocument, dataUrl?: string | null) {
  if (!dataUrl || !dataUrl.startsWith('data:image')) return null;
  const base64 = dataUrl.split(',')[1];
  if (!base64) return null;
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  try {
    if (dataUrl.includes('image/png')) return await doc.embedPng(bytes);
    return await doc.embedJpg(bytes);
  } catch {
    return null;
  }
}

export async function buildFilledPvrPdf(tenant: CloudTenant): Promise<Uint8Array> {
  const template = await fetch(`${import.meta.env.BASE_URL}forms/PVR.pdf`);
  if (!template.ok) throw new Error('Could not load the PVR template.');
  const doc = await PDFDocument.load(await template.arrayBuffer());
  const page = doc.getPages()[0];
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const { height } = page.getSize();
  const color = rgb(0, 0, 0);

  const draw = (text: string, x: number, yFromTop: number, size = 10) => {
    const value = (text || '').trim();
    if (!value) return;
    page.drawText(value, {
      x,
      y: height - yFromTop,
      size,
      font,
      color,
    });
  };

  // Baselines sit just above each printed underline (A4, 595x842).
  draw((tenant.name || '').toUpperCase(), 278, 204, 11);
  draw((tenant.father_name || tenant.emergency_name || '').toUpperCase(), 212, 232, 11);

  const verifyLines = wrap(PVR_DEFAULTS.addressToVerify, 52);
  if (verifyLines[0]) draw(verifyLines[0], 252, 260, 10);
  if (verifyLines[1]) draw(verifyLines.slice(1).join(' '), 72, 278, 10);

  draw(PVR_DEFAULTS.policeStation, 158, 306, 10);

  const perm = wrap(tenant.home_address || tenant.address || '', 58);
  if (perm[0]) draw(perm[0], 198, 334, 10);
  if (perm[1]) draw(perm.slice(1).join(' '), 72, 352, 10);

  draw(tenant.phone || '', 158, 400, 11);

  const purpose = wrap(PVR_DEFAULTS.purpose, 78);
  if (purpose[0]) draw(purpose[0], 188, 441, 8);
  if (purpose[1]) draw(purpose.slice(1).join(' '), 188, 455, 8);

  // List rows come without the photo, so fetch it when it isn't there.
  const photo = await embedPhoto(doc, await resolveTenantPhoto(tenant).catch(() => null));
  if (photo) {
    page.drawImage(photo, {
      x: 458,
      y: height - 168,
      width: 78,
      height: 92,
    });
  }

  return doc.save();
}

export function downloadPdfBytes(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function openPdfBytes(bytes: Uint8Array, filename = 'PVR_Form.pdf') {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  if (!win) {
    // Mobile Safari / PWA standalone often blocks window.open after an async await;
    // trigger a clean anchor navigation/download fallback instead of failing silently.
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
