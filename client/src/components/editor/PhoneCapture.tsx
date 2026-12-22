import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Loader2, RefreshCw } from 'lucide-react';
import { signingFetch, signingSecondary } from '@/lib/signing';
import type { Signature } from './SignatureSheet';

interface Pairing { id: string; url: string; ownerToken: string; expires_at: number }
export default function PhoneCapture({ onReceive, accessToken }: { onReceive: (sig: Signature) => void; accessToken?: string }) {
  const [pairing, setPairing] = useState<Pairing | null>(null), [qr, setQr] = useState('');
  const [error, setError] = useState(''), [attempt, setAttempt] = useState(0), [clock, setClock] = useState(Date.now()), [copied, setCopied] = useState(false);
  useEffect(() => {
    let alive = true, current: Pairing | null = null, timer: number | undefined;
    const cancel = () => { if (current) void signingFetch(`/captures/${current.id}`, { method: 'DELETE', token: current.ownerToken, keepalive: true }).catch(() => undefined); };
    setPairing(null); setQr(''); setError(''); setCopied(false);
    const poll = async () => {
      if (!alive || !current) return;
      if (Date.now() >= current.expires_at) { setError('This QR code expired. Create a new code to continue.'); return; }
      try {
        const status = await signingFetch<{ ready: boolean }>(`/captures/${current.id}`, { token: current.ownerToken });
        if (!alive) return;
        if (status.ready) {
          const { signature } = await signingFetch<{ signature: string }>(`/captures/${current.id}/consume`, { method: 'POST', token: current.ownerToken, body: {} });
          if (!alive) return;
          const img = new Image();
          img.onload = () => { if (alive) onReceive({ dataUrl: signature, aspect: img.width / img.height }); };
          img.src = signature; return;
        }
        setError('');
      } catch (e) { if (!alive) return; setError(e instanceof Error ? e.message : 'Could not check the phone link.'); }
      if (alive) timer = window.setTimeout(poll, 2000);
    };
    signingFetch<Pairing>('/captures', { method: 'POST', body: {}, token: accessToken }).then(async p => {
      current = p; if (!alive) { cancel(); return; }
      setPairing(p); setClock(Date.now());
      setQr(await QRCode.toDataURL(p.url, { width: 240, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#102b19', light: '#ffffff' } }));
      if (alive) timer = window.setTimeout(poll, 1000);
    }).catch(e => { if (alive) setError(e.message); });
    return () => { alive = false; window.clearTimeout(timer); cancel(); };
    // onReceive is a state setter; a new parent render must not restart the pairing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, accessToken]);
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  const left = pairing ? Math.max(0, Math.ceil((pairing.expires_at - clock) / 1000)) : 0;
  return <div className="space-y-3 text-sm">
    <p>Scan with your phone’s camera, draw your signature, then tap <strong>Send to computer</strong>. Keep this window open.</p>
    {qr && left > 0 ? <img src={qr} alt="QR code for your temporary phone signature link" className="mx-auto h-52 w-52 rounded-lg" /> : !error && <div role="status" className="grid h-44 place-items-center"><Loader2 className="animate-spin" /><span className="sr-only">Creating phone link</span></div>}
    {pairing && left > 0 && <p role="status" className="text-center text-xs text-muted-foreground">Waiting for phone · expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2">
      {pairing && left > 0 && <button type="button" className={signingSecondary} onClick={async () => { try { await navigator.clipboard.writeText(pairing.url); setCopied(true); } catch { setError('Clipboard unavailable. Scan the QR code with your phone.'); } }}><Copy size={16} />{copied ? 'Link copied' : 'Copy phone link'}</button>}
      {(error || (pairing && !left)) && <button type="button" className={signingSecondary} onClick={() => setAttempt(n => n + 1)}><RefreshCw size={16} />New code</button>}
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">{accessToken ? "The phone sends only your signature. This signing request’s PDF is already stored on PDFDock." : "Only your signature passes through the PDFDock server. The PDF stays on this computer."} The temporary signature is removed when received or after five minutes. Keep the link private.</p>
  </div>;
}
