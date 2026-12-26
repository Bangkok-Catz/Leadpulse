import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/crm', () => ({}));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast: vi.fn() }) }));
vi.mock('@/components/CrmProvider', () => ({ useCrm: () => ({ deals: [], refresh: vi.fn(), undoActivity: vi.fn() }) }));

import { LoggedNoteProvider, useLoggedNote, type LoggedTouch } from './LoggedNote';

const touch: LoggedTouch = {
  art: 'dm', name: 'Test Bakery', what: 'Messaged', next: '2026-12-29',
  meetingId: 'm1', rewardMeetingId: null, dealId: 'd1', activityId: null, before: {}, companyId: null, companyBefore: null,
};
function Buttons() {
  const { showLogged, cheer } = useLoggedNote();
  return (
    <>
      <button type="button" onClick={() => showLogged(touch)}>log</button>
      <button type="button" onClick={() => showLogged({ ...touch, name: 'Second Shop' })}>log another</button>
      <button type="button" onClick={() => { cheer('Streak: 3 days'); cheer("Today's run done: 5 touches"); }}>cheer</button>
    </>
  );
}
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const notes = () => screen.queryAllByTestId('logged-note').map(n => n.textContent);

describe('one note after a touch', () => {
  beforeEach(() => { vi.useFakeTimers(); render(<Buttons />, { wrapper: LoggedNoteProvider }); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('puts good news that comes while the log is saving into its note', () => {
    tap('cheer');
    wait(600);
    expect(notes()).toEqual([]);
    tap('log');
    expect(notes()).toEqual(["Test BakeryMessaged · Next 29 DecUndoStreak: 3 days · Today's run done: 5 touches"]);
  });

  it('adds good news that comes just after the note opened', () => {
    tap('log');
    tap('cheer');
    wait(1);
    expect(notes()).toHaveLength(1);
    expect(notes()[0]).toContain('Streak: 3 days');
  });

  it('keeps the news for the log that earned it, not the note before', () => {
    tap('log');
    wait(3000);
    tap('cheer');
    expect(notes()[0]).not.toContain('Streak');
    tap('log another');
    expect(notes()).toEqual([expect.stringMatching(/^Second Shop.*Streak: 3 days/)]);
  });

  it('shows good news by itself when nothing was logged here, with nothing to undo', () => {
    tap('cheer');
    wait(1300);
    expect(notes()).toEqual(["Streak: 3 days · Today's run done: 5 touches"]);
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('closes by itself, and stays while the pointer is on it', () => {
    tap('log');
    fireEvent.pointerEnter(screen.getByTestId('logged-note'));
    wait(20000);
    expect(notes()).toHaveLength(1);
    fireEvent.pointerLeave(screen.getByTestId('logged-note'));
    wait(8100);
    expect(notes()).toEqual([]);
  });
});
