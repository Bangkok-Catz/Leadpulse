import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Company, Contact, Deal } from '@/types/crm';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/crm', () => ({ updateCompany: vi.fn() }));
const addToast = vi.hoisted(() => vi.fn());
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast }) }));
const crm = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/components/CrmProvider', () => ({ useCrm: () => crm.value }));
vi.mock('@/components/NewDealModal', () => ({
  default: ({ isOpen, companyId, onAdd }: { isOpen: boolean; companyId?: string; onAdd: (query: string) => void }) =>
    isOpen ? <><div data-testid="new-deal">{companyId ?? 'who?'}</div><button onClick={() => onAdd('Brand New Bakery')}>Add from the deal</button></> : null,
}));

import { FindOrAddProvider } from './FindOrAdd';
import { useFind } from './find-context';

const companies = [
  { id: 'c1', name: 'Test Crumb Bakery', last_contact_date: '2026-12-20' },
  { id: 'c2', name: 'Second Test Cafe', website: 'https://second.example', last_contact_date: '2026-12-24' },
] as Company[];
const deals = [{ id: 'd1', company_id: 'c1', client: 'Test Crumb Bakery', product: 'Butter', stage: 'contacted', workflow_action: 'reply', followup_date: null, updated_at: '' }] as unknown as Deal[];
const contacts = [{ id: 'p1', name: 'Nok Example', company_id: 'c1', identity_quality: 'named' }] as Contact[];

