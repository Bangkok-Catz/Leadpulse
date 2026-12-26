import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const addToast = vi.hoisted(() => vi.fn());
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast }) }));

import { useGuardedClose } from './useGuardedClose';

function Dialog({ name, onClose, locked, saved }: { name: string; onClose: () => void; locked?: boolean; saved?: boolean }) {
  const { dismiss, panelProps } = useGuardedClose({ onClose, locked });
  return (
    <>
      <button onClick={dismiss}>outside {name}</button>
      <div {...panelProps}>{!saved && <input aria-label={name} defaultValue="Old" />}</div>
    </>
  );
}

const type = (name: string, value: string) => {
  const field = screen.getByLabelText(name);
  field.focus();
  fireEvent.input(field, { target: { value } });
};
const outside = (name: string) => fireEvent.click(screen.getByRole('button', { name: `outside ${name}` }));
const escape = () => fireEvent.keyDown(document, { key: 'Escape' });

describe('useGuardedClose', () => {
  afterEach(() => { cleanup(); addToast.mockReset(); });

  it('closes on a tap outside or Escape when nothing was typed', () => {
    const onClose = vi.fn();
    render(<Dialog name="note" onClose={onClose} />);
    screen.getByLabelText('note').focus();
    outside('note');
    escape();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('stays open once something was typed, and offers to close anyway', () => {
    const onClose = vi.fn();
    render(<Dialog name="note" onClose={onClose} />);
    type('note', 'Met the owner');
    outside('note');
    escape();
    expect(onClose).not.toHaveBeenCalled();
    expect(addToast).toHaveBeenCalledTimes(2);
    addToast.mock.calls[0][2].onClick();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes again when the typing was put back or its field was saved away', () => {
    const onClose = vi.fn();
    const { rerender } = render(<Dialog name="note" onClose={onClose} />);
    type('note', 'New');
    type('note', 'Old');
    outside('note');
    expect(onClose).toHaveBeenCalledTimes(1);
    type('note', 'New');
    rerender(<Dialog name="note" onClose={onClose} saved />);
    outside('note');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('gives Escape to the dialog on top only', () => {
    const under = vi.fn();
    const over = vi.fn();
    const { unmount } = render(<Dialog name="under" onClose={under} />);
    const top = render(<Dialog name="over" onClose={over} />);
    escape();
    expect(over).toHaveBeenCalledTimes(1);
    expect(under).not.toHaveBeenCalled();
    top.unmount();
    escape();
    expect(under).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('does nothing while saving', () => {
    const onClose = vi.fn();
    render(<Dialog name="note" onClose={onClose} locked />);
    outside('note');
    escape();
    expect(onClose).not.toHaveBeenCalled();
  });
});
