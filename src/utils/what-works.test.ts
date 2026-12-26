import { describe, expect, it } from 'vitest';
import type { Company, Contact, Deal, Meeting } from '@/types/crm';
import { buildWhatWorks, firstOrderDays, kindFinding, triesFinding, type WorksRow } from './what-works';
import { saidNotInterested } from './try-again';

const company = (id: string, over: Partial<Company> = {}) => ({ id, name: id, status: 'prospect', industry: 'Bakery', tags: [], ...over } as unknown as Company);
const deal = (id: string, over: Partial<Deal> = {}) => ({ id: `d-${id}`, company_id: id, stage: 'contacted', workflow_action: 'reply', lost_reason: null, last_outcome: null, buyer_reply: null, close_date: null, ...over } as unknown as Deal);
let n = 0;
const touch = (id: string, date: string, over: Partial<Meeting> = {}) =>
  ({ id: `m${++n}`, deal_id: `d-${id}`, company_id: id, date, type: 'dm', direction: 'outbound', outcome: null, description: '', summary: null, created_at: `${date}T0${n % 10}:00:00Z`, ...over } as unknown as Meeting);
const reply = (id: string, date: string, over: Partial<Meeting> = {}) => touch(id, date, { direction: 'inbound', ...over });

const run = (companies: Company[], meetings: Meeting[], deals: Deal[] = [], firstOrders = new Map<string, string>(), contacts: Contact[] = []) =>
  buildWhatWorks({ companies, meetings, deals, firstOrders, contacts });
const one = (meetings: Meeting[], over: Partial<Deal> = {}, co: Partial<Company> = {}, first?: string) => {
  const works = run([company('a', co)], meetings, [deal('a', over)], new Map(first ? [['a', first]] : []));
  return works.leads[0] ? [works.leads[0].tries, works.leads[0].answer] : works.wroteFirst ? 'wrote first' : 'not counted';
};

describe('who answered', () => {
  it('counts the tries made before the reply, not the ones after', () => {
    expect(one([touch('a', '2026-09-01'), touch('a', '2026-09-03'), reply('a', '2026-09-04'), touch('a', '2026-09-05')])).toEqual([2, 'interested']);
    expect(one([touch('a', '2026-09-01'), touch('a', '2026-09-03')])).toEqual([2, null]);
  });

  it('counts an old nudge as the second message, not the first', () => {
    expect(one([touch('a', '2026-07-22', { type: 'nudge' })])).toEqual([2, null]);
    expect(one([touch('a', '2026-07-01'), touch('a', '2026-07-22', { type: 'nudge' })])).toEqual([2, null]);
    expect(one([touch('a', '2026-07-22', { type: 'nudge', direction: 'internal' })])).toBe('not counted');
  });

  it('takes a no as an answer, however it was saved', () => {
    expect(one([touch('a', '2026-09-01', { outcome: 'negative' }), touch('a', '2026-09-09')])).toEqual([1, 'no']);
    expect(one([touch('a', '2026-09-01')], { last_outcome: 'Not interested, shelf it' })).toEqual([1, 'no']);
    expect(one([touch('a', '2026-09-01'), reply('a', '2026-09-02')], { stage: 'closed_lost', lost_reason: 'taste' })).toEqual([1, 'no']);
  });

  it('does not read a lost deal without their reason, or our own no, as theirs', () => {
    expect(one([touch('a', '2026-09-01')], { stage: 'closed_lost', lost_reason: 'other' })).toEqual([1, null]);
    expect(one([touch('a', '2026-09-01')], { stage: 'closed_lost', lost_reason: 'no_reply' })).toEqual([1, null]);
    expect(saidNotInterested('They want to swap sauces; Pat is not interested')).toBe(false);
    expect(saidNotInterested('Pat is not interested in the swap. She is not interested either')).toBe(true);
  });

  it('counts a sample under way, "later", and a first order as interest', () => {
    expect(one([touch('a', '2025-01-01', { outcome: 'negative' })], { workflow_action: 'sample' })).toEqual([1, 'interested']);
    expect(one([touch('a', '2026-09-01')], { stage: 'closed_lost', lost_reason: 'timing' })).toEqual([1, 'interested']);
    expect(one([touch('a', '2026-08-12'), touch('a', '2026-09-20')], {}, { status: 'active_customer' }, '2026-08-22')).toEqual([1, 'interested']);
  });

  it('leaves out someone already buying, and only counts those who wrote first', () => {
    expect(one([touch('a', '2026-11-13')], {}, { status: 'active_customer' }, '2023-07-20')).toBe('not counted');
    expect(one([touch('a', '2026-11-13')], {}, { status: 'active_customer' })).toBe('not counted');
    expect(one([reply('a', '2026-10-07'), touch('a', '2026-10-08')])).toBe('wrote first');
    expect(one([])).toBe('not counted');
  });
});

