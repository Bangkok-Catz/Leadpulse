import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { Deal } from '@/types/crm';

const crmMocks = vi.hoisted(() => ({ updateDealIfUnchanged: vi.fn() }));
vi.mock('@/lib/crm', () => crmMocks);
const provider = vi.hoisted(() => ({ addMeeting: vi.fn(), logActivity: vi.fn(), refresh: vi.fn(), undoActivity: vi.fn(), companies: [], deals: [] }));
vi.mock('@/components/CrmProvider', () => ({ useCrm: () => provider }));
const addToast = vi.hoisted(() => vi.fn());
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast }) }));

import { LoggedNoteProvider } from './LoggedNote';
import QuickReplyBox from './QuickReplyBox';

const deal: Deal = {
  id: 'd1', title: 'Butter · A', stage: 'proposal', product: 'Butter', client: 'Alpha Bakery', company_id: 'co1',
  contact_ids: [], value: null, priority: 'medium', next_action: null, followup_date: null, last_outcome: null,
  buyer_reply: null, nudge_count: 0, workflow_action: 'sample', nudge_stage: null,
  sample_status: null, created_at: '2026-09-01T00:00:00Z', updated_at: '2026-09-01T00:00:00Z',
};

describe('QuickReplyBox', () => {
  beforeEach(() => {
    crmMocks.updateDealIfUnchanged = vi.fn().mockResolvedValue(undefined);
    provider.addMeeting = vi.fn().mockResolvedValue(undefined);
    provider.logActivity = vi.fn();
    provider.refresh = vi.fn().mockResolvedValue(undefined);
    addToast.mockReset();
  });
  afterEach(cleanup);

  const openBox = () => {
    render(<QuickReplyBox deal={deal} />, { wrapper: LoggedNoteProvider });
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'They replied' }));
    return screen.getByRole('textbox') as HTMLTextAreaElement;
  };

  it('cannot save until something is pasted', () => {
    openBox();
    expect((screen.getByRole('button', { name: 'Save reply' }) as HTMLButtonElement).disabled).toBe(true);
    expect(provider.addMeeting).not.toHaveBeenCalled();
  });

  it('logs an inbound interaction and saves the exact words in one step', async () => {
    const box = openBox();
    fireEvent.change(box, { target: { value: 'Please quote 20 kg.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save reply' }));

    expect((await screen.findByTestId('logged-note')).textContent).toContain('Alpha BakeryThey replied · Your move');
    expect(provider.addMeeting).toHaveBeenCalledWith(expect.objectContaining({ deal_id: 'd1', direction: 'inbound', type: 'dm' }));
    expect(crmMocks.updateDealIfUnchanged).toHaveBeenCalledWith('d1', deal.updated_at, { buyer_reply: 'Please quote 20 kg.' });
    expect(provider.logActivity).toHaveBeenCalledWith(expect.objectContaining({ undoPayload: { buyer_reply: null } }));
    // Back to one line, and empty when it is opened again.
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(within(screen.getByTestId('quick-reply-box')).getByRole('status').textContent).toBe('Saved');
    fireEvent.click(screen.getByRole('button', { name: /They replied/ }));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('');
  });

  it('keeps the pasted words and says so when the save fails', async () => {
    crmMocks.updateDealIfUnchanged = vi.fn().mockRejectedValue(new Error('stale'));
    const box = openBox();
    fireEvent.change(box, { target: { value: 'Please quote 20 kg.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save reply' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/Could not save the reply/);
    expect(box.value).toBe('Please quote 20 kg.');
  });
});
