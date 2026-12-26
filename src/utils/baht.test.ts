import { describe, expect, it } from 'vitest';
import { BAHT_ERROR, readBaht } from './baht';

describe('readBaht', () => {
  it.each([
    ['50000', 50000],
    ['50,000', 50000],
    ['฿50,000', 50000],
    ['฿ 50,000', 50000],
    ['50 000', 50000],
    ['50,000 THB', 50000],
    ['50000 baht', 50000],
    ['50,000 บาท', 50000],
    ['1,250,000.50', 1250000.5],
    ['2.5k', 2500],
    ['50k', 50000],
    ['0', 0],
  ])('reads %s', (typed, value) => {
    expect(readBaht(typed)).toEqual({ ok: true, value });
  });

  it('keeps blank as not known', () => {
    expect(readBaht('')).toEqual({ ok: true, value: null });
    expect(readBaht('   ')).toEqual({ ok: true, value: null });
    expect(readBaht(null)).toEqual({ ok: true, value: null });
  });

  it.each(['abc', '50,00', '5,0000', '-50', '50-60', '1.2.3', 'k', '฿'])('refuses %s instead of guessing', (typed) => {
    expect(readBaht(typed)).toEqual({ ok: false, error: BAHT_ERROR });
  });
});
