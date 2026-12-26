import { describe, expect, it } from 'vitest';
import type { Company, Contact, Deal, Meeting } from '@/types/crm';
import { BACK_FROM, backDates, bookedDays, buildQuietLeads, tryAgainUpdate } from './try-again';

const today = '2026-12-26'; // a Saturday
const company = (id: string, over: Partial<Company> = {}) => ({ id, name: id.toUpperCase(), status: 'prospect', address: null, ...over } as unknown as Company);
const deal = (id: string, over: Partial<Deal> = {}) =>
  ({ id: `d-${id}`, company_id: id, client: id, stage: 'contacted', workflow_action: 'reply', followup_date: null, park_reason: null, lost_reason: null, buyer_reply: null, last_outcome: null, updated_at: 'v1', ...over } as unknown as Deal);
const sent = (id: string, date: string, over: Partial<Meeting> = {}) =>
  ({ id: `m-${id}-${date}`, deal_id: `d-${id}`, company_id: id, date, type: 'email', direction: 'outbound', outcome: null, description: '', summary: null, ...over } as unknown as Meeting);
const lineOf = (id: string) => ({ id: `r-${id}`, company_id: id, name: 'Shop', identity_quality: 'company_route', line: `@${id}`, phone: null, email: null, job_title: null, status: 'active' } as unknown as Contact);

const quiet = (parts: { deals: Deal[]; meetings: Meeting[]; companies?: Company[]; contacts?: Contact[]; fits?: Map<string, number> }) => {
  const ids = [...new Set(parts.deals.map(d => d.company_id!))];
  return buildQuietLeads({ companies: ids.map(id => company(id)), contacts: ids.map(lineOf), fits: new Map(), today, ...parts });
};
const names = (leads: ReturnType<typeof quiet>) => leads.map(l => l.company.id);

describe('who went quiet', () => {
  it('is someone written to a month or more ago who never answered', () => {
    const out = quiet({ deals: [deal('a'), deal('b'), deal('c')], meetings: [sent('a', '2026-07-01'), sent('b', '2026-11-26'), sent('c', '2026-11-27')] });
    expect(out.map(l => [l.company.id, l.touches, l.lastTouch])).toEqual([['b', 1, '2026-11-26'], ['a', 1, '2026-07-01']]);
    expect(out[0].route?.label).toBe('Shop LINE · ask for the owner');
  });

  it('counts a message logged on the account without a deal', () => {
    expect(quiet({ deals: [deal('a', { stage: 'research', workflow_action: 'outreach' })], meetings: [sent('a', '2026-07-01', { deal_id: null })] })[0]).toMatchObject({ touches: 1 });
  });

  it('takes an old nudge marked as sent as contacted twice', () => {
    expect(quiet({ deals: [deal('a')], meetings: [sent('a', '2026-07-22', { deal_id: null, type: 'nudge' })] })[0]).toMatchObject({ touches: 2, lastTouch: '2026-07-22' });
    expect(quiet({ deals: [deal('a')], meetings: [sent('a', '2026-07-22', { deal_id: null, type: 'nudge', direction: 'internal' })] })).toEqual([]);
  });

  it('brings back one lost for no reply or for timing, the timing one first', () => {
    const out = quiet({
      deals: [deal('a', { stage: 'closed_lost', workflow_action: 'parked', lost_reason: 'no_reply' }), deal('b', { stage: 'closed_lost', workflow_action: 'parked', lost_reason: 'timing', last_outcome: 'Loved it. Revisit in January.' })],
      meetings: [sent('a', '2026-08-01'), sent('b', '2026-07-01')],
    });
    expect(names(out)).toEqual(['b', 'a']);
    expect(out[0].warm).toBe(true);
  });

  it('offers a timing one even with an older "not interested" in the notes or a logged reply', () => {
    const out = quiet({
      deals: [deal('a', { stage: 'closed_lost', workflow_action: 'parked', lost_reason: 'timing' })],
      meetings: [sent('a', '2026-07-01', { summary: 'Currently not interested' }), sent('a', '2026-09-09'), sent('a', '2026-09-10', { direction: 'inbound' })],
    });
    expect(names(out)).toEqual(['a']);
  });

  it('never offers someone who answered, said no, was set aside, or is a customer', () => {
    const meetings = ['reply', 'no', 'note', 'price', 'park', 'sample', 'dated', 'cust'].map(id => sent(id, '2026-07-01'));
    const out = quiet({
      deals: [
        deal('reply'), deal('no', { last_outcome: 'Client replied: Not interested' }), deal('note'), deal('price', { stage: 'closed_lost', lost_reason: 'price' }),
        deal('park', { workflow_action: 'parked', park_reason: 'Not a fit' }), deal('sample', { workflow_action: 'sample' }), deal('dated', { followup_date: '2027-01-12' }), deal('cust'),
      ],
      companies: ['reply', 'no', 'note', 'price', 'park', 'sample', 'dated'].map(id => company(id)).concat(company('cust', { status: 'active_customer' } as Partial<Company>)),
      meetings: [...meetings, sent('reply', '2026-07-03', { direction: 'inbound' }), sent('note', '2026-07-04', { type: 'nudge', direction: 'internal', summary: 'They are not interested' })],
    });
    expect(names(out)).toEqual([]);
  });

  it('leaves out one with all five tries used, or a sample sent this month', () => {
    const five = ['01', '03', '08', '15', '22'].map(d => sent('a', `2026-07-${d}`));
    expect(quiet({ deals: [deal('a'), deal('b')], meetings: [...five, sent('b', '2026-07-01'), sent('b', '2026-12-10', { type: 'sample_sent' })] })).toEqual([]);
  });
});

