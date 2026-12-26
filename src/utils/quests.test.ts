import { describe, expect, it } from 'vitest';
import type { Deal } from '@/types/crm';
import type { ChannelKey } from './contact-channels';
import { buildQuestSeeds } from './quests';

type Input = Parameters<typeof buildQuestSeeds>[0];
const deal = { id: 'd1', company_id: 'c1', client: 'Test Cafe', stage: 'contacted', workflow_action: 'reschedule', followup_date: '2026-12-26' } as unknown as Deal;
const seed = (action: string, main: ChannelKey | null) => buildQuestSeeds({
  waitingOnYou: [], today: '2026-12-26',
  queue: { overdue: [], needsDate: [], checkIns: [], dueThisWeek: [{ dealId: 'd1', companyId: 'c1', companyName: 'Test Cafe', action: 'honor_saved_followup', nextAction: action, dueDate: '2026-12-26', holds: [] }] },
  dealsById: new Map([['d1', deal]]), companyName: () => 'Test Cafe', mainChannel: () => main, ctx: { regulars: new Set() }, heldDealIds: new Set(),
} as unknown as Input)[0];

const step = (action: string, main: ChannelKey | null) => seed(action, main)?.channel ?? null;

describe('the channel on a This week row', () => {
  it('is the main one when the step names none, or only says message', () => {
    expect(step('Ask how the test went', 'line')).toMatchObject({ key: 'app', app: 'line', label: 'LINE' });
    expect(step('Send a message', 'instagram')).toMatchObject({ key: 'app', app: 'instagram' });
  });

  it('is also how the step is logged in one tap', () => {
    expect(seed('Ask how the test went', 'phone').quick?.primary).toBe('call');
    expect(seed('Ask how the test went', 'line').quick?.primary).toBe('dm');
    expect(seed('Call the owner', 'line').quick?.primary).toBe('call');
    expect(seed('Send a message', 'phone').quick?.primary).toBe('dm');
  });

  it('stays with the step when it names its own way', () => {
    expect(step('Call the owner', 'line')).not.toMatchObject({ key: 'app' });
  });

  it('is unchanged when no main channel is set', () => {
    expect(step('Ask how the test went', null)).not.toMatchObject({ key: 'app' });
  });
});
