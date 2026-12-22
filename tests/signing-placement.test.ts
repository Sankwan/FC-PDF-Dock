import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adjustSigningField } from '../client/src/lib/signingPlacement.ts';

const field = { id: 'signature-1', recipient: 1, page: 0, x: 100, y: 200, w: 180, h: 70 };

test('dragging uses displayed page coordinates and keeps the signature fully on the page', () => {
  for (const page of [{ width: 600, height: 800 }, { width: 800, height: 600 }]) {
    assert.deepEqual(adjustSigningField(field, page, 50, -100), { ...field, x: 150, y: 100 });
    const topLeft = adjustSigningField(field, page, -10000, -10000);
    assert.equal(topLeft.x, 0); assert.equal(topLeft.y, 0);
    const bottomRight = adjustSigningField(field, page, 10000, 10000);
    assert.equal(bottomRight.x + field.w, page.width);
    assert.equal(bottomRight.y + field.h, page.height);
    assert.equal(bottomRight.id, field.id); assert.equal(bottomRight.recipient, field.recipient);
    assert.equal(bottomRight.page, field.page);
  }
  assert.equal(field.x, 100); // Gesture snapshots are not mutated mid-drag.
});

test('corner resizing respects page edges, minimum touchable signature size and server limits', () => {
  const page = { width: 600, height: 800 };
  assert.deepEqual(adjustSigningField(field, page, 20, 30, true), { ...field, w: 200, h: 100 });
  const tiny = adjustSigningField(field, page, -10000, -10000, true);
  assert.equal(tiny.w, 60); assert.equal(tiny.h, 35);
  const huge = adjustSigningField(field, page, 10000, 10000, true);
  assert.equal(huge.w, 500); assert.equal(huge.h, 250);
  const edge = adjustSigningField({ ...field, x: 420, y: 730 }, page, 10000, 10000, true);
  assert.equal(edge.w, 180); assert.equal(edge.h, 70);
  assert.equal(edge.x, 420); assert.equal(edge.y, 730);
});
