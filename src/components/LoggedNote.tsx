'use client';

// ─── One note after a touch ───
// Every log ends in the same note at the bottom: who, what was logged, the next date, Undo.
// What used to pop up as messages of its own (a streak, a gift idea, a date that did not save)
// is a line in it. A one-tap log also offers other dates; a form has already asked.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import * as crm from '@/lib/crm';
import { undoTouch, type GiftIdea, type SavedTouch } from '@/lib/undo-touch';
import Drawing, { type DrawingName } from '@/components/art/Drawing';
import { DayFace, Tile, shortDate } from '@/components/art/Tile';
import { useCrm } from '@/components/CrmProvider';
import { useToast } from '@/components/ToastProvider';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-lavender';

/** Said when the touch saved and the deal's date did not. */
export const DATE_NOT_SAVED = 'Its next date did not save. Open the deal to set it.';

export interface LoggedTouch extends SavedTouch {
  art: DrawingName;
  name: string;
  /** "Messaged", "Touch 2 · Called", "Sample sent" */
  what: string;
  /** the follow-up now on the deal; null = none; left out when the log sets none */
  next?: string | null;
  /** said before the date, "Next" when left out */
  nextWord?: string;
  /** the dates offered after a one-tap log (null = none) */
  dates?: readonly (string | null)[];
  idea?: GiftIdea | null;
  /** what did not save, although the touch did */
  problem?: string | null;
}

interface LoggedNoteContextType {
  /** Shows the note. It replaces the one before. */
  showLogged: (touch: LoggedTouch) => void;
  /** A line of good news ("Streak: 3 days"). It joins the note of the log that earned it. */
  cheer: (line: string) => void;
}

const LoggedNoteContext = createContext<LoggedNoteContextType>({ showLogged: () => {}, cheer: () => {} });
export const useLoggedNote = () => useContext(LoggedNoteContext);

interface Note { id: number; touch: LoggedTouch | null; cheers: string[]; ideaSaved: boolean }

/** Good news arrives while its log is still saving: it waits this long for the note. */
const CHEER_WAIT = 1200;
const errorText = (err: unknown) => (err instanceof Error ? err.message : 'unknown error');

export function LoggedNoteProvider({ children }: { children: ReactNode }) {
  const { deals, refresh, undoActivity } = useCrm();
  const { addToast } = useToast();
  const [note, setNote] = useState<Note | null>(null);
  const [working, setWorking] = useState(false);
  const count = useRef(0);
  const openedAt = useRef(0);
  const waiting = useRef<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const showLogged = useCallback((touch: LoggedTouch) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    openedAt.current = Date.now();
    const id = ++count.current;
    const cheers = waiting.current.splice(0);
    setNote({ id, touch, cheers, ideaSaved: false });
  }, []);

  const cheer = useCallback((line: string) => {
    waiting.current.push(line);
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      const id = ++count.current;
      const cheers = waiting.current.splice(0);
      setNote(open => (open ? { ...open, cheers: [...open.cheers, ...cheers] } : { id, touch: null, cheers, ideaSaved: false }));
    }, Date.now() - openedAt.current < CHEER_WAIT ? 0 : CHEER_WAIT);
  }, []);

  const close = useCallback(() => setNote(null), []);
  const change = (id: number, patch: Partial<Note>) => setNote(open => (open?.id === id ? { ...open, ...patch } : open));

  const chooseDate = async (date: string | null) => {
    if (!note?.touch?.dealId || note.touch.next === date || working) return;
    const { id, touch } = note;
    setWorking(true);
    try {
      const deal = deals.find(d => d.id === touch.dealId);
      if (deal) await crm.updateDealIfUnchanged(deal.id, deal.updated_at, { followup_date: date });
      else await crm.updateDeal(touch.dealId!, { followup_date: date });
      await refresh();
      change(id, { touch: { ...touch, next: date } });
    } catch (err) {
      addToast(`Could not change the date: ${errorText(err)}`, 'error');
    } finally {
      setWorking(false);
    }
  };

  const saveIdea = async () => {
    if (!note?.touch?.idea || note.ideaSaved || working) return;
    const { id, touch } = note;
    setWorking(true);
    try {
      const rewardMeetingId = await touch.idea!.save();
      change(id, { ideaSaved: true, touch: { ...touch, rewardMeetingId } });
    } catch (err) {
      addToast(`Could not save it: ${errorText(err)}`, 'error');
    } finally {
      setWorking(false);
    }
  };

  const undo = async () => {
    const touch = note?.touch;
    if (!touch || working) return;
    close();
    try {
      await undoTouch(touch, undoActivity);
      addToast('Undone');
    } catch (err) {
      addToast(`Could not undo: ${errorText(err)}`, 'error');
    }
    await refresh();
  };

  const value = useMemo(() => ({ showLogged, cheer }), [showLogged, cheer]);
  return (
    <LoggedNoteContext.Provider value={value}>
      {children}
      {note && <NoteCard key={note.id} note={note} working={working} onDate={chooseDate} onIdea={saveIdea} onUndo={undo} onClose={close} />}
    </LoggedNoteContext.Provider>
  );
}

