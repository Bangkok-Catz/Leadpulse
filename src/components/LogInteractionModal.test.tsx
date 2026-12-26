import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import type { Company, Contact, Deal } from '@/types/crm';

const crmMocks = vi.hoisted(() => ({
  updateDeal: vi.fn(async () => ({})),
  updateDealIfUnchanged: vi.fn(),
  updateCompany: vi.fn(async () => ({})),
  updateContact: vi.fn(async () => ({})),
  softDelete: vi.fn(async () => {}),
}));
const context = vi.hoisted(() => ({ refresh: vi.fn(async () => {}), logActivity: vi.fn(() => 'activity-1'), undoActivity: vi.fn(async () => true) }));
const addToast = vi.hoisted(() => vi.fn());

vi.mock('@/lib/crm', () => crmMocks);
vi.mock('@/components/CrmProvider', () => ({ useCrm: () => context }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast }) }));

import { LoggedNoteProvider } from './LoggedNote';
import LogInteractionModal from './LogInteractionModal';
import { localDateKey } from '@/utils/deal-board';
import { addDaysToDateKey } from '@/utils/deal-workflow';
import { formatScheduleDate } from '@/utils/deal-schedule';

const today = localDateKey();
const inDays = (days: number) => addDaysToDateKey(today, days);
const pageName = (key: string) => formatScheduleDate(key).replace(/^0/, '').replace(/ \d{4}$/, '');

const deal = {
  id: 'deal-1', title: 'Butter · Alice Bakery', stage: 'contacted', product: 'Butter', client: 'Alice Bakery', company_id: 'company-1',
  contact_ids: [], value: null, priority: 'medium', next_action: 'Send intro email', followup_date: null, last_outcome: null,
  nudge_count: 0, workflow_action: 'reply', nudge_stage: null, sample_status: null,
  created_at: '2026-08-01T00:00:00Z', updated_at: '2026-08-25T10:00:00Z',
} as unknown as Deal;
const company = { id: 'company-1', name: 'Alice Bakery', last_contact_date: '2026-08-20' } as Company;
const other = { id: 'company-2', name: 'Second Test Cafe', last_contact_date: '2026-08-22' } as Company;
const alice = { id: 'contact-1', name: 'Alice Example', company_id: 'company-1', identity_quality: 'named', last_contacted_date: '2026-08-20' } as Contact;

type Props = ComponentProps<typeof LogInteractionModal>;
function open(props: Partial<Props> = {}) {
  const onSave = vi.fn(async () => ({ id: 'meeting-1' })) as unknown as ReturnType<typeof vi.fn> & Props['onSave'];
  const onClose = vi.fn();
  const all: Props = { isOpen: true, onClose, onSave, deals: [deal], contacts: [alice], companies: [company, other], selectedDealId: deal.id, ...props };
  const view = render(<LogInteractionModal {...all} />, { wrapper: LoggedNoteProvider });
  return { onSave: all.onSave as unknown as ReturnType<typeof vi.fn>, onClose, rerender: (next: Partial<Props>) => view.rerender(<LogInteractionModal {...all} {...next} />) };
}
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const pressed = (name: string | RegExp) => screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true';
const patch = () => crmMocks.updateDealIfUnchanged.mock.calls[0]?.[2] as Partial<Deal>;

beforeEach(() => {
  vi.clearAllMocks();
  crmMocks.updateDealIfUnchanged.mockReset().mockResolvedValue({});
});
afterEach(cleanup);