describe('the rows', () => {
  it('groups by tries and by kind of buyer, Other last', () => {
    const works = run(
      [company('a'), company('b', { industry: 'Vegan restaurant' }), company('c', { industry: 'Vegan restaurant' }), company('d', { industry: 'Something else' })],
      [touch('a', '2026-09-01'), touch('b', '2026-09-01'), touch('b', '2026-09-03'), reply('b', '2026-09-04'), touch('c', '2026-09-01', { outcome: 'negative' }), ...['01', '03', '08', '15', '22', '29'].map(d => touch('d', `2026-09-${d}`))],
    );
    expect(works.byTries).toEqual([
      { label: '1 try', leads: 2, interested: 0, no: 1 }, { label: '2 tries', leads: 1, interested: 1, no: 0 }, { label: '5 tries or more', leads: 1, interested: 0, no: 0 },
    ]);
    expect(works.byKind.map(r => [r.label, r.leads])).toEqual([['Restaurant and cafe', 2], ['Bakery and dessert', 1], ['Other', 1]]);
  });
});

describe('the finding', () => {
  const lead = (tries: number, answer: 'interested' | 'no' | null) => ({ company: company('x'), kind: 'Hotel', tries, answer });
  const tries = (leads: ReturnType<typeof lead>[]) => triesFinding({ leads, byTries: [{ label: '', leads: leads.length, no: 0, interested: leads.filter(l => l.answer === 'interested').length }] });

  it('says which message brought the interest, and who is still waiting for a second', () => {
    const yes = (n: number, t: number) => Array.from({ length: n }, () => lead(t, 'interested'));
    expect(tries([...yes(2, 1), ...yes(4, 2), lead(1, null), lead(1, null)])).toEqual({ bold: 'Send the second message: 4 of the 6 interested came after it.', rest: '2 leads had one message and no answer.' });
    expect(tries([...yes(4, 1), ...yes(2, 3)])).toEqual({ bold: 'The first message does most of it: 4 of the 6 interested came from it.', rest: null });
    expect(tries([...yes(4, 2), lead(1, null)])).toEqual({ bold: 'Too few answers to tell yet.', rest: '1 lead had one message and no answer.' });
  });

  it('names a kind of buyer only when it is clearly ahead', () => {
    const row = (label: string, leads: number, interested: number): WorksRow => ({ label, leads, interested, no: 0 });
    expect(kindFinding({ byKind: [row('Restaurant and cafe', 18, 2), row('Bakery and dessert', 14, 5)] }).bold).toBe('Bakery and dessert is the most interested so far.');
    expect(kindFinding({ byKind: [row('Restaurant and cafe', 18, 3), row('Bakery and dessert', 14, 3), row('Hotel', 2, 2), row('Other', 6, 5)] }).bold).toBe('No kind of buyer stands out yet.');
  });
});

it('takes the earliest order, invoiced or logged by hand', () => {
  expect([...firstOrderDays(
    [{ crm_company_id: 'a', first_order: '2026-05-02' }, { crm_company_id: 'a', first_order: '2026-03-01' }, { crm_company_id: null, first_order: '2020-01-01' }],
    [{ company_id: 'a', event_date: '2026-04-01' }, { company_id: 'b', event_date: '2026-08-22T00:00:00Z' }],
  )]).toEqual([['a', '2026-03-01'], ['b', '2026-08-22']]);
});
