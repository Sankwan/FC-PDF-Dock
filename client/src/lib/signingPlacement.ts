import type { SigningField } from './signing';

/** Adjust a box in displayed PDF coordinates, including rotated pages. */
export function adjustSigningField(field: SigningField, page: { width: number; height: number }, dx: number, dy: number, resize = false): SigningField {
  const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
  if (resize) return { ...field,
    w: clamp(field.w + dx, Math.min(60, page.width - field.x), Math.min(500, page.width - field.x)),
    h: clamp(field.h + dy, Math.min(35, page.height - field.y), Math.min(250, page.height - field.y)),
  };
  return { ...field, x: clamp(field.x + dx, 0, page.width - field.w), y: clamp(field.y + dy, 0, page.height - field.h) };
}
