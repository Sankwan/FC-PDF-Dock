export interface SigningField { id?: string; recipient: number; page: number; x: number; y: number; w: number; h: number }
export interface SigningRecipient { id: string; name: string; email: string; position: number; status: string; signed_at: number | null; viewed_at: number | null }
export interface SigningSummary { id: string; title: string; filename: string; sender: string; message: string; status: string; version: number; created_at: number; expires_at: number; finished_at: number | null; reason: string; pages: { width: number; height: number }[] }
export interface SigningRequest extends SigningSummary { fields: SigningField[]; recipients: SigningRecipient[]; events: { type: string; actor: string; at: number; detail: string }[]; notifications: { id: string; email: string; kind: string; state: string; attempts: number; created_at: number; sent_at: number | null }[] }
export interface RecipientRequest extends SigningSummary { fields: SigningField[]; placementRequired: boolean; recipient: { name: string; email: string; status: string; position: number } }
export class SigningError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function signingFetch<T>(path: string, options: { method?: string; body?: unknown; token?: string; signal?: AbortSignal; binary?: boolean; keepalive?: boolean } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/signing' + path, { method: options.method ?? 'GET', credentials: 'same-origin', cache: 'no-store', signal: options.signal, keepalive: options.keepalive,
      headers: { ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new SigningError('Cannot reach the signing service. Check your connection and try again.', 0);
  }
  if (response.ok && options.binary) return await response.blob() as T;
  const data = await response.json().catch(() => { throw new SigningError('Online signing is unavailable on this address. You can still sign on this device.', 503); });
  if (!response.ok) throw new SigningError(data.message || 'The signing request failed. Try again.', response.status);
  return data as T;
}
export function fileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('Could not read this file. Select it again.')); reader.readAsDataURL(file); });
}
export function downloadSigningBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export const signingDate = (n: number) => new Date(n).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
export const signingStatus = (s: string) => ({ pending: 'Waiting for signatures', active: 'Next to sign', waiting: 'Waiting their turn', signed: 'Signed', completed: 'Completed', voided: 'Cancelled', declined: 'Declined', expired: 'Expired', sent: 'Mail service accepted', queued: 'Email queued', retrying: 'Email retry pending', cancelled: 'Email cancelled' }[s] ?? s);
export const signingButton = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50';
export const signingSecondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50';
export const signingInput = 'mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm';
