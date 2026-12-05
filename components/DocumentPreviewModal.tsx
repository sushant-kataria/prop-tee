import React, { useEffect, useMemo, useState } from 'react';
import { Download, ExternalLink, FileText, X, ZoomIn, ZoomOut } from 'lucide-react';
import { dataUrlToBlob, isPdfDataUrl } from '../lib/files';

interface DocumentPreviewModalProps {
  url: string | null;
  title?: string;
  filename?: string;
  onClose: () => void;
}

/**
 * In-app lightbox for tenant profile photos, ID proofs, and PDFs.
 * Avoids mobile popup-blocker / data-URI navigation failures from window.open.
 */
const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  url,
  title = 'Document Preview',
  filename,
  onClose,
}) => {
  const [zoomed, setZoomed] = useState(false);

  const isPdf = useMemo(() => (url ? isPdfDataUrl(url) : false), [url]);

  const blobUrl = useMemo(() => {
    if (!url || !url.startsWith('data:')) return null;
    const blob = dataUrlToBlob(url);
    return blob ? URL.createObjectURL(blob) : null;
  }, [url]);

  useEffect(() => {
    return () => {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [blobUrl]);

  useEffect(() => {
    setZoomed(false);
  }, [url]);

  useEffect(() => {
    if (!url) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [url, onClose]);

  if (!url) return null;

  const actionHref = blobUrl || url;
  const resolvedFilename =
    filename ||
    `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'document'}.${
      isPdf ? 'pdf' : 'jpg'
    }`;

  return (
    <div
      className="fixed inset-0 z-[120] flex flex-col bg-black/95 text-white backdrop-blur-sm animate-in fade-in duration-150 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-black/50 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="text-sm font-semibold truncate">{title}</p>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isPdf && (
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              className="size-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
              aria-label={zoomed ? 'Reset zoom' : 'Zoom in'}
              title={zoomed ? 'Reset zoom' : 'Zoom in'}
            >
              {zoomed ? <ZoomOut className="size-4" /> : <ZoomIn className="size-4" />}
            </button>
          )}

          <a
            href={actionHref}
            download={resolvedFilename}
            className="h-9 px-3 rounded-full bg-white/10 hover:bg-white/20 inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
            title="Download file"
          >
            <Download className="size-3.5" />
            <span className="hidden min-[380px]:inline">Save</span>
          </a>

          <a
            href={actionHref}
            target="_blank"
            rel="noopener noreferrer"
            className="size-9 rounded-full bg-white/10 hover:bg-white/20 inline-flex items-center justify-center transition-colors"
            aria-label="Open in browser tab"
            title="Open in new tab"
          >
            <ExternalLink className="size-4" />
          </a>

          <button
            type="button"
            onClick={onClose}
            className="size-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors ml-1"
            aria-label="Close preview"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      {/* Preview Body */}
      <div
        className="flex-1 min-h-0 overflow-auto flex items-center justify-center p-3 sm:p-6"
        onClick={onClose}
      >
        {isPdf ? (
          <div
            className="w-full max-w-3xl h-full max-h-[80dvh] flex flex-col items-center justify-center gap-4 bg-zinc-900/90 border border-white/10 rounded-2xl p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <iframe
              src={actionHref}
              title={title}
              className="w-full flex-1 min-h-[260px] rounded-xl bg-white"
            />
            <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
              <a
                href={actionHref}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 px-4 rounded-xl bg-white text-black text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="size-3.5" /> Open Full PDF
              </a>
              <a
                href={actionHref}
                download={resolvedFilename}
                className="h-10 px-4 rounded-xl bg-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="size-3.5" /> Download PDF
              </a>
            </div>
            <p className="text-[11px] text-white/60 text-center flex items-center gap-1">
              <FileText className="size-3" /> Use Open Full PDF if mobile browser shows only page 1 inline.
            </p>
          </div>
        ) : (
          <img
            src={actionHref}
            alt={title}
            onClick={(e) => {
              e.stopPropagation();
              setZoomed((z) => !z);
            }}
            className={`rounded-xl shadow-2xl transition-transform duration-200 select-none touch-pinch-zoom ${
              zoomed
                ? 'max-w-none w-[160vw] sm:w-auto sm:max-h-[140vh] cursor-zoom-out'
                : 'max-w-full max-h-[82dvh] object-contain cursor-zoom-in'
            }`}
          />
        )}
      </div>
    </div>
  );
};

export default DocumentPreviewModal;
