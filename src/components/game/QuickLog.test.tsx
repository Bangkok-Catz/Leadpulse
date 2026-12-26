import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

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

import { useQuickLog } from './QuickLog';

describe('Undo of a one-tap check-in', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('takes back the touch, the reward idea and every date it moved', async () => {
    const { result } = renderHook(() => useQuickLog('2026-12-26'));
    await act(() => result.current.log({
      key: 'k', name: 'Test Bakery', companyId: 'c1',
      after: async () => ({ companyBefore: { next_touch_due: '2026-12-01', last_human_touch: '2026-11-02' }, rewardMeetingId: 'reward-1' }),
    }, 'dm'));
    await act(() => result.current.undo());
    expect(mocks.crm.softDelete.mock.calls).toEqual([['meetings', 'touch-1'], ['meetings', 'reward-1']]);
    expect(mocks.crm.updateCompany).toHaveBeenCalledWith('c1', {
      last_contact_date: '2026-11-02', next_touch_due: '2026-12-01', last_human_touch: '2026-11-02',
    });
  });
});