describe('one tap on Log', () => {
  it('opens ready: DM, the likely person and +3 days are picked', async () => {
    const { onSave, onClose } = open();
    expect(pressed('DM')).toBe(true);
    expect(screen.getByRole('button', { name: 'Alice Bakery, Alice Example. Change' })).toBeTruthy();
    expect(pressed(pageName(inDays(3)))).toBe(true);

    tap('Log');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onSave).toHaveBeenCalledOnce();
    expect(onSave.mock.calls[0][0]).toMatchObject({
      description: 'Messaged', type: 'dm', direction: 'outbound', date: today, deal_id: 'deal-1', company_id: 'company-1', contact_ids: ['contact-1'], followup_date: inDays(3),
    });
    expect(crmMocks.updateDealIfUnchanged).toHaveBeenCalledExactlyOnceWith('deal-1', deal.updated_at, { followup_date: inDays(3) });
  });

  it('shows six drawings with one word each, and asks nothing about how it went', () => {
    open();
    const tiles = within(screen.getByRole('group', { name: 'What happened' })).getAllByRole('button');
    expect(tiles.map(tile => tile.textContent)).toEqual(['DM', 'Call', 'Visit', 'Email', 'Sample', 'Reply']);
    expect(screen.queryByText(/outcome|how did it go/i)).toBeNull();
  });

  it('saves once on a double tap', async () => {
    let release: (value: { id: string }) => void = () => {};
    const { onSave, onClose } = open({ onSave: vi.fn(() => new Promise<never>(resolve => { release = resolve as never; })) });
    const button = screen.getByRole('button', { name: 'Log' });
    fireEvent.click(button);
    fireEvent.click(button);
    release({ id: 'meeting-1' });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSave).toHaveBeenCalledOnce();
  });

  it('moves a first message to Waiting on reply', async () => {
    open({ deals: [{ ...deal, workflow_action: 'outreach', stage: 'research' }] });
    tap('Log');
    await waitFor(() => expect(crmMocks.updateDealIfUnchanged).toHaveBeenCalled());
    expect(patch()).toMatchObject({ workflow_action: 'reply', followup_date: inDays(3) });
  });

  it('marks a sample as sent', async () => {
    const { onSave } = open();
    tap('Sample');
    tap('Log');
    await waitFor(() => expect(crmMocks.updateDealIfUnchanged).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: 'sample_sent', description: 'Sample sent' });
    expect(patch()).toMatchObject({ workflow_action: 'sample', sample_status: 'sent', followup_date: inDays(3) });
  });

  it('saves on Cmd/Ctrl+Enter', async () => {
    const { onSave } = open();
    tap('Note');
    fireEvent.keyDown(screen.getByLabelText('Note'), { key: 'Enter', metaKey: true });
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  });

  it('opens on what was just sent, with its note', () => {
    open({ initialChannel: 'email', initialNotes: 'First outreach message sent' });
    expect(pressed('Email')).toBe(true);
    expect((screen.getByLabelText('Note') as HTMLTextAreaElement).value).toBe('First outreach message sent');
  });
});

describe('a reply', () => {
  it('opens a box for their exact words and saves them, leaving the date alone', async () => {
    const { onSave } = open({ deals: [{ ...deal, followup_date: '2026-08-28' }] });
    expect(screen.queryByLabelText('Their exact words')).toBeNull();
    tap('Reply');
    expect(document.activeElement).toBe(screen.getByLabelText('Their exact words'));
    expect(pressed('Keep 28 Aug')).toBe(true);
    fireEvent.change(screen.getByLabelText('Their exact words'), { target: { value: '  Please quote 20 kg.  ' } });
    tap('Log');
    await waitFor(() => expect(crmMocks.updateDealIfUnchanged).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ direction: 'inbound' });
    expect(patch()).toEqual({ buyer_reply: 'Please quote 20 kg.' });
    expect(context.logActivity).toHaveBeenCalledWith(expect.objectContaining({ undoPayload: { buyer_reply: null } }));
  });

  it('says that leaving it empty clears the older reply', () => {
    open({ deals: [{ ...deal, buyer_reply: 'older words' }] });
    tap('Reply');
    expect(screen.getByPlaceholderText(/left empty, the last one is cleared/i)).toBeTruthy();
  });
});

