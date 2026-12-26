import { describe, expect, it } from 'vitest';
import type { Company, Contact, Deal } from '@/types/crm';
import { buildQuickLog } from './quick-log';
import {
  automaticLane, buildTouch, datePages, defaultNext, laneChoices, likelyPerson, openDealsOf, peopleAt, touchChangeLabel,
  type TouchDraft,
} from './touch-form';

const today = '2026-12-26';
const deal = (over: Partial<Deal> = {}): Deal => ({
  id: 'd1', title: 'Butter · Test Bakery', stage: 'contacted', product: 'Butter', client: 'Test Bakery', company_id: 'c1', contact_ids: [],
  value: null, priority: 'medium', next_action: 'Send intro', followup_date: null, last_outcome: null, nudge_count: 0,
  workflow_action: 'reply', nudge_stage: null, sample_status: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...over,
} as Deal);
const person = (over: Partial<Contact> = {}): Contact => ({ id: 'p1', name: 'Test Person', company_id: 'c1', identity_quality: 'named', job_title: null, ...over } as Contact);
const company = { id: 'c1', name: 'Test Bakery' } as Company;
const draft = (over: Partial<TouchDraft> = {}): TouchDraft => {
  const d = over.deal === undefined ? deal() : over.deal;
  const kind = over.kind ?? 'dm';
  return {
    kind, text: '', words: '', deal: d, companyId: 'c1', contactIds: [], date: today,
    next: defaultNext(d, kind, over.lane ?? null, today), lane: null, nextAction: '', sampleStatus: null, ...over,
  };
};

describe('the date the form starts with', () => {
  it('is +3 days for a touch on a deal with no date, or a late one', () => {
    expect(defaultNext(deal(), 'dm', null, today)).toEqual({ mode: 'replace', date: '2026-12-29' });
    expect(defaultNext(deal({ followup_date: '2026-12-01' }), 'call', null, today)).toEqual({ mode: 'replace', date: '2026-12-29' });
    expect(defaultNext(deal({ followup_date: today }), 'visit', null, today)).toEqual({ mode: 'replace', date: '2026-12-29' });
  });

  it('keeps a later date already agreed, except for a sample, which needs checking', () => {
    const agreed = deal({ followup_date: '2027-01-15' });
    expect(defaultNext(agreed, 'dm', null, today)).toEqual({ mode: 'preserve' });
    expect(defaultNext(agreed, 'sample', null, today)).toEqual({ mode: 'replace', date: '2026-12-29' });
  });

  it('is left alone for a reply, a note, a closed deal and no deal', () => {
    const late = deal({ followup_date: '2026-12-01' });
    expect(defaultNext(late, 'reply', null, today)).toEqual({ mode: 'preserve' });
    expect(defaultNext(late, 'note', null, today)).toEqual({ mode: 'preserve' });
    expect(defaultNext(deal({ stage: 'closed_won', workflow_action: 'success' }), 'dm', null, today)).toEqual({ mode: 'preserve' });
    expect(defaultNext(null, 'dm', null, today)).toEqual({ mode: 'preserve' });
  });

  it('follows the lane Pat chose', () => {
    expect(defaultNext(deal(), 'reply', 'sample', today)).toEqual({ mode: 'replace', date: '2026-12-29' });
    // Testing and Follow-up are entered with a date: the deal's own one is used when it has it.
    expect(defaultNext(deal({ followup_date: '2027-01-15' }), 'dm', 'reschedule', today)).toEqual({ mode: 'replace', date: '2027-01-15' });
  });
});

describe('the calendar pages', () => {
  it('are +3 days and +1 week, or the deal\'s own later date first', () => {
    expect(datePages(deal(), 'dm', null, today).map(p => p.date)).toEqual(['2026-12-29', '2027-01-02']);
    expect(datePages(deal({ followup_date: '2027-01-15' }), 'dm', null, today)).toEqual([
      { date: '2027-01-15', intent: { mode: 'preserve' } },
      { date: '2026-12-29', intent: { mode: 'replace', date: '2026-12-29' } },
    ]);
  });

  it('never show the same day twice', () => {
    expect(datePages(deal({ followup_date: '2026-12-29' }), 'dm', null, today).map(p => p.date)).toEqual(['2026-12-29', '2027-01-02']);
  });

  it('show a late date only when it is the one being kept', () => {
    const late = deal({ followup_date: '2026-12-01' });
    expect(datePages(late, 'dm', null, today).map(p => p.date)).toEqual(['2026-12-29', '2027-01-02']);
    expect(datePages(late, 'reply', null, today)[0]).toEqual({ date: '2026-12-01', intent: { mode: 'preserve' } });
  });
});

