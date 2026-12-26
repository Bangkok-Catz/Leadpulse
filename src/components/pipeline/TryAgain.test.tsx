import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Company, Contact, Deal, Meeting } from '@/types/crm';

const crmMocks = vi.hoisted(() => ({ updateDealIfUnchanged: vi.fn(), getCompanyFits: vi.fn() }));
vi.mock('@/lib/crm', () => crmMocks);
const provider = vi.hoisted(() => ({
  deals: [] as Deal[], companies: [] as Company[], contacts: [] as Contact[], meetings: [] as Meeting[],
  refresh: vi.fn(), logActivity: vi.fn(), undoActivity: vi.fn(),
}));
vi.mock('@/components/CrmProvider', () => ({ useCrm: () => provider }));
const addToast = vi.hoisted(() => vi.fn());
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast }) }));
vi.mock('@/components/CompanyLogo', () => ({ default: () => null }));
vi.mock('next/link', () => ({ default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('@/utils/useBusinessDateKey', () => ({ useBusinessDateKey: () => '2026-12-26' }));

import { TryAgainEntry } from './TryAgain';

const NAMES: Record<string, string> = { a: 'Little Oven', b: 'Rice & Rye', c: 'Mango Cafe', d: 'Baan Butter', e: 'No Way In' };
const deal = (id: string) => ({
  id: `d-${id}`, company_id: id, client: NAMES[id], stage: 'contacted', workflow_action: 'reply', followup_date: null, last_outcome: null, buyer_reply: null, contact_ids: [], updated_at: `v-${id}`,
} as unknown as Deal);
const sent = (id: string, date: string) => ({ id: `m-${id}`, deal_id: `d-${id}`, company_id: id, date, type: 'dm', direction: 'outbound', outcome: null, description: 'Sent' } as unknown as Meeting);
const row = (name: string) => within(screen.getByText(name).closest('li')!);

async function openList() {
  render(<TryAgainEntry />);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('Little Oven');
}

describe('Try again', () => {
  beforeEach(() => {
    const ids = Object.keys(NAMES);
    provider.companies = ids.map(id => ({ id, name: NAMES[id], status: 'prospect', address: null, logo_url: null } as unknown as Company));
    provider.contacts = ids.filter(id => id !== 'e').map(id => ({ id: `r-${id}`, company_id: id, name: 'Shop', identity_quality: 'company_route', instagram: `${id}.shop`, line: null, phone: null, email: null } as unknown as Contact));
    provider.deals = ids.map(deal);
    provider.meetings = [sent('a', '2026-09-01'), sent('b', '2026-08-01'), sent('c', '2026-07-01'), sent('d', '2026-06-01'), sent('e', '2026-10-01')];
    provider.refresh = vi.fn().mockResolvedValue(undefined);
    provider.logActivity = vi.fn((entry: { entityId: string }) => `act-${entry.entityId}`);
    provider.undoActivity = vi.fn().mockResolvedValue(true);
    crmMocks.updateDealIfUnchanged = vi.fn().mockResolvedValue({});
    crmMocks.getCompanyFits = vi.fn().mockResolvedValue(new Map());
    addToast.mockReset();
  });
  afterEach(cleanup);

  it('says how many went quiet, and shows nothing when there is nobody to write to', () => {
    const { unmount } = render(<TryAgainEntry />);
    expect(screen.getByTestId('try-again-entry').textContent).toContain('5 leads went quiet');
    unmount();
    provider.meetings = [sent('e', '2026-10-01')]; // only one left, with no contact saved
    render(<TryAgainEntry />);
    expect(screen.queryByTestId('try-again-entry')).toBeNull();
  });

  it('opens straight away from a link, and a reload after closing does not open it again', async () => {
    window.history.replaceState(null, '', '/deals?again=1');
    render(<TryAgainEntry startOpen />);
    await screen.findByText('Little Oven');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(window.location.search).toBe('');
  });

  it('gives one lead its day, and a second tap takes it back', async () => {
    await openList();
    expect(row('Little Oven').getByText('Instagram, 1 try in Sep')).toBeTruthy();
    fireEvent.click(row('Little Oven').getByRole('button', { name: 'Try again: Little Oven' }));
    expect(await row('Little Oven').findByText('Back on Tue 5 Jan')).toBeTruthy();
    expect(crmMocks.updateDealIfUnchanged).toHaveBeenCalledWith('d-a', 'v-a', expect.objectContaining({ followup_date: '2027-01-05', workflow_action: 'reply', next_action: 'Touch 2 of 5 · gentle follow-up' }));
    expect(provider.logActivity).toHaveBeenCalledWith(expect.objectContaining({ entityId: 'd-a', label: 'Try again', undoPayload: expect.objectContaining({ followup_date: null }) }));
    fireEvent.click(row('Little Oven').getByRole('button', { name: 'Added: Little Oven' }));
    expect(await row('Little Oven').findByText('Instagram, 1 try in Sep')).toBeTruthy();
    expect(provider.undoActivity).toHaveBeenCalledWith('act-d-a');
  });

  it('brings everyone back three a day, except one with no contact saved', async () => {
    await openList();
    expect(row('No Way In').getByRole('link', { name: 'Add contact' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bring all back, 3 a day' }));
    expect(await screen.findByRole('button', { name: 'All back from 5 January' })).toBeTruthy();
    expect(crmMocks.updateDealIfUnchanged.mock.calls.map(([id, , patch]) => [id, patch.followup_date])).toEqual([
      ['d-a', '2027-01-05'], ['d-b', '2027-01-05'], ['d-c', '2027-01-05'], ['d-d', '2027-01-06'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(provider.refresh).toHaveBeenCalled());
  });

  it('says which one was not saved and leaves it to try once more', async () => {
    crmMocks.updateDealIfUnchanged = vi.fn((id: string) => (id === 'd-b' ? Promise.reject(new Error('offline')) : Promise.resolve({})));
    await openList();
    fireEvent.click(screen.getByRole('button', { name: 'Bring all back, 3 a day' }));
    expect(await screen.findByRole('button', { name: 'Bring the other 1 back' })).toBeTruthy();
    expect(addToast).toHaveBeenCalledWith('Not saved: Rice & Rye. Try once more.', 'error');
    expect(row('Rice & Rye').getByRole('button', { name: 'Try again: Rice & Rye' })).toBeTruthy();
  });
});
