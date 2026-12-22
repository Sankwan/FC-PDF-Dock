import { PDFDocument, PDFDict, PDFName, degrees } from 'pdf-lib';

const bad = message => Object.assign(new Error(message), { status: 400 });
export const MAX_PDF_BYTES = 15 * 1024 * 1024;
export function decodePdf(value) {
  if (typeof value !== 'string' || value.length > Math.ceil(MAX_PDF_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw bad('Choose a PDF up to 15 MB.');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length > MAX_PDF_BYTES || !bytes.subarray(0, 1024).includes(Buffer.from('%PDF-'))) throw bad('Choose a valid PDF up to 15 MB.');
  return bytes;
}
export async function inspectPdf(bytes) {
  let doc;
  try { doc = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true }); }
  catch { throw bad('This PDF could not be opened. Unlock or repair it before requesting signatures.'); }
  if (!doc.getPageCount() || doc.getPageCount() > 200) throw bad('Use a PDF with 1 to 200 pages.');
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (object instanceof PDFDict && object.has(PDFName.of('ByteRange'))) throw bad('This PDF contains a digital certificate signature. Use the original unsigned PDF to avoid invalidating it.');
  }
  return doc.getPages().map(page => {
    const { width, height } = page.getCropBox();
    const rotation = ((page.getRotation().angle % 360) + 360) % 360;
    if (![0, 90, 180, 270].includes(rotation) || width < 50 || height < 50 || width > 14400 || height > 14400) throw bad('This PDF has an unsupported page size or rotation.');
    return rotation === 90 || rotation === 270 ? { width: height, height: width } : { width, height };
  });
}
export function validateFields(value, pages, count, { requireEachRecipient = true } = {}) {
  if (!Array.isArray(value) || value.length > 100) throw bad('Use up to 100 signature fields.');
  const fields = value.map((f, i) => {
    if (!f || !Number.isInteger(f.recipient) || f.recipient < 0 || f.recipient >= count || !Number.isInteger(f.page) || !pages[f.page]) throw bad('A signature field has an invalid recipient or page.');
    const { width, height } = pages[f.page];
    if (![f.x, f.y, f.w, f.h].every(Number.isFinite) || f.x < 0 || f.y < 0 || f.w < 60 || f.h < 35 || f.w > 500 || f.h > 250 || f.x + f.w > width + 0.01 || f.y + f.h > height + 0.01) throw bad('Keep signature fields inside the page and large enough to sign.');
    return { id: `field-${i + 1}`, recipient: f.recipient, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h };
  });
  if (requireEachRecipient) for (let i = 0; i < count; i++) if (!fields.some(f => f.recipient === i)) throw bad('Every recipient needs at least one signature field.');
  // Leave space for at least one placement from each unassigned recipient.
  if (fields.length + count - new Set(fields.map(f => f.recipient)).size > 100) throw bad('Leave room for each recipient to place a signature (100 fields maximum).');
  for (let i = 0; i < fields.length; i++) for (let j = i + 1; j < fields.length; j++) {
    const a = fields[i], b = fields[j];
    if (a.page === b.page && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) throw bad('Signature fields must not overlap.');
  }
  return fields;
}
export function validateSignature(value) {
  if (typeof value !== 'string' || value.length > 700000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) throw bad('Use a PNG signature smaller than 500 KB.');
  const bytes = Buffer.from(value.split(',')[1], 'base64');
  if (bytes.length < 24 || bytes.length > 500000 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || bytes.toString('ascii', 12, 16) !== 'IHDR') throw bad('This signature is not a valid PNG.');
  const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
  if (w < 2 || h < 2 || w > 4096 || h > 4096 || w * h > 4000000) throw bad('Use a smaller signature image.');
  return bytes;
}
// Same top-left, crop-aware displayed coordinates as the local editor.
export function pagePlacer(page) {
  const { x: cx, y: cy, width: W, height: H } = page.getCropBox();
  const r = ((page.getRotation().angle % 360) + 360) % 360;
  const shownH = r === 90 || r === 270 ? W : H;
  const at = (vx, top) => {
    const vy = shownH - top;
    const [x, y] = r === 90 ? [W - vy, vx] : r === 180 ? [W - vx, H - vy] : r === 270 ? [vy, H - vx] : [vx, vy];
    return { x: cx + x, y: cy + y };
  };
  return { at, rotate: degrees(r) };
}
export async function applySignature(pdf, signature, fields, envelopeId) {
  const bytes = validateSignature(signature);
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  let image;
  try { image = await doc.embedPng(bytes); } catch { throw bad('The signature image could not be read. Draw it again.'); }
  for (const f of fields) {
    const page = doc.getPage(f.page), place = pagePlacer(page);
    const scale = Math.min(f.w / image.width, f.h / image.height);
    const w = image.width * scale, h = image.height * scale;
    page.drawImage(image, { ...place.at(f.x + (f.w - w) / 2, f.y + (f.h + h) / 2), width: w, height: h, rotate: place.rotate });
  }
  // The old local change record refers to an earlier version, so remove it.
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  if (info instanceof PDFDict) for (const key of ['PDFDockSignedAt', 'PDFDockFingerprint', 'PDFDockRecord']) info.delete(PDFName.of(key));
  doc.setSubject(`PDFDock signing request ${envelopeId}`);
  return Buffer.from(await doc.save());
}
