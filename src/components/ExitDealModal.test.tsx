import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Deal } from '@/types/crm';
import ExitDealModal from './ExitDealModal';

const deal = { id: 'd1', title: 'Butter', client: 'Test Bakery', stage: 'qualified', next_action: null, followup_date: null } as unknown as Deal;

describe('ExitDealModal order value', () => {
  afterEach(cleanup);

  const save = () => fireEvent.click(screen.getAllByRole('button').filter(b => /mark won|save|confirm/i.test(b.textContent ?? '')).pop()!);

  it('records 50,000 as fifty thousand', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<ExitDealModal deal={deal} kind="won" onCancel={vi.fn()} onConfirm={onConfirm} />);
    fireEvent.change(screen.getByLabelText(/Order value/), { target: { value: '50,000' } });
    save();
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ kind: 'won', value: 50000 })));
  });

  it('asks again instead of dropping an amount it cannot read', () => {
    const onConfirm = vi.fn();
    render(<ExitDealModal deal={deal} kind="won" onCancel={vi.fn()} onConfirm={onConfirm} />);
    fireEvent.change(screen.getByLabelText(/Order value/), { target: { value: '5o,000' } });
    save();
    expect(screen.getByText('Type the amount in numbers, like 50,000.')).toBeTruthy();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
