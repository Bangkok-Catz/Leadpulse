import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Company, Contact, Deal } from '@/types/crm';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const updateCompany = vi.hoisted(() => vi.fn());
vi.mock('@/lib/crm', () => ({ updateCompany }));
const addToast = vi.hoisted(() => vi.fn());
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast }) }));
const crm = vi.hoisted(() => ({ value: {} as { createDeal: Mock; undoActivity: Mock } & Record<string, unknown> }));
vi.mock('@/components/CrmProvider', () => ({ useCrm: () => crm.value }));
vi.mock('@/utils/deal-board', async original => ({ ...(await original<object>()), localDateKey: () => '2026-12-26' }));

import NewDealModal from './NewDealModal';

const companies = [
  { id: 'c1', name: 'Test Crumb Bakery', last_contact_date: null, acquisition_source: 'outbound', acquisition_campaign: null },
  { id: 'c2', name: 'Second Test Cafe', last_contact_date: '2026-12-24' },
] as Company[];
const contacts = [{ id: 'p1', name: 'Nok Example', company_id: 'c1', identity_quality: 'named' }] as Contact[];
const deals = [{ id: 'd2', company_id: 'c2', client: 'Second Test Cafe', product: 'Butter', stage: 'contacted', workflow_action: 'reply', followup_date: null, updated_at: '' }] as unknown as Deal[];

const onClose = vi.fn();
const onAdd = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  crm.value = { companies, contacts, deals, createDeal: vi.fn(async () => 'activity-1'), undoActivity: vi.fn(async () => true) };
});
afterEach(cleanup);

const open = (companyId?: string) => render(<NewDealModal isOpen onClose={onClose} onAdd={onAdd} companyId={companyId} />);
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const saved = async () => {
  await waitFor(() => expect(crm.value.createDeal).toHaveBeenCalledTimes(1));
  return crm.value.createDeal.mock.calls[0][0];
};

describe('new deal', () => {
  it('is one tap once the account is known', async () => {
    open('c1');
    tap('Start deal');
    expect(await saved()).toMatchObject({
      company_id: 'c1', contact_ids: ['p1'], product: 'Butter', next_action: 'Send the first message', followup_date: '2026-12-26',
      workflow_action: 'outreach', stage: 'research', priority: 'medium', value: null,
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(updateCompany).not.toHaveBeenCalled();
    expect(addToast.mock.calls[0][0]).toBe('Deal started · Test Crumb Bakery');
    addToast.mock.calls[0][2].onClick();
    await waitFor(() => expect(crm.value.undoActivity).toHaveBeenCalledWith('activity-1'));
  });

  it('asks where you talk until the account has an answer, and saves it there', async () => {
    open('c1');
    tap('LINE');
    expect((screen.getByLabelText('Next step') as HTMLInputElement).value).toBe('Send the first message on LINE');
    tap('Start deal');
    await saved();
    expect(updateCompany).toHaveBeenCalledWith('c1', { main_channel: 'line' });
  });

  it('does not ask again once it is set', () => {
    crm.value.companies = companies.map(c => ({ ...c, main_channel: 'email' }));
    open('c1');
    expect(screen.queryByRole('group', { name: 'Main channel' })).toBeNull();
    expect((screen.getByLabelText('Next step') as HTMLInputElement).value).toBe('Send the first email');
  });

  it('asks who first when opened without an account', async () => {
    open();
    expect(screen.queryByRole('button', { name: 'Start deal' })).toBeNull();
    type('Name, phone or email', 'crumb');
    tap('New deal with Test Crumb Bakery');
    tap('Start deal');
    expect((await saved()).company_id).toBe('c1');
  });

  it('adds a place that is not in LeadPulse yet', () => {
    open();
    type('Name, phone or email', 'Brand New Bakery');
    tap('Add Brand New Bakery');
    expect(onAdd).toHaveBeenCalledWith('Brand New Bakery');
  });

  it('says when they already have an open deal, and opens it', () => {
    open('c2');
    expect(screen.getByRole('status').textContent).toContain('Already open: Butter');
    tap('Open it');
    expect(router.push).toHaveBeenCalledWith('/deals?deal=d2');
    expect(onClose).toHaveBeenCalled();
  });

  it('saves the product, step and date picked', async () => {
    open('c1');
    tap('Other');
    type('Which product?', 'Gelato');
    type('Next step', 'Bring a tasting box');
    tap('29 Dec');
    tap('Start deal');
    expect(await saved()).toMatchObject({ product: 'Gelato', title: 'Gelato · Test Crumb Bakery', next_action: 'Bring a tasting box', followup_date: '2026-12-29' });
  });

  it('does not save a pick with no date in it', async () => {
    open('c1');
    tap('Pick a date');
    tap('Start deal');
    expect(screen.getByRole('alert').textContent).toBe('Pick a date, or choose None.');
    tap('No date');
    tap('Start deal');
    expect((await saved()).followup_date).toBeNull();
  });

  it('keeps the rest behind More', async () => {
    open('c1');
    expect(screen.queryByLabelText('Value in baht')).toBeNull();
    tap('More');
    type('Value in baht', '50,000');
    tap('High');
    type('One question for the draft', 'Which butter do they use now?');
    tap('Testing');
    expect((screen.getByLabelText('Next step') as HTMLInputElement).value).toBe('Ask how the test went');
    expect(screen.queryByRole('button', { name: 'No date' })).toBeNull();
    tap('Start deal');
    expect(await saved()).toMatchObject({
      value: 50000, priority: 'high', draft_primary_ask: 'Which butter do they use now?', workflow_action: 'testing', stage: 'negotiation', followup_date: '2027-01-02',
    });
  });

  it('asks whether a sample was sent or received', async () => {
    open('c1');
    tap('More');
    tap('Sample');
    tap('Start deal');
    expect(screen.getByRole('alert').textContent).toBe('Was the sample sent, or received?');
    expect(crm.value.createDeal).not.toHaveBeenCalled();
  });

  it('saves a changed source on the account, not on the deal', async () => {
    open('c1');
    tap('More');
    expect((screen.getByLabelText('Where they came from') as HTMLSelectElement).value).toBe('outbound');
    type('Where they came from', 'meta_ad');
    type('Campaign or ad', ' Oct promo ');
    tap('Start deal');
    const deal = await saved();
    expect(updateCompany).toHaveBeenCalledWith('c1', { acquisition_source: 'meta_ad', acquisition_campaign: 'Oct promo' });
    expect(Object.keys(deal).filter(key => key.includes('source') || key.includes('campaign'))).toEqual([]);
  });

  it('starts one deal when tapped twice, and can be tried again after a failure', async () => {
    crm.value.createDeal = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('activity-2');
    open('c1');
    const form = screen.getByRole('form', { name: 'New deal · Test Crumb Bakery' });
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect((await screen.findByRole('alert')).textContent).toBe('Could not start it. offline');
    expect(crm.value.createDeal).toHaveBeenCalledTimes(1);
    tap('Start deal');
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(crm.value.createDeal).toHaveBeenCalledTimes(2);
  });
});
