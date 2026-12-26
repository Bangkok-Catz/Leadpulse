'use client';

// Closing a dialog by tapping outside it, or with Escape, without losing what was typed.
// The panel's fields are remembered as they were when first entered. If one still on screen
// now reads differently, the tap keeps the dialog open and offers to close it anyway. The
// dialog's own Close and Cancel buttons are left alone: those are deliberate.

import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { useToast } from '@/components/ToastProvider';

type FieldElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** A search box finds things; what is typed in it is not something to save. */
const isField = (el: EventTarget | null): el is FieldElement =>
  (el instanceof HTMLInputElement && el.type !== 'search') || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;

const reading = (el: FieldElement) =>
  el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio') ? String(el.checked) : el.value;

/** Open dialogs, oldest first: Escape belongs to the one on top. */
const openDialogs: symbol[] = [];

export function useGuardedClose({ open = true, onClose, locked = false }: {
  open?: boolean;
  onClose?: () => void;
  /** While saving, neither a tap outside nor Escape closes it. */
  locked?: boolean;
}) {
  const { addToast } = useToast();
  const entered = useRef(new Map<FieldElement, string>());

  const hasTyping = useCallback(() => {
    for (const [el, was] of entered.current) {
      if (!el.isConnected) entered.current.delete(el);
      else if (reading(el) !== was) return true;
    }
    return false;
  }, []);

  const dismiss = useCallback(() => {
    if (locked || !onClose) return;
    if (hasTyping()) {
      addToast('Not saved yet, so this stays open.', 'success', { label: 'Close anyway', onClick: onClose });
      return;
    }
    onClose();
  }, [locked, onClose, hasTyping, addToast]);

  const onEscape = useEffectEvent((event: KeyboardEvent, id: symbol) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    if (openDialogs[openDialogs.length - 1] !== id) return;
    event.preventDefault();
    dismiss();
  });

  useEffect(() => {
    if (!open) return;
    const id = Symbol('dialog');
    const fields = entered.current;
    fields.clear();
    openDialogs.push(id);
    const listener = (event: KeyboardEvent) => onEscape(event, id);
    document.addEventListener('keydown', listener);
    return () => {
      document.removeEventListener('keydown', listener);
      openDialogs.splice(openDialogs.indexOf(id), 1);
      fields.clear();
    };
  }, [open]);

  const onFocusCapture = useCallback((event: React.FocusEvent) => {
    if (isField(event.target) && !entered.current.has(event.target)) entered.current.set(event.target, reading(event.target));
  }, []);

  // Typing into a field whose focus was never seen still counts as typing.
  const onInputCapture = useCallback((event: React.FormEvent) => {
    if (isField(event.target) && !entered.current.has(event.target)) entered.current.set(event.target, '\u0000');
  }, []);

  return { dismiss, panelProps: { onFocusCapture, onInputCapture } };
}
