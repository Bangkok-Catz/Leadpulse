import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Deal } from '@/types/crm';
import LanePickerSheet from './LanePickerSheet';

const deal = { id: 'd1', client: 'Synthetic Bakery' } as Deal;

describe('moving a deal on a phone', () => {
  afterEach(cleanup);

  it('offers the five lanes and three ways out, in plain words', () => {
    const onPick = vi.fn();
    const onExit = vi.fn();
    render(<LanePickerSheet deal={deal} currentLane="reply" onPick={onPick} onExit={onExit} onClose={vi.fn()} />);

    expect(screen.getAllByRole('button').map(b => b.textContent).filter(Boolean)).toEqual([
      'Outreach', 'Waiting on reply', 'SampleNeeds an address', 'TestingNeeds a sample and a date', 'Follow-upNeeds a date',
      'Won', 'Lost', 'Park',
    ]);
    expect(screen.getByRole('button', { name: 'Waiting on reply' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /^Sample/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Won' }));
    expect(onPick).toHaveBeenCalledWith('sample');
    expect(onExit).toHaveBeenCalledWith('won');
  });
});
