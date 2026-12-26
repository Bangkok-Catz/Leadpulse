import { describe, expect, it } from 'vitest';
import type { Deal } from '@/types/crm';
import { buildMove, moveDates, nextStep, startHow, suggestedAction, touchOf, touchedToday, type MoveDraft } from './move-deal';

const today = '2026-09-15';
const deal: Deal = {
  id: 'deal-1', title: 'Butter · Synthetic Bakery', stage: 'research', product: 'Butter', client: 'Synthetic Bakery',
  company_id: 'company-1', contact_ids: ['contact-1'], value: null, priority: 'medium', next_action: 'Send the intro email',
  followup_date: null, last_outcome: null, nudge_count: 0, workflow_action: 'outreach', nudge_stage: null, sample_status: null,
  created_at: '2026-08-01T00:00:00Z', updated_at: '2026-08-01T00:00:00Z',
};
const move = (over: Partial<MoveDraft>, on: Partial<Deal> = {}) =>
  buildMove({ deal: { ...deal, ...on }, step: 'reply', how: 'dm', note: '', words: '', contactIds: ['contact-1'], next: { mode: 'preserve' }, nextAction: '', today, ...over });

describe('what a move logs', () => {
  it('logs the message that put a deal in Waiting for reply, as the log form would', () => {
    const { meeting, dealPatch, before, moved } = move({ how: 'call', note: 'Asked for the chef' });
    expect(moved).toBe(true);
    expect(meeting).toMatchObject({ type: 'call', direction: 'outbound', outcome: null, description: 'Asked for the chef', date: today, contact_ids: ['contact-1'] });
    expect(dealPatch).toMatchObject({ workflow_action: 'reply', stage: 'contacted' });
    expect(dealPatch.last_outcome).toMatch(/Outreach logged — waiting on reply: Asked for the chef/);
    expect(before).toMatchObject({ workflow_action: 'outreach', stage: 'research', last_outcome: null });
  });

  it('logs nothing for a move on its own, and claims no message or reply', () => {
    for (const step of ['outreach', 'reply', 'testing', 'reschedule'] as const) {
      const built = move({ step, how: 'none', next: { mode: 'replace', date: '2026-09-22' } }, { workflow_action: 'sample' });
      expect(built.meeting).toBeNull();
      expect(built.dealPatch.workflow_action).toBe(step);
      expect('last_outcome' in built.dealPatch).toBe(false);
    }
  });

  it('keeps a note typed on a move that logs no touch', () => {
    expect(move({ how: 'none', note: 'Wrong column' }).meeting).toMatchObject({ type: 'note', direction: 'internal', description: 'Wrong column' });
  });

  it('logs a sample once: not again when it arrives or is already marked sent', () => {
    expect(move({ step: 'sample', how: 'sample' }).meeting).toMatchObject({ type: 'sample_sent', direction: 'outbound' });
    expect(move({ step: 'sample', how: 'arrived' }, { sample_status: 'sent' })).toMatchObject({ meeting: null, dealPatch: { sample_status: 'received' } });
    expect(touchOf({ ...deal, sample_status: 'sent' }, 'sample')).toBeNull();
    expect(touchOf({ ...deal, sample_status: 'received' }, 'sample')).toBe('sample');
  });

  it('saves a reply with its exact words, and a reply without words clears the old ones', () => {
    const next = { mode: 'replace', date: '2026-09-22' } as const;
    const withWords = move({ step: 'testing', how: 'reply', words: ' We start on Monday ', next });
    expect(withWords.meeting).toMatchObject({ direction: 'inbound' });
    expect(withWords.dealPatch).toMatchObject({ buyer_reply: 'We start on Monday', sample_status: 'received' });
    expect(move({ step: 'testing', how: 'reply', next }, { buyer_reply: 'Old' }).dealPatch.buyer_reply).toBeNull();
    expect('buyer_reply' in move({ step: 'testing', how: 'none', next }, { buyer_reply: 'Old' }).dealPatch).toBe(false);
  });

  it('can log on the step the deal is already on, without a move', () => {
    const built = move({ step: 'reply', how: 'email' }, { workflow_action: 'reply', stage: 'contacted' });
    expect(built).toMatchObject({ moved: false, meeting: { type: 'email' } });
    expect(built.dealPatch).toEqual({});
  });
});

describe('what the form starts with', () => {
  it('starts on the next step', () => {
    expect(nextStep(deal)).toBe('reply');
    expect(nextStep({ ...deal, workflow_action: 'reschedule' })).toBe('reschedule');
  });

  it('assumes a message only for Waiting for reply, and not twice in one day', () => {
    expect(startHow(deal, 'reply', false)).toBe('dm');
    expect(startHow(deal, 'reply', true)).toBe('none');
    expect(startHow(deal, 'testing', false)).toBe('none');
    expect(startHow({ ...deal, sample_status: 'received' }, 'sample', false)).toBe('arrived');
    const row = { deal_id: 'deal-1', date: today, type: 'dm' as const, direction: 'outbound' as const };
    expect(touchedToday(deal, [row], today)).toBe(true);
    expect(touchedToday(deal, [{ ...row, type: 'note', direction: 'internal' }, { ...row, date: '2026-09-14' }], today)).toBe(false);
  });

  it('suggests the step\'s own next action, and keeps the deal\'s for a first message', () => {
    expect(suggestedAction(deal, 'sample')).toBe('Check the sample arrived');
    expect(suggestedAction(deal, 'outreach')).toBe('Send the intro email');
  });

  it('keeps a date still to come and replaces one that has passed', () => {
    const ahead = moveDates({ ...deal, followup_date: '2026-10-30' }, 'sample', today);
    expect(ahead.start).toEqual({ mode: 'preserve' });
    expect(ahead.pages.map(page => page.date)).toEqual(['2026-09-18', '2026-10-30']);
    expect(moveDates({ ...deal, followup_date: '2026-08-01' }, 'sample', today).start).toEqual({ mode: 'replace', date: '2026-09-18' });
    expect(moveDates(deal, 'outreach', today).pages.map(page => page.date)).toEqual([today, '2026-09-18']);
    expect(moveDates(deal, 'reschedule', today).pages.map(page => page.date)).toEqual(['2026-09-22', '2026-09-29']);
  });

  it('refuses Testing and Follow up without a date', () => {
    expect(() => move({ step: 'testing', how: 'none', next: { mode: 'clear' } })).toThrow('Pick a date.');
    expect(() => move({ next: { mode: 'replace', date: '' } })).toThrow('Pick a date.');
  });
});
