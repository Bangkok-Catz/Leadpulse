import { describe, expect, it } from 'vitest';
import type { Deal } from '@/types/crm';
import { buildReport, isConsignment, outAfterValueEdit, outOnConsignment, outTotal, soldSoFar, stillOut } from './consignment';

const deal = (over: Partial<Deal>): Deal => ({ id: 'd1', stage: 'closed_won', value: 5000, consignment_out: 5000, close_date: '2026-12-05', ...over }) as Deal;

describe('what is out on consignment', () => {
  it('counts only won deals with goods still at the shop, longest out first', () => {
    const deals = [
      deal({ id: 'new' }),
      deal({ id: 'old', close_date: '2026-10-15', value: 2500, consignment_out: 2500 }),
      deal({ id: 'done', consignment_out: 0 }),
      deal({ id: 'invoiced', consignment_out: null }),
      deal({ id: 'reopened', stage: 'negotiation' }),
      deal({ id: 'before the column existed', consignment_out: undefined }),
    ];
    expect(outOnConsignment(deals).map(d => d.id)).toEqual(['old', 'new']);
    expect(outTotal(deals)).toBe(7500);
  });

  it('knows a finished consignment from an invoiced win', () => {
    expect(isConsignment(deal({ consignment_out: 0 }))).toBe(true);
    expect(isConsignment(deal({ consignment_out: null }))).toBe(false);
    expect(soldSoFar(deal({ consignment_out: 1500 }))).toBe(3500);
    expect(soldSoFar(deal({ consignment_out: null }))).toBe(0);
    expect(stillOut(deal({ consignment_out: '1500' as unknown as number }))).toBe(1500);
  });
});

describe('what a shop reports', () => {
  it('moves what sold out of the shop and leaves the win as it was', () => {
    expect(buildReport(deal({}), '2,000', 'stays')).toEqual({ ok: true, report: { sold: 2000, returned: 0, updates: { consignment_out: 3000 } } });
    expect(buildReport(deal({}), '5000', 'back')).toEqual({ ok: true, report: { sold: 5000, returned: 0, updates: { consignment_out: 0 } } });
  });

  it('takes goods that came back off the win, since they were never sold', () => {
    expect(buildReport(deal({}), '2000', 'back')).toEqual({ ok: true, report: { sold: 2000, returned: 3000, updates: { consignment_out: 0, value: 2000 } } });
    expect(buildReport(deal({ consignment_out: 3000 }), '', 'back')).toEqual({ ok: true, report: { sold: 0, returned: 3000, updates: { consignment_out: 0, value: 2000 } } });
  });

  it('stops on nothing, too much, or words', () => {
    expect(buildReport(deal({}), '', 'stays')).toEqual({ ok: false, error: 'Type how much sold.' });
    expect(buildReport(deal({ consignment_out: 3000 }), '5000', 'stays')).toEqual({ ok: false, error: 'Only ฿3,000 is out there.' });
    expect(buildReport(deal({}), 'half', 'stays')).toEqual({ ok: false, error: 'Type the amount in numbers, like 50,000.' });
  });
});

it('keeps what sold when the value is corrected', () => {
  const partly = deal({ consignment_out: 3000 });
  expect(outAfterValueEdit(partly, 6000)).toBe(4000);
  expect(outAfterValueEdit(partly, 1000)).toBe(0);
  expect(outAfterValueEdit(partly, null)).toBe(0);
});