describe('the next date', () => {
  it('keeps a later date already agreed', async () => {
    const { onSave } = open({ deals: [{ ...deal, followup_date: '2099-01-15' }] });
    expect(pressed('Keep 15 Jan')).toBe(true);
    tap('Log');
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(crmMocks.updateDealIfUnchanged).not.toHaveBeenCalled();
  });

  it('takes a picked date, which then shows on its page', async () => {
    open();
    tap('Pick a date');
    fireEvent.change(screen.getByLabelText('Next follow-up date'), { target: { value: '2099-09-22' } });
    expect(pressed('Pick a date, now 22 Sept')).toBe(true);
    tap('Log');
    await waitFor(() => expect(crmMocks.updateDealIfUnchanged).toHaveBeenCalled());
    expect(patch()).toEqual({ followup_date: '2099-09-22' });
  });

  it('clears the date only on None', async () => {
    open({ deals: [{ ...deal, followup_date: '2099-01-15' }] });
    tap('No follow-up date');
    tap('Log');
    await waitFor(() => expect(crmMocks.updateDealIfUnchanged).toHaveBeenCalled());
    expect(patch()).toEqual({ followup_date: null });
  });

  it('keeps Pat\'s pick when the drawing changes', () => {
    open();
    tap(pageName(inDays(7)));
    tap('Reply');
    expect(pressed(pageName(inDays(7)))).toBe(true);
  });

  it('shows no dates when there is no deal to put one on', async () => {
    const { onSave } = open({ deals: [], selectedDealId: undefined, initialCompanyId: 'company-1' });
    expect(screen.queryByRole('group', { name: 'Next follow-up' })).toBeNull();
    tap('Log');
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ company_id: 'company-1', deal_id: null, followup_date: null });
  });
});

describe('who it was with', () => {
  it('finds the open deal by itself when opened from an account', async () => {
    const { onSave } = open({ selectedDealId: undefined, initialCompanyId: 'company-1' });
    tap('Log');
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ deal_id: 'deal-1' });
  });

  it('starts with a search when opened for no one, then goes straight to Log', async () => {
    const { onSave } = open({ selectedDealId: undefined });
    fireEvent.change(screen.getByLabelText('Name, phone or email'), { target: { value: 'second' } });
    fireEvent.keyDown(screen.getByLabelText('Name, phone or email'), { key: 'Enter' });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Log' })));
    tap('Log');
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ company_id: 'company-2', deal_id: null, contact_ids: [] });
  });

  it('drops the person when Pat says no one', async () => {
    const { onSave } = open();
    tap(/Change$/);
    tap('No one');
    tap('Log');
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ contact_ids: [] });
  });

  it('on an account\'s own page, changes the person but not the account', () => {
    open({ lockAccount: true });
    tap(/Change$/);
    expect(screen.getByRole('button', { name: 'Alice Example' })).toBeTruthy();
    expect(screen.queryByLabelText('Name, phone or email')).toBeNull();
  });

  it('lets Pat choose between two open deals', async () => {
    const second = { ...deal, id: 'deal-2', product: 'Condensed milk', workflow_action: 'sample' } as Deal;
    const { onSave } = open({ selectedDealId: undefined, initialCompanyId: 'company-1', deals: [deal, second] });
    tap('Condensed milk · Sample');
    tap('Log');
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ deal_id: 'deal-2', product: 'Condensed milk' });
  });
});

