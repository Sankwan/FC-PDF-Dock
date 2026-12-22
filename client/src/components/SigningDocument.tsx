import { useEffect } from "react";
import { useLivePreview } from '@/lib/livePreview';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import type { SigningField } from '@/lib/signing';

const unchanged = () => undefined;
export default function SigningDocument({ file, page, onPage, fields, onPlace, onSelect, selected, signature, pages, onViewed }: {
  file: File | null; page: number; onPage: (page: number) => void; fields: SigningField[];
  onPlace?: (x: number, y: number, width: number, height: number) => void;
  onSelect?: (index: number) => void; selected?: number; signature?: string;
  onViewed?: (page: number) => void;
  pages?: { width: number; height: number }[];
}) {
  const { preview, pageCount, busy, error, previewPage } = useLivePreview(file, page, unchanged, [], 1000);
  useEffect(() => { if (preview && !busy && !error && previewPage === page) onViewed?.(page); }, [preview, busy, error, page, previewPage]);
  const size = pages?.[page - 1] ?? preview;
  return <figure className="min-w-0 rounded-xl border border-border bg-muted p-3 sm:p-5">
    <div className="mb-3 flex items-center justify-between gap-2">
      <span className="text-sm font-semibold">Document preview</span>
      <div className="flex items-center gap-2">
        <button type="button" className="grid h-11 w-11 place-items-center rounded-lg border border-border bg-card disabled:opacity-40" disabled={page <= 1 || busy} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button>
        <span className="text-xs tabular-nums">{page} / {pageCount || '…'}</span>
        <button type="button" className="grid h-11 w-11 place-items-center rounded-lg border border-border bg-card disabled:opacity-40" disabled={!pageCount || page >= pageCount || busy} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={18} /></button>
      </div>
    </div>
    <div className="relative mx-auto w-full max-w-[720px] overflow-hidden bg-white" style={{ aspectRatio: preview ? `${preview.width}/${preview.height}` : '1/1.414' }}>
      {preview && <img src={preview.url} alt={`Document page ${page}`} className="block h-full w-full" draggable={false} />}
      {preview && size && !busy && previewPage === page && <>
        {onPlace && <button type="button" aria-label="Place signature field on this page. Press Enter to place at the centre, or click a location." className="absolute inset-0 h-full w-full cursor-crosshair focus-visible:outline focus-visible:outline-4 focus-visible:outline-brand" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onPlace(e.detail === 0 ? size.width / 2 : (e.clientX - r.left) / r.width * size.width, e.detail === 0 ? size.height / 2 : (e.clientY - r.top) / r.height * size.height, size.width, size.height); }} />}
        {fields.map((f, i) => f.page !== page - 1 ? null : <div key={f.id ?? i} className={`absolute overflow-hidden border-2 ${selected === i ? 'border-brand bg-brand-tint/80' : 'border-brand/60 bg-brand-tint/60'}`} style={{ left: `${f.x / size.width * 100}%`, top: `${f.y / size.height * 100}%`, width: `${f.w / size.width * 100}%`, height: `${f.h / size.height * 100}%` }}>
          {signature ? <img src={signature} alt="Your signature preview" className="h-[78%] w-full object-contain" /> : <span className="flex h-full items-center justify-center px-1 text-center text-[clamp(8px,1.8vw,13px)] font-semibold text-brand-dark">Signer {f.recipient + 1}</span>}
          {signature && <span className="block text-center text-[8px] text-neutral-600">Signing date added on completion</span>}
          {onSelect && <button type="button" className="absolute inset-0 h-full w-full focus-visible:outline focus-visible:outline-4 focus-visible:outline-brand" aria-label={`Select signature field ${i + 1} for signer ${f.recipient + 1}`} onClick={() => onSelect(i)} />}
        </div>)}
      </>}
      {busy && <div role="status" className="absolute inset-0 grid place-items-center bg-white/85"><span className="flex items-center gap-2 text-sm text-neutral-700"><Loader2 size={18} className="animate-spin" />Loading page…</span></div>}
      {error && <p role="alert" className="absolute inset-0 grid place-items-center bg-white p-5 text-center text-sm text-destructive">Could not preview this PDF. {error}</p>}
    </div>
    <figcaption className="mt-3 text-xs text-muted-foreground">{onPlace ? 'Click the page to add a signature field for the selected signer. Use field controls for precise placement.' : 'Review all pages before signing. Signature boxes show where your signature will be applied.'}</figcaption>
  </figure>;
}
