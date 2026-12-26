import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Deal } from '@/types/crm';
import { shortDate } from '@/components/art/Tile';
import { businessDateKey } from '@/utils/business-time';
import { addDaysToDateKey } from '@/utils/deal-workflow';
import ExitDealModal, { type ExitKind } from './ExitDealModal';

const deal = { id: 'd1', title: 'Butter', client: 'Test Bakery', stage: 'qualified', value: 5000, next_action: 'Call the chef', followup_date: null } as unknown as Deal;
afterEach(cleanup);

const open = (kind: ExitKind, over: Partial<Deal> = {}) => {
  const onConfirm = vi.fn().mockResolvedValue(undefined);
  render(<ExitDealModal deal={{ ...deal, ...over }} kind={kind} onCancel={vi.fn()} onConfirm={onConfirm} />);
  return onConfirm;
};
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const alertText = () => screen.getByRole('alert').textContent;

describe('Won', () => {
  it('records 50,000 as fifty thousand, invoiced', async () => {
    const onConfirm = open('won');
    type('Order value in baht', '50,000');
    tap('Mark won');
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'won', value: 50000, consignment: false, action: { resolution: 'complete', action: null, date: null },
    })));
  });

  it('is won today, whatever day it was expected to close', async () => {
    const onConfirm = open('won', { close_date: '2099-12-31' });
    tap('Mark won');
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ close_date: businessDateKey() })));
  });

  it('asks again instead of dropping an amount it cannot read', () => {
    const onConfirm = open('won');
    type('Order value in baht', '5o,000');
    tap('Mark won');
    expect(alertText()).toBe('Type the amount in numbers, like 50,000.');
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("starts empty and takes the deal's own value only when tapped", async () => {
    const onConfirm = open('won');
    expect((screen.getByLabelText('Order value in baht') as HTMLInputElement).value).toBe('');
    tap("Use the deal's ฿5,000");
    tap('Mark won');
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ value: 5000 })));
  });

  it('needs to know what goods left on consignment are worth', async () => {
    const onConfirm = open('won');
    tap('Consignment');
    expect(screen.getByText('Out until they report what sold.')).toBeTruthy();
    tap('Mark won');
    expect(alertText()).toBe('Type what the goods are worth.');
    type('Order value in baht', '7000');
    tap('Mark won');
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ value: 7000, consignment: true })));
  });

  it('keeps the current step when it is unticked, or replaces it with a new one', async () => {
    const kept = open('won');
    fireEvent.click(screen.getByRole('checkbox', { name: /Call the chef/ }));
    tap('Mark won');
    await waitFor(() => expect(kept).toHaveBeenCalledWith(expect.objectContaining({ action: { resolution: 'keep', action: null, date: null } })));
    cleanup();

    const replaced = open('won');
    tap('More');
    type('Next step', 'Confirm the delivery');
    tap('Mark won');
    await waitFor(() => expect(replaced).toHaveBeenCalledWith(expect.objectContaining({ action: { resolution: 'replace', action: 'Confirm the delivery', date: null } })));
  });

  it('stays open and says so when saving fails', async () => {
    const onConfirm = open('won');
    onConfirm.mockRejectedValueOnce(new Error('Add an account to this deal first.'));
    tap('Mark won');
    expect((await screen.findByRole('alert')).textContent).toBe('Could not save. Add an account to this deal first.');
    tap('Mark won');
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(2));
  });
});

describe('Lost and Park', () => {
  it('needs a reason for a lost deal', async () => {
    const onConfirm = open('lost');
    tap('Mark lost');
    expect(alertText()).toBe('Pick a reason.');
    tap('Price');
    tap('Mark lost');
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'lost', lost_reason: 'price', consignment: false, action: null })));
  });

  it('needs a day to come back and a why for a parked deal', async () => {
    const onConfirm = open('park');
    tap('Park deal');
    expect(alertText()).toBe('Pick when to come back to it.');
    const inAMonth = addDaysToDateKey(businessDateKey(), 30);
    tap(shortDate(inAMonth));
    tap('Park deal');
    expect(alertText()).toBe('Add a short why.');
    type('Why', 'Budget freeze');
    tap('Park deal');
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'park', followup_date: inAMonth, park_reason: 'Budget freeze' })));
  });
});