beforeEach(() => {
  vi.clearAllMocks();
  crm.value = {
    companies, deals, contacts, addMeeting: vi.fn(), createDeal: vi.fn(), refresh: vi.fn(), logActivity: vi.fn(), undoActivity: vi.fn(),
    createCompany: vi.fn(async (company: Partial<Company>) => ({ id: 'new', ...company })), createContact: vi.fn(async () => {}),
  };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Sidebar() {
  const { openFind, openDeal } = useFind();
  return <><button onClick={openFind}>Sidebar find</button><button onClick={() => openDeal()}>New deal</button></>;
}
const open = () => {
  render(<FindOrAddProvider><Sidebar /></FindOrAddProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'Find or add' }));
};
const type = (value: string) => fireEvent.change(screen.getByLabelText('Name, phone or email'), { target: { value } });
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('find or add', () => {
  it('opens from the + button, the sidebar and ⌘K', async () => {
    open();
    expect(document.activeElement).toBe(screen.getByLabelText('Name, phone or email'));
    tap('Close');
    await waitFor(() => expect(screen.queryByLabelText('Name, phone or email')).toBeNull());
    tap('Sidebar find');
    expect(screen.getByLabelText('Name, phone or email')).toBeTruthy();
    tap('Close');
    await waitFor(() => expect(screen.queryByLabelText('Name, phone or email')).toBeNull());
    fireEvent.keyDown(document, { key: 'k', metaKey: true });
    expect(screen.getByLabelText('Name, phone or email')).toBeTruthy();
  });

  it('does not open over a form that is already open', () => {
    render(<FindOrAddProvider><div role="dialog" aria-modal="true">A form with typing in it</div></FindOrAddProvider>);
    fireEvent.keyDown(document, { key: 'k', metaKey: true });
    expect(screen.queryByLabelText('Name, phone or email')).toBeNull();
  });

  it('logs for someone found by name, with them already picked', async () => {
    open();
    type('nok');
    tap('Log for Test Crumb Bakery');
    expect(await screen.findByRole('button', { name: 'Test Crumb Bakery, Nok Example. Change' })).toBeTruthy();
  });

  it('opens the account, and the deal it already has', () => {
    open();
    type('crumb');
    tap('Open the deal with Test Crumb Bakery');
    expect(router.push).toHaveBeenCalledWith('/deals?deal=d1');
    tap('Sidebar find');
    type('crumb');
    tap('Open Test Crumb Bakery');
    expect(router.push).toHaveBeenLastCalledWith('/companies?company=c1');
  });

  it('starts a deal for an account that has none', () => {
    open();
    type('second');
    tap('Start a deal with Second Test Cafe');
    expect(screen.getByTestId('new-deal').textContent).toBe('c2');
  });

  it('opens the new deal form from a page, and comes back to it after adding the account', async () => {
    render(<FindOrAddProvider><Sidebar /></FindOrAddProvider>);
    tap('New deal');
    expect(screen.getByTestId('new-deal').textContent).toBe('who?');
    tap('Add from the deal');
    expect((screen.getByLabelText('Account name') as HTMLInputElement).value).toBe('Brand New Bakery');
    tap('Add and start a deal');
    await waitFor(() => expect(screen.getByTestId('new-deal').textContent).toBe('new'));
  });

  it('closes on a tap outside after a search, since nothing would be lost', async () => {
    open();
    fireEvent.focus(screen.getByLabelText('Name, phone or email'));
    type('crumb');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByLabelText('Name, phone or email')).toBeNull());
    expect(addToast).not.toHaveBeenCalled();
  });

  it('adds a new name and goes on to its deal', async () => {
    open();
    type('Brand New Place');
    tap('Add Brand New Place');
    expect((screen.getByLabelText('Account name') as HTMLInputElement).value).toBe('Brand New Place');
    tap('Add and start a deal');
    await waitFor(() => expect(screen.getByTestId('new-deal').textContent).toBe('new'));
    expect((crm.value.createCompany as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({ name: 'Brand New Place', status: 'prospect', acquisition_source: null });
  });

  it('reads a pasted link, and keeps the phone it finds as a way to reach them', async () => {
    const lead = { name: 'From The Page', description: null, website: 'https://page.example', email: null, phone: '021234567', line: null, instagram: null, facebook: null, address: null, logoUrl: null };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ lead }) })));
    open();
    type('https://page.example');
    tap('Add from this link');
    await waitFor(() => expect((screen.getByLabelText('Account name') as HTMLInputElement).value).toBe('From The Page'));
    tap('Add only');
    await waitFor(() => expect(addToast).toHaveBeenCalledWith('From The Page added'));
    expect(crm.value.createContact).toHaveBeenCalledWith(expect.objectContaining({ company_id: 'new', phone: '021234567', identity_quality: 'company_route' }));
  });

  it('shows the account a pasted link already belongs to instead of adding it twice', () => {
    open();
    type('https://www.second.example/menu');
    expect(screen.getByRole('button', { name: 'Open Second Test Cafe' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add from this link' })).toBeNull();
  });

  it('saves where you talk, the handle and where they came from', async () => {
    open();
    type('Brand New Place');
    tap('Add Brand New Place');
    tap('Instagram');
    fireEvent.change(screen.getByLabelText('Instagram name'), { target: { value: '@brandnewtest' } });
    fireEvent.change(screen.getByLabelText('Where they came from'), { target: { value: 'referral' } });
    tap('Add only');
    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Brand New Place added'));
    expect((crm.value.createCompany as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatchObject({ main_channel: 'instagram', acquisition_source: 'referral' });
    expect(crm.value.createContact).toHaveBeenCalledWith(expect.objectContaining({ instagram: 'brandnewtest', identity_quality: 'company_route', notes: null }));
  });

  it('shows only the accounts on an app, and carries it into adding one', () => {
    open();
    tap('WhatsApp');
    expect(screen.getByText('No one on WhatsApp yet.')).toBeTruthy();
    type('Brand New Place');
    tap('Add Brand New Place');
    expect(screen.getByRole('button', { name: 'WhatsApp' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the form when adding fails', async () => {
    crm.value.createCompany = vi.fn().mockRejectedValue(new Error('no connection'));
    open();
    type('Brand New Place');
    tap('Add Brand New Place');
    tap('Add only');
    expect((await screen.findByRole('alert')).textContent).toBe('Could not add it. no connection');
    expect((screen.getByLabelText('Account name') as HTMLInputElement).value).toBe('Brand New Place');
  });
});