describe('when they come back', () => {
  it('is three a day on weekdays, never before the butter goes out again', () => {
    expect(backDates(4, today)).toEqual([BACK_FROM, BACK_FROM, BACK_FROM, '2027-01-06']);
    expect(backDates(4, '2027-01-07')).toEqual(['2027-01-08', '2027-01-08', '2027-01-08', '2027-01-11']);
  });

  it('counts the leads already coming back that day', () => {
    const booked = bookedDays({
      today, companies: ['a', 'b', 'c'].map(id => company(id)), meetings: [sent('a', '2026-07-01')],
      deals: [deal('a', { followup_date: BACK_FROM }), deal('b', { workflow_action: 'parked', followup_date: BACK_FROM }), deal('c', { followup_date: BACK_FROM })],
    });
    expect([...booked]).toEqual([[BACK_FROM, 2]]); // c was never written to
    expect(backDates(2, today, booked)).toEqual([BACK_FROM, '2027-01-06']);
  });
});

describe('what trying again saves', () => {
  it('opens the deal again with the next try dated, and Undo puts everything back', () => {
    const saved = deal('a', { stage: 'closed_lost', workflow_action: 'parked', lost_reason: 'no_reply', next_action: 'Wait', last_outcome: 'Sent the first email' } as Partial<Deal>);
    const [lead] = quiet({ deals: [saved], meetings: [sent('a', '2026-07-01')] });
    const { patch, before } = tryAgainUpdate(lead, saved, BACK_FROM);
    expect(patch).toMatchObject({ stage: 'contacted', workflow_action: 'reply', lost_reason: null, followup_date: BACK_FROM, next_action: 'Touch 2 of 5 · gentle follow-up' });
    expect(patch.last_outcome).toMatch(/^Sent the first email\n---\n.*Trying again on 2027-01-05$/);
    expect({ ...saved, ...patch, ...before }).toEqual({ ...saved, nudge_stage: null });
    // Coming back already, so it is not offered twice.
    expect(quiet({ deals: [{ ...saved, ...patch }], meetings: [sent('a', '2026-07-01')] })).toEqual([]);
  });
});
