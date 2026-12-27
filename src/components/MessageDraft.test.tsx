import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Company, Contact, Deal } from '@/types/crm';
import MessageDraft from './MessageDraft';

vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: vi.fn() }) }));

afterEach(() => cleanup());

const deal = { id: 'd1', client: 'Crumb House', product: 'Butter', company_id: 'c1', contact_ids: ['p1'], workflow_action: 'outreach', stage: 'research' } as unknown as Deal;
const company = { id: 'c1', name: 'Crumb House', status: 'prospect', industry: 'bakery chain', tags: ['bakery', 'chain'], address: 'Singapore' } as unknown as Company;
const person = { id: 'p1', name: 'Nok Srisuk', company_id: 'c1', email: null, phone: null, identity_quality: 'named' } as unknown as Contact;
const route = { id: 'r1', name: 'Crumb House - public route', company_id: 'c1', email: 'hello@crumb.test', phone: '+65 6000 0000', identity_quality: 'company_route' } as unknown as Contact;

const draftText = () => (screen.getByLabelText('Message draft') as HTMLTextAreaElement).value;
const situation = () => screen.getByLabelText('Situation') as HTMLSelectElement;

describe('MessageDraft', () => {
  it('drafts a first approach to the person, and warns while a blank is left', () => {
    render(<MessageDraft deal={deal} company={company} contacts={[route, person]} onLog={vi.fn()} />);

    expect(screen.getByTestId('message-draft').textContent).toMatch(/Bakery and patisserie:/);
    expect(situation().value).toBe('first_approach');
    expect(draftText().startsWith('Hi Nok, Pat from VG Saveur. We make')).toBe(true);
    expect(screen.getByTestId('draft-blanks').textContent).toMatch(/Fill in the \[blanks\]/);

    fireEvent.change(screen.getByLabelText('Their menu item or recipe'), { target: { value: 'croissants' } });
    expect(draftText()).toContain('I saw your croissants: do customers ask');
    expect(screen.queryByTestId('draft-blanks')).toBeNull();
    // The account's own channels back the Email and Call actions.
    expect(screen.getByRole('link', { name: 'Open an email to hello@crumb.test' }).getAttribute('href')).toMatch(/^mailto:hello@crumb\.test\?subject=/);
    expect(screen.getByRole('link', { name: /^Call/ }).getAttribute('href')).toBe('tel:+6560000000');
  });

  it('starts from what the account makes, and saves a new value to the account', () => {
    const onSaveApplication = vi.fn();
    render(<MessageDraft deal={deal} company={{ ...company, what_they_make: 'kouign-amann' }} contacts={[person]} onLog={vi.fn()} onSaveApplication={onSaveApplication} />);

    expect(draftText()).toContain('I saw your kouign-amann: do customers ask');
    const box = screen.getByLabelText('Their menu item or recipe');
    fireEvent.blur(box);
    expect(onSaveApplication).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: 'brioche' } });
    fireEvent.blur(box);
    expect(onSaveApplication).toHaveBeenCalledWith('brioche');
  });

  it('asks a vegan kitchen what it uses instead of butter', () => {
    render(<MessageDraft deal={deal} company={{ ...company, tags: ['vegan'], what_they_make: 'brownies' }} contacts={[person]} onLog={vi.fn()} />);
    expect(draftText()).toContain('I saw your brownies: what do you use instead of butter?');
    expect(draftText()).not.toMatch(/do customers ask/);
  });

  it('starts on the right nudge once messages have gone unanswered', () => {
    const onLog = vi.fn();
    render(<MessageDraft deal={deal} company={company} contacts={[person]} sendCount={3} onLog={onLog} />);

    expect(situation().value).toBe('nudge');
    expect(draftText()).toMatch(/is it timing, price, or just not something you need\?/);
    fireEvent.click(screen.getByRole('button', { name: 'Sent it, log' }));
    expect(onLog).toHaveBeenLastCalledWith('dm', 'Nudge 3 of 4 sent');

    // Pat can pick another nudge than the count suggests.
    fireEvent.click(screen.getByRole('radio', { name: 'Nudge 4 of 4' }));
    expect(draftText()).toMatch(/I'll leave the VG Saveur dairy-free butter discussion here for now/);
  });

  it('nudges about the test, not a new sample, when a deal stalls after testing', () => {
    const stalled = { ...deal, workflow_action: 'reschedule' } as unknown as Deal;
    render(<MessageDraft deal={stalled} company={company} contacts={[person]} sendCount={2} onLog={vi.fn()} />);

    expect(situation().value).toBe('nudge_test');
    expect(screen.getByRole('radio', { name: 'Nudge 2 of 4' }).getAttribute('aria-checked')).toBe('true');
    expect(draftText()).toMatch(/a good fit for \[recipe tested\] overall/);
    expect(draftText()).not.toMatch(/500g/);
  });

  it('starts in Thai for a Thai account', () => {
    render(<MessageDraft deal={deal} company={{ ...company, address: 'Sukhumvit, Bangkok' }} contacts={[person]} onLog={vi.fn()} />);
    expect(screen.getByRole('radio', { name: 'ไทย' }).getAttribute('aria-checked')).toBe('true');
    expect(draftText().startsWith('สวัสดีครับคุณ Nok')).toBe(true);
  });

  it('keeps an edit until the situation or language changes', () => {
    render(<MessageDraft deal={deal} company={company} contacts={[person]} onLog={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Message draft'), { target: { value: 'My own words' } });
    expect(draftText()).toBe('My own words');
    fireEvent.click(screen.getByRole('radio', { name: 'ไทย' }));
    expect(draftText().startsWith('สวัสดีครับคุณ Nok')).toBe(true);
    fireEvent.change(situation(), { target: { value: 'paid_trial' } });
    expect(draftText()).toMatch(/ออเดอร์ทดลอง \[ขนาด\] ราคา \[ราคา\]/);
    expect(screen.queryByLabelText('Their menu item or recipe')).toBeNull();
  });

  it('answers what they said, and logs which one it was', () => {
    const onLog = vi.fn();
    render(<MessageDraft deal={deal} company={company} contacts={[person]} onLog={onLog} />);
    expect(screen.queryByRole('radiogroup', { name: 'What they said' })).toBeNull();
    fireEvent.change(situation(), { target: { value: 'they_said' } });
    expect(draftText()).toMatch(/^Of course\. What's the main thing to think over/);
    fireEvent.click(screen.getByRole('radio', { name: 'Too expensive' }));
    expect(draftText()).toMatch(/What do you pay per kilo now/);
    fireEvent.click(screen.getByRole('radio', { name: 'ไทย' }));
    expect(draftText()).toMatch(/กิโลละเท่าไร/);
    fireEvent.click(screen.getByRole('button', { name: 'Sent it, log' }));
    expect(onLog).toHaveBeenLastCalledWith('dm', 'Answered "Too expensive"');
  });

  it('does not offer those answers on a condensed milk deal', () => {
    render(<MessageDraft deal={{ ...deal, product: 'Condensed Milk' } as Deal} company={company} contacts={[person]} onLog={vi.fn()} />);
    expect([...situation().options].map(o => o.value)).not.toContain('they_said');
  });

  it('logs as an email when there is an address, otherwise as a DM', () => {
    const onLog = vi.fn();
    const { unmount } = render(<MessageDraft deal={deal} company={company} contacts={[route, person]} onLog={onLog} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sent it, log' }));
    expect(onLog).toHaveBeenLastCalledWith('email', 'First approach message sent');
    unmount();

    render(<MessageDraft deal={deal} company={company} contacts={[person]} onLog={onLog} />);
    expect(screen.queryByRole('link', { name: /email/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sent it, log' }));
    expect(onLog).toHaveBeenLastCalledWith('dm', 'First approach message sent');
  });
});
