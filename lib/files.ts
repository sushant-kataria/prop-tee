
export function isPdfDataUrl(value: string): boolean {
  return value.startsWith('data:application/pdf') || value.includes('application/pdf');
}

/**
 * Converts a base64 or UTF-8 data URL into a Blob so large images and PDFs
 * can be previewed or downloaded via Blob URLs on mobile Safari/Android.
 */
export function dataUrlToBlob(dataUrl: string): Blob | null {
  if (!dataUrl.startsWith('data:')) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return null;

  const header = dataUrl.slice(5, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const parts = header.split(';');
  const mimeType = parts[0] || 'application/octet-stream';
  const isBase64 = parts.includes('base64');

  try {
    if (isBase64) {
      const cleaned = body.replace(/\s+/g, '');
      const binary = atob(cleaned);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new Blob([bytes], { type: mimeType });
    }
    return new Blob([decodeURIComponent(body)], { type: mimeType });
  } catch {
    return null;
  }
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export function isHeicFile(file: File): boolean {
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return (
    type === 'image/heic' ||
    type === 'image/heif' ||
    name.endsWith('.heic') ||
    name.endsWith('.heif')
  );
}

export interface CompressedFileResult {
  dataUrl: string;
  originalBytes: number;
  compressedBytes: number;
  mimeType: string;
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const b64Length = dataUrl.length - (commaIdx + 1);
  return Math.floor((b64Length * 3) / 4);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function decodeImageSource(blob: Blob): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => {
          ctx.drawImage(bitmap, 0, 0, w, h);
          bitmap.close();
        },
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unsupported or corrupted image format. Please try a JPG, PNG, WebP, or HEIC image.'));
    };
    img.src = objectUrl;
  });
}

export async function compressFileWithStats(
  file: File,
  options: { maxEdge?: number; targetBytes?: number } = {}
): Promise<CompressedFileResult> {
  const originalBytes = file.size;

  if (isPdfFile(file)) {
    if (originalBytes > 2.5 * 1024 * 1024) {
      throw new Error('PDF file is larger than 2.5 MB. Please upload an image or smaller PDF.');
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read PDF file.'));
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(file);
    });
    return {
      dataUrl,
      originalBytes,
      compressedBytes: originalBytes,
      mimeType: 'application/pdf',
    };
  }

  let sourceBlob: Blob = file;

  if (isHeicFile(file)) {
    try {
      const { default: heic2any } = await import('heic2any');
      const converted = await heic2any({
        blob: file,
        toType: 'image/jpeg',
        quality: 0.85,
      });
      sourceBlob = Array.isArray(converted) ? converted[0] : converted;
    } catch {
      // Safari supports native HEIC decode in <img>/createImageBitmap; let decodeImageSource attempt it
    }
  }

  const decoded = await decodeImageSource(sourceBlob);
  let maxEdge = options.maxEdge ?? 900;
  const targetBytes = options.targetBytes ?? 180 * 1024;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image compression.');
  }

  let bestDataUrl = '';
  let bestBytes = Infinity;

  // Progressively scale down dimensions and JPEG quality until within targetBytes
  for (let pass = 0; pass < 3; pass++) {
    const scale = Math.min(1, maxEdge / Math.max(decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));
    canvas.width = width;
    canvas.height = height;

    // White background prevents transparent PNG/WebP from rendering black in JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    decoded.draw(ctx, width, height);

    const qualities = [0.82, 0.7, 0.58, 0.45];
    for (const quality of qualities) {
      const candidate = canvas.toDataURL('image/jpeg', quality);
      const size = estimateDataUrlBytes(candidate);
      if (size < bestBytes) {
        bestDataUrl = candidate;
        bestBytes = size;
      }
      if (size <= targetBytes) {
        return {
          dataUrl: candidate,
          originalBytes,
          compressedBytes: size,
          mimeType: 'image/jpeg',
        };
      }
    }
    maxEdge = Math.round(maxEdge * 0.72);
  }

  return {
    dataUrl: bestDataUrl,
    originalBytes,
    compressedBytes: bestBytes,
    mimeType: 'image/jpeg',
  };
}

export async function fileToDataUrl(file: File, maxEdge = 900): Promise<string> {
  const res = await compressFileWithStats(file, {
    maxEdge,
    targetBytes: maxEdge <= 700 ? 150 * 1024 : 220 * 1024,
  });
  return res.dataUrl;
}
