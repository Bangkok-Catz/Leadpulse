import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deal } from '@/types/crm';

// A small in-memory Supabase, so the save, the roll-back and the undo run for real.
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, fail: '' }));
vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => {
      const tests: ((row: Row) => boolean)[] = [];
      let work: { kind: 'select' | 'insert' | 'update' | 'delete'; values?: Row } = { kind: 'select' };
      const run = () => {
        if (db.fail === `${work.kind} ${table}`) return { data: null, error: { message: 'offline' } };
        const rows = db.tables[table];
        if (work.kind === 'insert') { rows.push({ ...work.values }); return { data: [rows[rows.length - 1]], error: null }; }
        const hit = rows.filter(row => tests.every(test => test(row)));
        if (work.kind === 'update') hit.forEach(row => Object.assign(row, work.values));
        if (work.kind === 'delete') db.tables[table] = rows.filter(row => !hit.includes(row));
        return { data: hit.map(row => ({ ...row })), error: null };
      };
      const one = async () => { const { data, error } = run(); return { data: data?.[0] ?? null, error }; };
      const chain = {
        select: () => chain,
        insert: (values: Row) => { work = { kind: 'insert', values }; return chain; },
        update: (values: Row) => { work = { kind: 'update', values }; return chain; },
        delete: () => { work = { kind: 'delete' }; return chain; },
        eq: (key: string, value: unknown) => { tests.push(row => row[key] === value); return chain; },
        ilike: (key: string, value: string) => { tests.push(row => String(row[key]).startsWith(value.replace(/%$/, ''))); return chain; },
        single: one, maybeSingle: one,
        then: (done: (result: unknown) => unknown) => Promise.resolve(run()).then(done),
      };
      return chain;
    },
  },
}));

import { putOnConsignment, removeConsignmentSales, reportConsignment, undoConsignmentReport, undoPutOnConsignment } from './crm';

const start = (over: Row = {}, events: Row[] = []) => {
  db.fail = '';
  db.tables = { deals: [{ id: 'd1', company_id: 'c1', product: 'Butter', stage: 'closed_won', value: 5000, consignment_out: 5000, updated_at: 'v1', ...over }], account_events: events };
};
const deal = () => ({ ...db.tables.deals[0] }) as unknown as Deal;
const events = () => db.tables.account_events;
const report = (sold: number, out: number) => ({ sold, returned: 0, updates: { consignment_out: out } });
beforeEach(() => start());

describe('a shop reports what sold', () => {
  it('records the sale on that day and lowers what is out', async () => {
    await reportConsignment(deal(), report(2000, 3000), '2026-12-20');
    expect(deal()).toMatchObject({ consignment_out: 3000, value: 5000 });
    expect(events()).toEqual([expect.objectContaining({ company_id: 'c1', event_date: '2026-12-20', amount: 2000, product_line: 'Butter', source: 'app_consignment' })]);
  });

  it('records no sale when everything came back', async () => {
    await reportConsignment(deal(), { sold: 0, returned: 5000, updates: { consignment_out: 0, value: 0 } }, '2026-12-20');
    expect(deal()).toMatchObject({ consignment_out: 0, value: 0 });
    expect(events()).toEqual([]);
  });

  it('puts the goods back out when the sale could not be saved', async () => {
    db.fail = 'insert account_events';
    await expect(reportConsignment(deal(), report(2000, 3000), '2026-12-20')).rejects.toThrow('offline');
    expect(deal()).toMatchObject({ consignment_out: 5000, value: 5000 });
  });

  it('stops when the deal changed since it was opened', async () => {
    const seen = deal();
    db.tables.deals[0].updated_at = 'v2';
    await expect(reportConsignment(seen, report(2000, 3000), '2026-12-20')).rejects.toThrow(/changed/);
    expect(events()).toEqual([]);
  });

  it('undoes one report and keeps the one after it', async () => {
    const first = await reportConsignment(deal(), report(2000, 3000), '2026-12-20');
    await reportConsignment(deal(), report(1000, 2000), '2026-12-24');
    await undoConsignmentReport('d1', first);
    expect(deal()).toMatchObject({ consignment_out: 4000, value: 5000 });
    expect(events().map(e => e.amount)).toEqual([1000]);
  });

  it('gives returned goods back to the win when undone', async () => {
    const undo = await reportConsignment(deal(), { sold: 2000, returned: 3000, updates: { consignment_out: 0, value: 2000 } }, '2026-12-20');
    await undoConsignmentReport('d1', undo);
    expect(deal()).toMatchObject({ consignment_out: 5000, value: 5000 });
    expect(events()).toEqual([]);
  });

  it('takes back only consignment sales of that deal when the win is undone', async () => {
    await reportConsignment(deal(), report(2000, 3000), '2026-12-20');
    events().push({ order_id: 'deal_d2_sold_x', source: 'app_consignment' }, { order_id: 'manual', source: 'app_manual' });
    await removeConsignmentSales('d1');
    expect(events().map(e => e.order_id)).toEqual(['deal_d2_sold_x', 'manual']);
  });
});

describe('a past win that was really consignment', () => {
  const order = { company_id: 'c1', event_date: '2026-11-09', amount: 5000, product_line: 'Butter', order_id: 'deal_d1', source: 'app_closed_won' };

  it('takes back the order it recorded, and Undo records it again', async () => {
    start({ consignment_out: null }, [{ ...order }]);
    const undo = await putOnConsignment(deal());
    expect(deal().consignment_out).toBe(5000);
    expect(events()).toEqual([]);
    await undoPutOnConsignment('d1', undo);
    expect(deal().consignment_out).toBeNull();
    expect(events()).toEqual([expect.objectContaining(order)]);
  });

  it('changes nothing when the order could not be taken back', async () => {
    start({ consignment_out: null }, [{ ...order }]);
    db.fail = 'delete account_events';
    await expect(putOnConsignment(deal())).rejects.toThrow('offline');
    expect(deal().consignment_out).toBeNull();
  });

  it('cannot be undone once something was reported on it', async () => {
    start({ consignment_out: null });
    const undo = await putOnConsignment(deal());
    await reportConsignment(deal(), report(2000, 3000), '2026-12-20');
    await expect(undoPutOnConsignment('d1', undo)).rejects.toThrow(/reported/);
    expect(events()).toHaveLength(1);
  });

  it('needs a value and an account', async () => {
    start({ consignment_out: null, value: null });
    await expect(putOnConsignment(deal())).rejects.toThrow('Add the value of the goods to this deal first.');
    start({ consignment_out: null, company_id: null });
    await expect(putOnConsignment(deal())).rejects.toThrow('Add an account to this deal first.');
  });
});
