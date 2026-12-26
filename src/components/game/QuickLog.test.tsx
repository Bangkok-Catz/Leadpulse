import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  crm: { softDelete: vi.fn().mockResolvedValue(undefined), updateCompany: vi.fn().mockResolvedValue({}), updateDeal: vi.fn(), updateDealIfUnchanged: vi.fn() },
  addMeeting: vi.fn().mockResolvedValue({ id: 'touch-1' }),
  refresh: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/crm', () => mocks.crm);
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: vi.fn() }) }));
vi.mock('@/components/CrmProvider', () => ({
  useCrm: () => ({
    addMeeting: mocks.addMeeting, refresh: mocks.refresh, logActivity: vi.fn(), undoActivity: vi.fn(), deals: [],
    companies: [{ id: 'c1', name: 'Test Bakery', last_contact_date: '2026-11-02' }],
  }),
}));

import { LoggedNoteProvider } from '@/components/LoggedNote';
import { useQuickLog, type QuickTarget } from './QuickLog';

function Row({ target }: { target: QuickTarget }) {
  const { log } = useQuickLog('2026-12-26');
  return <button type="button" onClick={() => void log(target, 'dm')}>Messaged</button>;
}

describe('Undo of a one-tap check-in', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  const checkIn = (save = vi.fn().mockResolvedValue('reward-1')) => {
    render(<LoggedNoteProvider><Row target={{
      key: 'k', name: 'Test Bakery', companyId: 'c1',
      after: async () => ({ companyBefore: { next_touch_due: '2026-12-01', last_human_touch: '2026-11-02' }, idea: { label: 'Voice note', save } }),
    }} /></LoggedNoteProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Messaged' }));
    return save;
  };

  it('takes back the touch, the gift and every date it moved', async () => {
    checkIn();
    fireEvent.click(await screen.findByRole('button', { name: 'I did it' }));
    await screen.findByText('Saved');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Undo' })); });
    await waitFor(() => expect(mocks.crm.updateCompany).toHaveBeenCalled());
    expect(mocks.crm.softDelete.mock.calls).toEqual([['meetings', 'touch-1'], ['meetings', 'reward-1']]);
    expect(mocks.crm.updateCompany).toHaveBeenCalledWith('c1', {
      last_contact_date: '2026-11-02', next_touch_due: '2026-12-01', last_human_touch: '2026-11-02',
    });
  });

  it('leaves the gift unrecorded unless Pat says it was done', async () => {
    const save = checkIn();
    expect((await screen.findByTestId('logged-note')).textContent).toContain('Idea: Voice note');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Undo' })); });
    expect(save).not.toHaveBeenCalled();
    expect(mocks.crm.softDelete.mock.calls).toEqual([['meetings', 'touch-1']]);
  });
});
