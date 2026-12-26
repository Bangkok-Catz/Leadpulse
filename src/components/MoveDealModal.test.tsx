import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Deal } from '@/types/crm';
import { LoggedNoteProvider } from './LoggedNote';
import MoveDealModal from './MoveDealModal';
import { localDateKey } from '@/utils/deal-board';
import { addDaysToDateKey } from '@/utils/deal-workflow';

const deal = {
  id: 'deal-1', title: 'Butter', stage: 'research', product: 'Butter', client: 'Synthetic Bakery', company_id: null, contact_ids: [],
  value: null, priority: 'medium', next_action: 'Send intro email', followup_date: null, last_outcome: null, nudge_count: 0,
  workflow_action: 'outreach', nudge_stage: null, sample_status: null, created_at: '2026-08-01T00:00:00Z', updated_at: 'v1',
} as Deal;

const mocks = vi.hoisted(() => ({
  update: vi.fn(), addMeeting: vi.fn(), refresh: vi.fn(), logActivity: vi.fn(() => 'activity-1'), toast: vi.fn(),
}));
vi.mock('@/lib/crm', () => ({ updateDealIfUnchanged: mocks.update }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: mocks.toast }) }));
vi.mock('@/components/CrmProvider', () => ({
  useCrm: () => ({
    deals: [], contacts: [], companies: [], meetings: [],
    addMeeting: mocks.addMeeting, refresh: mocks.refresh, logActivity: mocks.logActivity, undoActivity: vi.fn(),
  }),
}));

const open = (props: Partial<React.ComponentProps<typeof MoveDealModal>> = {}) => {
  const handlers = { onClose: vi.fn(), onMoved: vi.fn(), onExit: vi.fn() };
  render(<MoveDealModal deal={deal} {...handlers} {...props} />, { wrapper: LoggedNoteProvider });
  return handlers;
};
const steps = () => within(screen.getByRole('group', { name: 'Where is it now?' }));
const pressed = (group: string) => within(screen.getByRole('group', { name: group })).getAllByRole('button').filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent);

describe('moving a deal in plain words', () => {
  beforeEach(() => {
    Object.values(mocks).forEach(mock => mock.mockClear());
    mocks.update.mockResolvedValue(deal);
    mocks.addMeeting.mockResolvedValue({ id: 'meeting-1' });
  });
  afterEach(cleanup);

  it('asks where it is now, with no gate, box to tick or mood to pick', () => {
    open();
    expect(steps().getAllByRole('button').map(b => b.textContent)).toEqual(['First message', 'Waiting for reply', 'Sample sent', 'They are testing', 'Follow up']);
    expect(pressed('Where is it now?')).toEqual(['Waiting for reply']);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(/gate|positive|negative|confirm/i)).toBeNull();
  });

  it('moves and logs in one tap', async () => {
    const { onMoved, onClose } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Move and log it' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.update).toHaveBeenCalledWith('deal-1', 'v1', expect.objectContaining({ workflow_action: 'reply', followup_date: addDaysToDateKey(localDateKey(), 2) }));
    expect(mocks.addMeeting).toHaveBeenCalledWith(expect.objectContaining({ type: 'dm', direction: 'outbound' }));
    expect(onMoved).toHaveBeenCalledWith('reply');
    expect(screen.getByTestId('logged-note').textContent).toContain('Synthetic BakeryWaiting for reply · Next');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
  });

  it('only moves when nothing happened', async () => {
    const { onClose } = open({ step: 'testing' });
    expect(pressed('What happened?')).toEqual(['Only move']);
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.addMeeting).not.toHaveBeenCalled();
  });

  it('puts the deal\'s own next step back with one tap', () => {
    open({ step: 'sample' });
    const next = screen.getByLabelText('Next') as HTMLInputElement;
    expect(next.value).toBe('Check the sample arrived');
    fireEvent.click(screen.getByRole('button', { name: 'Keep Send intro email' }));
    expect(next.value).toBe('Send intro email');
  });

  it('saves nothing when the deal changed somewhere else', async () => {
    mocks.update.mockRejectedValueOnce(new Error('This deal changed.'));
    const { onClose } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Move and log it' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Not moved. This deal changed.');
    expect(mocks.addMeeting).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('tries only the touch again when the deal has already moved', async () => {
    mocks.addMeeting.mockRejectedValueOnce(new Error('Offline.'));
    const { onClose } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Move and log it' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Moved, but what happened was not logged. Offline.');
    fireEvent.click(screen.getByRole('button', { name: 'Log it again' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.addMeeting).toHaveBeenCalledTimes(2);
  });

  it('offers the three ways out', () => {
    const { onExit } = open();
    for (const name of ['Won', 'Lost', 'Come back later']) fireEvent.click(screen.getByRole('button', { name }));
    expect(onExit.mock.calls.map(call => call[0])).toEqual(['won', 'lost', 'park']);
  });
});
