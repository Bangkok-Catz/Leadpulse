import { describe, expect, it } from 'vitest';
import { buildNewDeal, firstDate, firstStep, needsDate } from './new-deal';

const base = {
  companyId: 'c1', companyName: 'Test Crumb Bakery', contactIds: ['p1'], contactName: 'Nok Example', product: 'Butter' as const, otherProduct: '',
  nextStep: 'Send the first message', date: '2026-12-26', lane: 'outreach' as const, sampleStatus: null, value: '', priority: 'medium' as const, ask: '',
};

describe('the first step', () => {
  it('names the main channel once it is known', () => {
    expect(firstStep('outreach', { last_contact_date: null })).toBe('Send the first message');
    expect(firstStep('outreach', { last_contact_date: null, main_channel: 'line' })).toBe('Send the first message on LINE');
    expect(firstStep('outreach', { last_contact_date: '2026-12-01', main_channel: 'instagram' })).toBe('Send a message on Instagram');
    expect(firstStep('outreach', { last_contact_date: null, main_channel: 'phone' })).toBe('Call them');
    expect(firstStep('outreach', { last_contact_date: '2026-12-01', main_channel: 'email' })).toBe('Send an email');
  });
});

describe('a new deal', () => {
  it('needs only who, product and next step', () => {
    expect(buildNewDeal(base)).toEqual({
      title: 'Butter · Test Crumb Bakery', client: 'Test Crumb Bakery', product: 'Butter', company_id: 'c1', contact_ids: ['p1'],
      stage: 'research', workflow_action: 'outreach', sample_status: null, nudge_stage: null, value: null, priority: 'medium',
      next_action: 'Send the first message', draft_primary_ask: null, followup_date: '2026-12-26',
    });
  });

  it('names a deal after the person when they have no account', () => {
    expect(buildNewDeal({ ...base, companyId: null, companyName: '' })).toMatchObject({ company_id: null, client: 'Nok Example', title: 'Butter · Nok Example' });
    expect(() => buildNewDeal({ ...base, companyId: null, companyName: '', contactIds: [] })).toThrow('Pick who it is with.');
  });

  it('saves the product typed under Other, or Custom when none is', () => {
    expect(buildNewDeal({ ...base, product: 'other', otherProduct: ' Gelato ' }).product).toBe('Gelato');
    expect(buildNewDeal({ ...base, product: 'other' }).product).toBe('Custom');
    expect(buildNewDeal({ ...base, otherProduct: 'Gelato' }).product).toBe('Butter');
  });

  it('reads 50,000 as fifty thousand and stops on words', () => {
    expect(buildNewDeal({ ...base, value: '50,000' }).value).toBe(50000);
    expect(() => buildNewDeal({ ...base, value: 'fifty' })).toThrow('Type the amount in numbers, like 50,000.');
  });

  it('asks what a later stage cannot do without', () => {
    expect(() => buildNewDeal({ ...base, lane: 'sample' })).toThrow('Was the sample sent, or received?');
    expect(buildNewDeal({ ...base, lane: 'sample', sampleStatus: 'sent' })).toMatchObject({ stage: 'proposal', sample_status: 'sent' });
    expect(() => buildNewDeal({ ...base, lane: 'testing', date: null })).toThrow('Pick a date for the next step.');
    expect(buildNewDeal({ ...base, date: null }).followup_date).toBeNull();
    // A sample status picked before changing to another stage is not saved with it.
    expect(buildNewDeal({ ...base, lane: 'reply', sampleStatus: 'sent' })).toMatchObject({ stage: 'contacted', sample_status: null });
  });
});

describe('what the form starts with', () => {
  it('starts with a first message today', () => {
    expect(firstStep('outreach', { last_contact_date: null })).toBe('Send the first message');
    expect(firstStep('outreach', { last_contact_date: '2026-12-01' })).toBe('Send a message');
    expect(firstDate('outreach', '2026-12-26')).toBe('2026-12-26');
  });

  it("uses a later stage's own step and date", () => {
    expect(firstStep('testing', undefined)).toBe('Ask how the test went');
    expect(firstDate('testing', '2026-12-26')).toBe('2027-01-02');
    expect(['outreach', 'reply', 'sample', 'testing', 'reschedule'].filter(lane => needsDate(lane as 'reply'))).toEqual(['testing', 'reschedule']);
  });
});
