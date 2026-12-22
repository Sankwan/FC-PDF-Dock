import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, Mail, PenLine } from 'lucide-react';
import SignatureSheet, { type Signature } from '@/components/editor/SignatureSheet';
import SigningDocument from '@/components/SigningDocument';
import { downloadSigningBlob, signingButton, signingDate, SigningError, signingFetch, signingInput, signingSecondary, type RecipientRequest, type SigningField } from '@/lib/signing';

export default function ReceiveSignature() {
  const [invite] = useState(() => { const v = new URLSearchParams(window.location.hash.slice(1)).get('invite') ?? ''; history.replaceState(null, '', window.location.pathname); return v; });
  const [access, setAccess] = useState(''), [codeSent, setCodeSent] = useState(false), [code, setCode] = useState(''), [masked, setMasked] = useState('your email address');
  const [request, setRequest] = useState<RecipientRequest | null>(null), [file, setFile] = useState<File | null>(null), [page, setPage] = useState(1), [visited, setVisited] = useState<number[]>([]);
  const [signature, setSignature] = useState<Signature | null>(null), [signOpen, setSignOpen] = useState(false), [consent, setConsent] = useState(false), [declined, setDeclined] = useState(false), [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [retryAt, setRetryAt] = useState(0), [clock, setClock] = useState(Date.now());
  const [placements, setPlacements] = useState<SigningField[]>([]), [selected, setSelected] = useState(-1);
  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const load = useCallback(async (key: string) => {
    const detail = await signingFetch<RecipientRequest>('/recipient', { token: key });
    setRequest(detail);
    setPlacements([]); setSelected(-1);
    if (detail.recipient.status !== 'signed') {
      const blob = await signingFetch<Blob>('/recipient/pdf', { token: key, binary: true });
      setFile(new File([blob], detail.filename, { type: 'application/pdf' })); setVisited([]); setPage(1); setConsent(false);
    }
  }, []);
  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await fn(); } catch (e) { setError((e as Error).message); if (e instanceof SigningError && e.status === 401 && access) { setAccess(''); setRequest(null); setFile(null); setCodeSent(false); setCode(''); } } finally { setBusy(false); }
  };
  const allReviewed = !!request && visited.length >= request.pages.length;
  const completed = request?.status === 'completed', signed = request?.recipient.status === 'signed';
  const selfPlacement = request?.placementRequired === true;
  const fields = selfPlacement ? placements : request?.fields ?? [];
  const selectedField = placements[selected];
  const readyToSign = allReviewed && !!signature && fields.length > 0;
  return <main className="mx-auto min-h-dvh max-w-6xl px-4 py-7 sm:px-6 sm:py-12">
    <div className="mb-6 flex items-center gap-2 text-brand"><PenLine size={23} /><span className="font-bold">PDFDock · Signing request</span></div>
    {declined ? <div className="max-w-xl space-y-3"><h1 className="text-2xl font-bold">Request declined</h1><p>The sender will be notified. This request is closed for all signers.</p></div> : !access || !request ? <div className="max-w-lg space-y-5">
      <h1 className="text-2xl font-bold">Verify your email to continue</h1><p className="text-sm leading-relaxed text-muted-foreground">A private invitation gives access to a PDF for signing. We’ll send a code to the invited email address before showing the document. You do not need a PDFDock account.</p>
      {!invite ? <p role="alert" className="text-sm text-destructive">Open the complete invitation link from your email. If this page was refreshed, open that link again.</p> : <>
        <button type="button" disabled={busy || retryAt > clock} className={codeSent ? signingSecondary : signingButton} onClick={() => act(async () => { const result = await signingFetch<{ email: string }>('/recipient/code', { method: 'POST', token: invite, body: {} }); setMasked(result.email); setCodeSent(true); setRetryAt(Date.now() + 60000); })}><Mail size={17} />{busy ? 'Please wait…' : codeSent ? retryAt > clock ? `Resend in ${Math.ceil((retryAt - clock) / 1000)}s` : 'Resend code' : 'Send verification code'}</button>
        {codeSent && <form className="space-y-4" onSubmit={e => { e.preventDefault(); void act(async () => { const result = await signingFetch<{ token: string }>('/recipient/verify', { method: 'POST', token: invite, body: { code } }); setAccess(result.token); await load(result.token); }); }}><p role="status" className="text-sm">Code sent to {masked}. Check your inbox and spam folder. It expires in ten minutes.</p><label className="block text-sm font-semibold">Six-digit code<input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} className={signingInput} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></label><button disabled={busy || code.length !== 6} className={signingButton}>Verify and open PDF</button></form>}
      </>}
    </div> : signed ? <div className="max-w-2xl space-y-4"><CheckCircle2 size={38} className="text-brand" /><h1 className="text-2xl font-bold">{completed ? 'Everyone has signed' : 'Your signature is saved'}</h1><p className="break-words font-semibold">{request.title}</p><p className="text-sm text-muted-foreground">{completed ? 'Download the completed PDF for your records. All signers and the sender will receive a completion email.' : 'The next person will receive an invitation. You’ll receive a download link by email when everyone has signed.'}</p>{completed ? <button type="button" disabled={busy} className={signingButton} onClick={() => act(async () => downloadSigningBlob(await signingFetch<Blob>('/recipient/pdf', { token: access, binary: true }), request.filename.replace(/\.pdf$/i, '') + '_completed.pdf'))}><Download size={17} />Download completed PDF</button> : <button type="button" disabled={busy} className={signingSecondary} onClick={() => act(() => load(access))}>Check progress</button>}</div> : <>
      <div className="mb-6"><h1 className="break-words text-2xl font-bold">{request.title}</h1><p className="mt-2 break-words text-sm text-muted-foreground">From {request.sender} · For {request.recipient.name} ({request.recipient.email})</p>{request.message && <p className="mt-3 max-w-3xl whitespace-pre-wrap break-words text-sm">{request.message}</p>}<p className="mt-2 text-xs text-muted-foreground">Expires {signingDate(request.expires_at)}</p></div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <SigningDocument file={file} page={page} onPage={setPage} fields={fields} pages={request.pages} signature={signature?.dataUrl} selected={selected} onSelect={selfPlacement && !busy ? setSelected : undefined} onPlace={selfPlacement && !busy ? (x, y, width, height) => {
          const w = Math.min(180, width), h = Math.min(70, height);
          setPlacements(list => [...list, { id: crypto.randomUUID(), recipient: request.recipient.position, page: page - 1, x: Math.max(0, Math.min(x - w / 2, width - w)), y: Math.max(0, Math.min(y - h / 2, height - h)), w, h }]);
          setSelected(placements.length); setConsent(false);
        } : undefined} onViewed={n => setVisited(list => list.includes(n) ? list : [...list, n])} />
        <div className="space-y-5"><div><h2 className="font-bold">Review and sign</h2><p className="mt-2 text-sm text-muted-foreground">{selfPlacement ? `Review all ${request.pages.length} page(s), create your signature, then tap or click the document where you want to sign. You can add more than one signature position.` : `Review all ${request.pages.length} page(s), then create your signature. It will be applied to your ${request.fields.length} assigned field(s).`} Only your signature appears on the PDF.</p><p role="status" className="mt-2 text-sm font-semibold">{visited.length} of {request.pages.length} pages opened</p></div>
          <button type="button" disabled={busy} className={`${signingSecondary} w-full`} onClick={() => setSignOpen(true)}><PenLine size={17} />{signature ? 'Change signature' : 'Create signature'}</button>
          {signature && <img className="max-h-28 w-full rounded-lg border border-border bg-white p-3 object-contain" src={signature.dataUrl} alt="Signature to apply to the document" />}
          {selfPlacement && <div className="space-y-3"><p role="status" className="text-sm font-semibold">{placements.length ? `${placements.length} signature position(s) added` : 'Tap or click the page to choose where to sign.'}</p>
            {selectedField && <fieldset disabled={busy} className="space-y-3 rounded-xl border border-border p-4"><legend className="px-1 text-sm font-bold">Signature position · page {selectedField.page + 1}</legend><div className="grid grid-cols-2 gap-3">{(['x','y','w','h'] as const).map(key => <label key={key} className="text-xs">{{ x: 'Left (pt)', y: 'Top (pt)', w: 'Width (pt)', h: 'Height (pt)' }[key]}<input className={signingInput} type="number" min={key === 'w' ? 60 : key === 'h' ? 35 : 0} max={key === 'w' ? 500 : key === 'h' ? 250 : 14400} step={1} value={Math.round(selectedField[key])} onChange={e => { setPlacements(list => list.map((f, i) => i === selected ? { ...f, [key]: Number(e.target.value) } : f)); setConsent(false); }} /></label>)}</div><button type="button" className={`${signingSecondary} w-full`} onClick={() => { setPlacements(list => list.filter((_, i) => i !== selected)); setSelected(-1); setConsent(false); }}>Remove position</button></fieldset>}
          </div>}
          <label className="flex items-start gap-3 text-sm leading-relaxed"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-brand" checked={consent} onChange={e => setConsent(e.target.checked)} disabled={!readyToSign || busy} /><span>I have reviewed this document and agree to apply my electronic signature {selfPlacement ? 'at the positions I chose.' : 'to all my assigned fields.'}</span></label>
          <button type="button" disabled={busy || !consent || !readyToSign} className={`${signingButton} w-full`} onClick={() => act(async () => { const result = await signingFetch<RecipientRequest>('/recipient/sign', { method: 'POST', token: access, body: { signature: signature?.dataUrl, version: request.version, consent, ...(selfPlacement ? { fields: placements } : {}) } }); setRequest(result); setSignature(null); setFile(null); })}>{busy ? 'Saving signature…' : 'Finish signing'}</button>
          <button type="button" disabled={busy} className={`${signingSecondary} w-full`} onClick={() => act(async () => downloadSigningBlob(await signingFetch<Blob>('/recipient/pdf', { token: access, binary: true }), request.filename))}><Download size={16} />Download for review</button>
          <details className="border-t border-border pt-4"><summary className="cursor-pointer py-2 text-sm font-semibold">Decline this request</summary><p className="mt-2 text-xs text-muted-foreground">Declining closes the request for everyone and notifies the sender.</p><label className="mt-3 block text-sm">Reason (optional)<textarea className={signingInput} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label><button type="button" disabled={busy} className={`${signingSecondary} mt-3 text-destructive`} onClick={() => { if (window.confirm('Decline and stop this signing request for everyone?')) void act(async () => { await signingFetch('/recipient/decline', { method: 'POST', token: access, body: { reason } }); setDeclined(true); setSignature(null); setFile(null); }); }}>Confirm decline</button></details>
          <p className="text-xs leading-relaxed text-muted-foreground">The PDF and signing activity are stored on PDFDock. Email verification confirms mailbox access. This creates a visible electronic signature.</p>
        </div>
      </div>
    </>}
    {error && <div role="alert" className="mt-5 rounded-xl border border-destructive/40 p-4 text-sm text-destructive"><p>{error}</p>{access && <button type="button" disabled={busy} className="mt-2 min-h-11 underline" onClick={() => act(async () => { setSignature(null); await load(access); })}>Reload document</button>}</div>}
    <SignatureSheet open={signOpen} onOpenChange={setSignOpen} accessToken={access} onPlace={sig => { setSignature(sig); setConsent(false); }} actionLabel="Use this signature" />
  </main>;
}