describe('what a drawing saves', () => {
  it('saves the same as the one-tap button on This week', () => {
    for (const d of [deal(), deal({ workflow_action: 'outreach', stage: 'research' }), deal({ workflow_action: 'testing' }), deal({ followup_date: '2026-12-01' })]) {
      for (const kind of ['dm', 'call', 'email', 'visit', 'sample'] as const) {
        const tap = buildQuickLog({ kind, today, deal: d });
        const form = buildTouch(draft({ kind, deal: d }));
        const undated = (patch: Partial<Deal>) => ({ ...patch, last_outcome: patch.last_outcome?.replace(/\[[^\]]*\]/g, '') });
        expect(undated(form.dealPatch), `${kind} on ${d.workflow_action}`).toEqual(undated(tap.dealPatch));
        expect({ type: form.meeting.type, direction: form.meeting.direction, date: form.meeting.date, description: form.meeting.description })
          .toEqual({ type: tap.meeting.type, direction: tap.meeting.direction, date: tap.meeting.date, description: tap.meeting.description });
      }
    }
  });

  it('keeps the date Pat sees selected, whatever the drawing suggests', () => {
    expect(buildTouch(draft({ kind: 'sample', next: { mode: 'replace', date: '2027-01-05' } })).dealPatch.followup_date).toBe('2027-01-05');
    expect(buildTouch(draft({ deal: deal({ followup_date: '2027-01-15' }) })).dealPatch).toEqual({});
    expect(buildTouch(draft({ deal: deal({ followup_date: '2027-01-15' }), next: { mode: 'clear' } })).dealPatch).toEqual({ followup_date: null });
  });

  it('puts the exact words of a reply on the deal and leaves its date', () => {
    const d = deal({ followup_date: '2026-12-01', buyer_reply: 'older words' } as Partial<Deal>);
    const built = buildTouch(draft({ kind: 'reply', deal: d, words: '  Please quote 20 kg. ' }));
    expect(built.dealPatch).toEqual({ buyer_reply: 'Please quote 20 kg.' });
    expect(built.before).toEqual({ buyer_reply: 'older words' });
    expect(built.meeting).toMatchObject({ direction: 'inbound', type: 'dm', followup_date: null });
    // A reply with no words clears the older one, which is no longer the latest.
    expect(buildTouch(draft({ kind: 'reply', deal: d })).dealPatch).toEqual({ buyer_reply: null });
  });

  it('saves a note as Pat\'s own, without moving the deal', () => {
    const built = buildTouch(draft({ kind: 'note', deal: deal({ workflow_action: 'outreach' }), text: 'Closed on Mondays\nAsk again in spring' }));
    expect(built.meeting).toMatchObject({ type: 'note', direction: 'internal', description: 'Closed on Mondays', summary: 'Ask again in spring' });
    expect(built.dealPatch).toEqual({});
  });

  it('logs against an account with no deal, and sets no date that nothing would show', () => {
    const built = buildTouch(draft({ deal: null, companyId: 'c9', contactIds: ['p1'] }));
    expect(built.meeting).toMatchObject({ company_id: 'c9', deal_id: null, contact_ids: ['p1'], followup_date: null });
    expect(built.dealPatch).toEqual({});
  });

  it('logs a sample on a won deal without reopening it', () => {
    const won = deal({ stage: 'closed_won', workflow_action: 'success' });
    expect(buildTouch(draft({ kind: 'sample', deal: won })).dealPatch).toEqual({});
  });

  it('moves to a chosen lane with its date in the same change', () => {
    const built = buildTouch(draft({ lane: 'reschedule', nextAction: 'Check in' }));
    expect(built.dealPatch).toMatchObject({ workflow_action: 'reschedule', followup_date: '2027-01-09', next_action: 'Check in' });
    expect(built.movedTo).toBe('reschedule');
    expect(touchChangeLabel('dm', built.movedTo)).toBe('Messaged · now Follow-up');
  });

  it('stays in the lane when Pat says so', () => {
    const built = buildTouch(draft({ deal: deal({ workflow_action: 'outreach' }), lane: 'outreach' }));
    expect(built.dealPatch).toEqual({ followup_date: '2026-12-29' });
    expect(built.movedTo).toBeNull();
  });

  it('asks for the sample status and for a date that was left empty', () => {
    expect(() => buildTouch(draft({ kind: 'reply', lane: 'sample' }))).toThrow(/sample status/i);
    expect(() => buildTouch(draft({ next: { mode: 'replace', date: '' } }))).toThrow(/Pick a date/);
  });
});

describe('lanes', () => {
  it('moves a first message to Waiting on reply and nothing else by itself', () => {
    expect(automaticLane(deal({ workflow_action: 'outreach' }), 'dm')).toBe('reply');
    expect(automaticLane(deal({ workflow_action: 'outreach' }), 'reply')).toBe('outreach');
    expect(automaticLane(deal(), 'call')).toBe('reply');
    expect(automaticLane(deal(), 'sample')).toBe('sample');
    expect(automaticLane(deal({ workflow_action: 'testing' }), 'sample')).toBe('testing');
  });

  it('offers no lanes for a sample, a note or a closed deal', () => {
    expect(laneChoices(deal(), 'dm').map(o => o.target)).toEqual(['sample', 'reschedule']);
    expect(laneChoices(deal(), 'sample')).toEqual([]);
    expect(laneChoices(deal(), 'note')).toEqual([]);
    expect(laneChoices(deal({ stage: 'closed_won' }), 'dm')).toEqual([]);
  });
});

describe('who', () => {
  it('picks the person on the deal, else the decision maker, else the only person', () => {
    const chef = person({ id: 'p2', name: 'Test Chef' });
    const owner = person({ id: 'p3', name: 'Test Owner', job_title: 'Owner' });
    const line = person({ id: 'p4', name: 'Test Bakery LINE', identity_quality: 'company_route' });
    expect(likelyPerson(deal({ contact_ids: ['p2'] }), company, [chef, owner])?.id).toBe('p2');
    expect(likelyPerson(deal(), company, [chef, owner])?.id).toBe('p3');
    expect(likelyPerson(deal(), company, [chef, line])?.id).toBe('p2');
    expect(likelyPerson(null, company, [chef, person({ id: 'p5' })])).toBeNull();
    expect(likelyPerson(null, company, [line])).toBeNull();
    expect(peopleAt('c1', [line, owner, chef]).map(c => c.id)).toEqual(['p2', 'p3', 'p4']);
  });

  it('takes the open deal due soonest', () => {
    const deals = [deal({ id: 'none' }), deal({ id: 'late', followup_date: '2026-12-01' }), deal({ id: 'won', stage: 'closed_won' }), deal({ id: 'other', company_id: 'c2' })];
    expect(openDealsOf('c1', deals).map(d => d.id)).toEqual(['late', 'none']);
  });
});