describe('More', () => {
  it('holds the day, the stage and the next step, closed until asked for', async () => {
    const { onSave } = open();
    expect(screen.queryByRole('button', { name: 'Yesterday' })).toBeNull();
    tap('More');
    tap('Yesterday');
    tap('Follow-up');
    expect((screen.getByLabelText('Next step') as HTMLInputElement).value).toBe('Check in on next steps');
    expect(screen.queryByRole('button', { name: 'No follow-up date' })).toBeNull();
    tap('Log');
    await waitFor(() => expect(crmMocks.updateDealIfUnchanged).toHaveBeenCalledOnce());
    expect(onSave.mock.calls[0][0]).toMatchObject({ date: inDays(-1) });
    expect(patch()).toMatchObject({ workflow_action: 'reschedule', followup_date: inDays(14), next_action: 'Check in on next steps' });
  });

  it('never replaces a next step Pat typed', () => {
    open();
    tap('More');
    fireEvent.change(screen.getByLabelText('Next step'), { target: { value: 'My own step' } });
    tap('Follow-up');
    expect((screen.getByLabelText('Next step') as HTMLInputElement).value).toBe('My own step');
  });

  it('drops a chosen lane the new event does not allow', () => {
    open({ deals: [{ ...deal, workflow_action: 'outreach' }] });
    tap('More');
    tap('Follow-up');
    tap('Only a note');
    expect(screen.queryByRole('group', { name: 'Stage' })).toBeNull();
    tap('DM');
    expect(pressed('Waiting on reply')).toBe(true);
  });

  it('saves only a note, and asks for it when it is empty', async () => {
    const { onSave } = open();
    tap('More');
    tap('Only a note');
    tap('Log');
    expect((await screen.findByRole('alert')).textContent).toBe('Write the note first.');
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Closed on Mondays\nAsk in spring' } });
    tap('Log');
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: 'note', direction: 'internal', description: 'Closed on Mondays', summary: 'Ask in spring' });
    expect(crmMocks.updateDealIfUnchanged).not.toHaveBeenCalled();
  });
});

describe('when saving goes wrong', () => {
  it('keeps the form and what was typed when the touch did not save', async () => {
    const { onClose } = open({ onSave: vi.fn().mockRejectedValue(new Error('interaction write failed')) });
    tap('Note');
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Keep me' } });
    tap('Log');
    expect((await screen.findByRole('alert')).textContent).toMatch(/Could not log it\. interaction write failed/);
    expect((screen.getByLabelText('Note') as HTMLTextAreaElement).value).toBe('Keep me');
    expect(onClose).not.toHaveBeenCalled();
    expect(addToast).not.toHaveBeenCalled();
  });

  it('tries only the deal again when the touch is already saved', async () => {
    crmMocks.updateDealIfUnchanged.mockRejectedValueOnce(new Error('network down')).mockResolvedValue({});
    const { onSave, onClose } = open();
    tap('Log');
    expect((await screen.findByRole('alert')).textContent).toMatch(/Logged, but the deal did not update\. network down/);
    expect(onClose).not.toHaveBeenCalled();

    tap('Update the deal again');
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onSave).toHaveBeenCalledOnce();
    expect(crmMocks.updateDealIfUnchanged.mock.calls[1]).toEqual(crmMocks.updateDealIfUnchanged.mock.calls[0]);
  });

  it('keeps what is typed while the data refreshes behind it, and starts fresh for another deal', () => {
    const { rerender } = open();
    tap('Note');
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Half written' } });
    rerender({ deals: [{ ...deal, updated_at: '2026-08-26T10:00:00Z' }] });
    expect((screen.getByLabelText('Note') as HTMLTextAreaElement).value).toBe('Half written');
    rerender({ deals: [{ ...deal, id: 'deal-2' }], selectedDealId: 'deal-2' });
    expect(screen.queryByLabelText('Note')).toBeNull();
  });
});

describe('the note after a log', () => {
  it('says what was logged, and Undo takes back the touch, the deal change and the dates it moved', async () => {
    open({ afterSave: async () => ({ companyBefore: { next_touch_due: '2026-08-30' } }) });
    tap('Log');
    const note = await screen.findByTestId('logged-note');
    expect(note.textContent).toContain(`Alice BakeryMessaged · Next ${pageName(inDays(3))}`);
    // The form has already asked for the date.
    expect(within(note).queryByRole('group', { name: 'Next follow-up' })).toBeNull();

    tap('Undo');
    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Undone'));
    expect(crmMocks.softDelete.mock.calls).toEqual([['meetings', 'meeting-1']]);
    expect(context.undoActivity).toHaveBeenCalledWith('activity-1');
    expect(crmMocks.updateCompany).toHaveBeenCalledWith('company-1', { last_contact_date: '2026-08-20', next_touch_due: '2026-08-30' });
    expect(crmMocks.updateContact).toHaveBeenCalledWith('contact-1', { last_contacted_date: '2026-08-20' });
  });
});
