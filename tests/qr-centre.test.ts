import { test } from "node:test";
import assert from "node:assert/strict";
import QRCode from "qrcode";
import { PNG } from "pngjs";
import JSZip from "jszip";
import { readQr } from "../client/src/lib/addons/qr";
import { safeCell } from "../client/src/lib/centreExports";
import { toCsv, writeXlsx } from "../client/src/lib/xlsx";
test("downloadable QR PNG round-trip preserves static and permanent registration payloads", async () => {
  for (const payload of [
    "Forestry Commission – ɛ ɔ 🌳",
    "https://pdfdock.test/register/abcdefghijklmnopqrstuvwxyz123456",
    "https://pdfdock.test/q/abcdefghijklmnopqrstuvwxyz123456",
  ]) {
    const bytes = await QRCode.toBuffer(payload, {
      type: "png",
      width: 640,
      margin: 4,
      errorCorrectionLevel: "M",
    });
    const png = PNG.sync.read(bytes);
    assert.equal(
      readQr(new Uint8ClampedArray(png.data), png.width, png.height),
      payload,
    );
  }
});
test("attendance CSV and Excel treat formula-like participant values as inert text", async () => {
  const values = [
    '=HYPERLINK("https://evil.test")',
    " +CMD",
    "\t=1+1",
    "@SUM(A1)",
    "-cmd",
    "Normal participant",
    "001234",
  ];
  const rows = [["Full name"], ...values.map((v) => [safeCell(v)])];
  const csv = toCsv(rows);
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.ok(csv.includes("' +CMD"));
  const zip = await JSZip.loadAsync(
    await (
      await writeXlsx([{ name: "Registrations", rows, boldFirstRow: true }])
    ).arrayBuffer(),
  );
  const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  assert.ok(!xml.includes("<f>"));
  assert.ok(xml.includes("001234"));
  assert.ok(xml.includes("HYPERLINK"));
});
