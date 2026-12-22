import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PDFDocument, degrees, rgb } from 'pdf-lib';
import { pagePlacer } from '../services/auth/src/signing-pdf.js';

const document = await PDFDocument.create();
for (const rotation of [0, 90]) {
  const page = document.addPage([595, 842]);
  page.setRotation(degrees(rotation));
  const place = pagePlacer(page);
  const line = (value, top, size = 12) => page.drawText(value, { ...place.at(45, top), rotate: place.rotate, size, color: rgb(0.08, 0.15, 0.1) });
  line('PDFDock physical-phone test', 55, 20);
  line('TEST ONLY - no agreement, authorization or legal effect.', 90);
  line(rotation ? 'Page 2: rotated landscape page. Check signature placement.' : 'Page 1: portrait page. Review before applying a disposable mark.', 120);
  line('Use an invented test mark. Do not use an official signature.', 150);
  line('Signer 1: ______________________________', 300);
  line('Signer 2: ______________________________', 400);
}
document.setTitle('PDFDock rollout test - no legal effect');
const directory = await mkdtemp(path.join(tmpdir(), 'pdfdock-phone-test-'));
const output = path.join(directory, 'signing-test.pdf');
await writeFile(output, await document.save(), { flag: 'wx' });
console.log(output);
