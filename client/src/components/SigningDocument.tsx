import { useEffect, useRef, type PointerEvent, type KeyboardEvent } from "react";
import { useLivePreview } from '@/lib/livePreview';
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import type { SigningField } from '@/lib/signing';
import { adjustSigningField } from '@/lib/signingPlacement';

const unchanged = () => undefined;
export default function SigningDocument({ file, page, onPage, fields, onPlace, onSelect, onChangeField, selected, signature, pages, onViewed }: {
  file: File | null; page: number; onPage: (page: number) => void; fields: SigningField[];
  onPlace?: (x: number, y: number, width: number, height: number) => void;
  onSelect?: (index: number) => void; selected?: number; signature?: string;
  onChangeField?: (index: number, field: SigningField) => void;
  onViewed?: (page: number) => void;
  pages?: { width: number; height: number }[];
}) {
  const { preview, pageCount, busy, error, previewPage } = useLivePreview(file, page, unchanged, [], 1000);
  useEffect(() => { if (preview && !busy && !error && previewPage === page) onViewed?.(page); }, [preview, busy, error, page, previewPage]);
  const size = pages?.[page - 1] ?? preview;
  const paperRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ pointer: number; index: number; x: number; y: number; field: SigningField; width: number; height: number; pageWidth: number; pageHeight: number; resize: boolean } | null>(null);
  useEffect(() => { gesture.current = null; }, [file, page]);
  const start = (e: PointerEvent<HTMLButtonElement>, index: number, resize = false) => {
    if (!onChangeField || !size || e.button !== 0 || !e.isPrimary) return;
    const rect = paperRef.current?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return;
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { pointer: e.pointerId, index, x: e.clientX, y: e.clientY, field: { ...fields[index] }, width: rect.width, height: rect.height, pageWidth: size.width, pageHeight: size.height, resize };
    onSelect?.(index);
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current;
    if (!g || g.pointer !== e.pointerId || !onChangeField) return;
    e.preventDefault();
    onChangeField(g.index, adjustSigningField(g.field, { width: g.pageWidth, height: g.pageHeight }, (e.clientX - g.x) / g.width * g.pageWidth, (e.clientY - g.y) / g.height * g.pageHeight, g.resize));
  };
  const end = (e: PointerEvent<HTMLButtonElement>) => {
    if (gesture.current?.pointer !== e.pointerId) return;
    gesture.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const nudge = (e: KeyboardEvent<HTMLButtonElement>, index: number, resize = false) => {
    if (!size || !onChangeField || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const step = e.shiftKey ? 10 : 1;
    onSelect?.(index);
    onChangeField(index, adjustSigningField(fields[index], size, e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0, resize));
  };
  return <figure className="min-w-0 rounded-xl border border-border bg-muted p-3 sm:p-5">
    <div className="mb-3 flex items-center justify-between gap-2">
      <span className="text-sm font-semibold">Document preview</span>
      <div className="flex items-center gap-2">
        <button type="button" className="grid h-11 w-11 place-items-center rounded-lg border border-border bg-card disabled:opacity-40" disabled={page <= 1 || busy} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft size={18} /></button>
        <span className="text-xs tabular-nums">{page} / {pageCount || '…'}</span>
        <button type="button" className="grid h-11 w-11 place-items-center rounded-lg border border-border bg-card disabled:opacity-40" disabled={!pageCount || page >= pageCount || busy} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight size={18} /></button>
      </div>
    </div>
    <div ref={paperRef} className="relative mx-auto w-full max-w-[720px] overflow-hidden bg-white" style={{ aspectRatio: preview ? `${preview.width}/${preview.height}` : '1/1.414' }}>
      {preview && <img src={preview.url} alt={`Document page ${page}`} className="block h-full w-full" draggable={false} />}
      {preview && size && !busy && previewPage === page && <>
        {onPlace && <button type="button" aria-label="Place signature field on this page. Press Enter to place at the centre, or click a location." className="absolute inset-0 h-full w-full cursor-crosshair focus-visible:outline focus-visible:outline-4 focus-visible:outline-brand" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); onPlace(e.detail === 0 ? size.width / 2 : (e.clientX - r.left) / r.width * size.width, e.detail === 0 ? size.height / 2 : (e.clientY - r.top) / r.height * size.height, size.width, size.height); }} />}
        {fields.map((f, i) => f.page !== page - 1 ? null : <div key={f.id ?? i} className={`absolute border-2 ${selected === i ? 'z-10 border-brand bg-brand-tint/80' : 'border-brand/60 bg-brand-tint/60'}`} style={{ left: `${f.x / size.width * 100}%`, top: `${f.y / size.height * 100}%`, width: `${f.w / size.width * 100}%`, height: `${f.h / size.height * 100}%` }}>
          {signature ? <img src={signature} draggable={false} alt="Your signature preview" className="pointer-events-none h-full w-full select-none object-contain" /> : <span className="pointer-events-none flex h-full select-none items-center justify-center px-1 text-center text-[clamp(8px,1.8vw,13px)] font-semibold text-brand-dark">Signer {f.recipient + 1}</span>}
          {onSelect && <button type="button" className={`absolute inset-0 h-full w-full touch-none select-none focus-visible:outline focus-visible:outline-4 focus-visible:outline-brand ${onChangeField ? 'cursor-grab active:cursor-grabbing' : ''}`} aria-label={`${onChangeField ? 'Move' : 'Select'} signature field ${i + 1} for signer ${f.recipient + 1}${onChangeField ? '. Drag or use arrow keys.' : ''}`} onClick={() => onSelect(i)} onPointerDown={e => start(e, i)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={() => { gesture.current = null; }} onKeyDown={e => nudge(e, i)} />}
          {selected === i && onChangeField && <button type="button" aria-label={`Resize signature field ${i + 1}. Drag the corner or use arrow keys.`} className="absolute -bottom-[22px] -right-[22px] grid h-11 w-11 touch-none cursor-nwse-resize select-none place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand" onPointerDown={e => start(e, i, true)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={() => { gesture.current = null; }} onKeyDown={e => nudge(e, i, true)}><span className="h-3 w-3 rounded-full border-2 border-white bg-brand shadow-sm" /></button>}
        </div>)}
      </>}
      {busy && <div role="status" className="absolute inset-0 grid place-items-center bg-white/85"><span className="flex items-center gap-2 text-sm text-neutral-700"><Loader2 size={18} className="animate-spin" />Loading page…</span></div>}
      {error && <p role="alert" className="absolute inset-0 grid place-items-center bg-white p-5 text-center text-sm text-destructive">Could not preview this PDF. {error}</p>}
    </div>
    <figcaption className="mt-3 text-xs text-muted-foreground">{onChangeField ? `${onPlace ? 'Tap or click the page to add a signature. ' : ''}Drag the box to move it; drag its corner to resize. Arrow keys also work on a selected box or corner.` : 'Review all pages before signing. Signature boxes show where your signature will be applied.'}</figcaption>
  </figure>;
}