function NoteCard({ note, working, onDate, onIdea, onUndo, onClose }: {
  note: Note;
  working: boolean;
  onDate: (date: string | null) => void;
  onIdea: () => void;
  onUndo: () => void;
  onClose: () => void;
}) {
  const { touch, cheers, ideaSaved } = note;
  const [hold, setHold] = useState(false);
  const stay = !touch ? 3500 : touch.idea && !ideaSaved ? 15000 : 8000;
  useEffect(() => {
    if (hold || working) return;
    const timer = setTimeout(onClose, stay);
    return () => clearTimeout(timer);
  }, [note, hold, working, stay, onClose]);

  const next = touch?.next === undefined ? null : touch.next ? `${touch.nextWord ?? 'Next'} ${shortDate(touch.next)}` : 'No next date';
  const action = clsx('-mr-1 min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-clay-ink underline decoration-clay-hairline underline-offset-4 hover:decoration-clay-ink disabled:opacity-50', focusRing);
  const line = 'mt-2 border-t border-clay-hairline pt-2';

  return (
    <div
      role="status"
      data-testid="logged-note"
      onPointerEnter={() => setHold(true)}
      onPointerLeave={() => setHold(false)}
      // Only a keyboard holds it open: a tap leaves its button focused on some phones.
      onFocusCapture={event => setHold(event.target.matches(':focus-visible'))}
      onBlurCapture={() => setHold(false)}
      className="lp-drop-in fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] left-1/2 z-[80] w-[min(400px,calc(100%-24px))] -translate-x-1/2 rounded-3xl border border-clay-hairline bg-white px-4 py-3 text-clay-ink shadow-2xl lg:bottom-4 dark:bg-clay-card"
    >
      {touch && (
        <div className="flex items-center gap-3">
          <Drawing name={touch.art} className="h-6 w-6" />
          <p className="min-w-0 flex-1 leading-snug">
            <b className="block truncate text-[15px] font-semibold">{touch.name}</b>
            <span className="text-[13px] text-clay-muted">{touch.what}{next && <> · <span className="whitespace-nowrap">{next}</span></>}</span>
          </p>
          <button type="button" onClick={onUndo} disabled={working} className={action}>Undo</button>
        </div>
      )}
      {touch?.problem && <p className="mt-1 text-[13px] text-clay-error">{touch.problem}</p>}
      {touch?.dates && touch.next !== undefined && (
        <div role="group" aria-label="Next follow-up" className="mt-1 grid grid-cols-3 gap-2">
          {touch.dates.map(date => date === null ? (
            <Tile key="none" small on={touch.next === null} label="None, no follow-up date" onClick={() => onDate(null)}><Drawing name="none" className="h-5 w-5" />None</Tile>
          ) : (
            <Tile key={date} small on={touch.next === date} label={shortDate(date)} onClick={() => onDate(date)}><DayFace date={date} /></Tile>
          ))}
        </div>
      )}
      {touch?.idea && (
        <div className={clsx(line, 'flex items-center gap-3')}>
          <Drawing name="gift" className="mx-0.5 h-5 w-5" />
          <p className="min-w-0 flex-1 text-[13px] leading-snug">{ideaSaved ? touch.idea.label : `Idea: ${touch.idea.label}`}</p>
          {ideaSaved
            ? <span className="shrink-0 text-[13px] text-clay-muted">Saved</span>
            : <button type="button" onClick={onIdea} disabled={working} className={action}>I did it</button>}
        </div>
      )}
      {cheers.length > 0 && <p className={clsx('text-[13px] font-semibold', touch && line)}>{cheers.join(' · ')}</p>}
    </div>
  );
}
