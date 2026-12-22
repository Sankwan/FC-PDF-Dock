import { useEffect, useState } from 'react';
import { CheckCircle2, PenLine } from 'lucide-react';
import { DrawPad, type Signature } from '@/components/editor/SignatureSheet';
import { signingButton, signingFetch } from '@/lib/signing';

export default function PhoneSignature() {
  const [link] = useState(() => { const value = new URLSearchParams(window.location.hash.slice(1)); history.replaceState(null, '', window.location.pathname); return { id: value.get('id') ?? '', token: value.get('token') ?? '' }; });
  const [sig, setSig] = useState<Signature | null>(null), [ready, setReady] = useState(false), [sent, setSent] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    if (!link.id || !link.token) { setError('Open the full phone link or scan a new QR code on your computer.'); return; }
    signingFetch(`/phone/${link.id}`, { token: link.token }).then(() => { if (alive) setReady(true); }).catch(e => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [link]);
  return <main className="mx-auto min-h-dvh max-w-2xl px-5 py-8 sm:py-14">
    <div className="mb-7 flex items-center gap-2 text-brand"><PenLine size={23} /><span className="font-bold">PDFDock · Phone signature</span></div>
    {sent ? <div className="space-y-4"><CheckCircle2 size={38} className="text-brand" /><h1 className="text-2xl font-bold">Signature sent</h1><p>Return to your computer to preview and place it. You can close this page.</p></div> : <div className="space-y-5">
      <div><h1 className="text-2xl font-bold">Sign with your finger</h1><p className="mt-2 text-sm text-muted-foreground">Use your finger or a compatible stylus. You can turn your phone sideways for more room.</p></div>
      {ready && <><DrawPad ink="#10213f" onChange={setSig} /><button type="button" disabled={!sig || busy} className={`${signingButton} w-full`} onClick={async () => { setBusy(true); setError(''); try { await signingFetch(`/phone/${link.id}`, { method: 'POST', token: link.token, body: { signature: sig?.dataUrl } }); setSent(true); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>{busy ? 'Sending…' : 'Send to computer'}</button></>}
      {!ready && !error && <p role="status">Checking your phone link…</p>}
      {error && <p role="alert" className="rounded-xl border border-destructive/40 p-4 text-sm text-destructive">{error}</p>}
      <p className="text-xs leading-relaxed text-muted-foreground">This page sends only the signature to your paired computer through PDFDock. The link lasts five minutes. The temporary signature is deleted after collection or expiry; this page does not save it.</p>
    </div>}
  </main>;
}
