// Reads a baht amount the way people type it. "50,000" must never become 50, and an amount
// that can't be read must say so, never save as blank.

export type BahtReading =
  | { ok: true; value: number | null }
  | { ok: false; error: string };

export const BAHT_ERROR = 'Type the amount in numbers, like 50,000.';

const PLAIN = /^\d+(\.\d+)?$/;
const GROUPED = /^\d{1,3}(,\d{3})+(\.\d+)?$/;

/** Blank reads as null (not known). Accepts ฿50,000 · 50 000 · 50000 THB · 50k. */
export function readBaht(input: string | number | null | undefined): BahtReading {
  if (input === null || input === undefined) return { ok: true, value: null };
  if (typeof input === 'number') {
    return Number.isFinite(input) && input >= 0 ? { ok: true, value: input } : { ok: false, error: BAHT_ERROR };
  }
  let text = input.trim().toLowerCase();
  if (text === '') return { ok: true, value: null };
  text = text.replace(/^(฿|thb)/, '').replace(/(฿|thb|baht|บาท)\.?$/, '').replace(/\s+/g, '');
  const thousands = text.endsWith('k');
  if (thousands) text = text.slice(0, -1);
  if (!PLAIN.test(text) && !GROUPED.test(text)) return { ok: false, error: BAHT_ERROR };
  const value = Number(text.replace(/,/g, '')) * (thousands ? 1000 : 1);
  return { ok: true, value: Math.round(value * 100) / 100 };
}
