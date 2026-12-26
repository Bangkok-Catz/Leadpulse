'use client';

// ─── One-tap logging on This week ───
// A step's button says what Pat did ("Sample sent", "Called") and logs it in one tap, the
// way utils/quick-log.ts builds it. Afterwards a short note at the bottom says what was logged,
// with the next follow-up as calendar pages (3 days, a week, none) and Undo.

import { useCallback, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import type { Deal, Meeting } from '@/types/crm';
import * as crm from '@/lib/crm';
import { undoTouch, type AfterLog, type SavedTouch } from '@/lib/undo-touch';
import Drawing, { type DrawingName } from '@/components/art/Drawing';
import DayTile, { Tile, shortDate } from '@/components/art/Tile';
import { useCrm } from '@/components/CrmProvider';
import { useToast } from '@/components/ToastProvider';
import { addDaysToDateKey } from '@/utils/deal-workflow';
import {
  FOLLOWUP_DAYS, QUICK, QUICK_FOLLOWUP_DAYS, SAMPLE_CHECK_DAYS, buildQuickLog, followupPatch, type QuickKind,
} from '@/utils/quick-log';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-lavender';

export interface QuickTarget {
  /** the step's key, so its button can show it is saving */
  key: string;
  name: string;
  deal?: Deal | null;
  companyId?: string | null;
  /** runs once the touch is saved (a check-in moves the account's next date); returns what Undo needs */
  after?: () => Promise<AfterLog | null>;
}

export interface LoggedEntry extends SavedTouch {
  /** changes on every log, so the note restarts its timer */
  id: string;
  name: string;
  kind: QuickKind;
  /** days to the follow-up now on the deal; null = no date; undefined = this log sets none */
  days?: number | null;
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : 'unknown error');

export function useQuickLog(today: string) {
  const { addMeeting, refresh, logActivity, undoActivity, deals, companies } = useCrm();
  const { addToast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<LoggedEntry | null>(null);
  const busyRef = useRef<string | null>(null);
  const dealsRef = useRef(deals);
  useEffect(() => { dealsRef.current = deals; }, [deals]);

  const log = useCallback(async (target: QuickTarget, kind: QuickKind, words?: string) => {
    if (busyRef.current) return;
    let built: ReturnType<typeof buildQuickLog>;
    try {
      built = buildQuickLog({ kind, today, deal: target.deal ?? null, companyId: target.companyId ?? null, words });
    } catch (err) {
      addToast(errorText(err), 'error');
      return;
    }
    busyRef.current = target.key;
    setBusy(target.key);
    let saved: Meeting | void;
    try {
      saved = await addMeeting(built.meeting);
    } catch (err) {
      addToast(`Could not log it: ${errorText(err)}`, 'error');
      busyRef.current = null;
      setBusy(null);
      return;
    }
    // Saving a touch also moves the account's last-contact date, so Undo needs the old one.
    const companyId = built.meeting.company_id ?? null;
    const company = companyId ? companies.find(c => c.id === companyId) : undefined;
    const after = target.after ? await target.after().catch(() => null) : null;
    const companyBefore = company ? { last_contact_date: company.last_contact_date ?? null, ...after?.companyBefore } : after?.companyBefore ?? null;
    let activityId: string | null = null;
    let patched = Object.keys(built.dealPatch).length === 0;
    if (target.deal && !patched) {
      try {
        await crm.updateDealIfUnchanged(target.deal.id, target.deal.updated_at, built.dealPatch);
        activityId = logActivity({
          type: 'edit', entity: 'deal', entityId: target.deal.id, label: QUICK[kind].label,
          description: `${target.name}: ${QUICK[kind].label}`, undoPayload: built.before,
        });
        patched = true;
        await refresh();
      } catch (err) {
        addToast(`Logged, but the deal's next date didn't update. Open the deal to set it. ${errorText(err)}`, 'error');
      }
    }
    busyRef.current = null;
    setBusy(null);
    setLast({
      id: `${target.key}:${Date.now()}`,
      name: target.name,
      kind,
      meetingId: saved && 'id' in saved ? saved.id : null,
      dealId: target.deal?.id ?? null,
      companyId,
      companyBefore,
      rewardMeetingId: after?.rewardMeetingId ?? null,
      activityId,
      before: patched ? built.before : {},
      days: patched && built.followupDate ? (kind === 'sample' ? SAMPLE_CHECK_DAYS : QUICK_FOLLOWUP_DAYS) : undefined,
    });
  }, [today, addMeeting, refresh, logActivity, addToast, companies]);

  const setFollowup = useCallback(async (days: number | null) => {
    const entry = last;
    if (!entry?.dealId || entry.days === undefined || entry.days === days) return;
    const deal = dealsRef.current.find(d => d.id === entry.dealId);
    const patch = followupPatch(today, days);
    try {
      if (deal) await crm.updateDealIfUnchanged(deal.id, deal.updated_at, patch);
      else await crm.updateDeal(entry.dealId, patch);
      await refresh();
      setLast({ ...entry, days });
    } catch (err) {
      addToast(`Could not change the date: ${errorText(err)}`, 'error');
    }
  }, [last, today, refresh, addToast]);

  const undo = useCallback(async () => {
    const entry = last;
    if (!entry) return;
    setLast(null);
    try {
      await undoTouch(entry, undoActivity);
      await refresh();
      addToast('Undone');
    } catch (err) {
      addToast(`Could not undo: ${errorText(err)}`, 'error');
      await refresh();
    }
  }, [last, undoActivity, refresh, addToast]);

  const close = useCallback(() => setLast(null), []);

  return { log, busy, last, setFollowup, undo, close };
}

const ART: Record<QuickKind, DrawingName> = {
  dm: 'dm', call: 'call', no_answer: 'missed', email: 'email', visit: 'visit', sample: 'sample', reply: 'reply',
};

/** The note after a tap: what was logged, the next date with its options, and Undo. */
export function LoggedNote({ entry, today, onFollowup, onUndo, onClose }: {
  entry: LoggedEntry;
  today: string;
  onFollowup: (days: number | null) => void;
  onUndo: () => void;
  onClose: () => void;
}) {
  const [hold, setHold] = useState(false);
  useEffect(() => {
    if (hold) return;
    const timer = setTimeout(onClose, 8000);
    return () => clearTimeout(timer);
  }, [entry, hold, onClose]);

  const dated = entry.days !== undefined;
  const when = entry.days == null ? null : shortDate(addDaysToDateKey(today, entry.days));
  const next = entry.kind === 'reply' ? 'Your move' : when ? `${entry.kind === 'sample' ? 'Check it arrived' : 'Next'} ${when}` : dated ? 'No next date' : null;

  return (
    <div
      role="status"
      data-testid="logged-note"
      onPointerEnter={() => setHold(true)}
      onPointerLeave={() => setHold(false)}
      onFocusCapture={() => setHold(true)}
      onBlurCapture={() => setHold(false)}
      className="lp-drop-in fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] left-1/2 z-[80] w-[min(400px,calc(100%-24px))] -translate-x-1/2 rounded-3xl border border-clay-hairline bg-white px-4 py-3 text-clay-ink shadow-2xl lg:bottom-4 dark:bg-clay-card"
    >
      <div className="flex items-center gap-3">
        <Drawing name={ART[entry.kind]} className="h-6 w-6" />
        <p className="min-w-0 flex-1 leading-snug">
          <b className="block truncate text-[15px] font-semibold">{entry.name}</b>
          <span className="text-[13px] text-clay-muted">{QUICK[entry.kind].label}{next && ` · ${next}`}</span>
        </p>
        <button type="button" onClick={onUndo} className={clsx('-mr-1 min-h-11 shrink-0 rounded-xl px-3 text-sm font-semibold text-clay-ink underline decoration-clay-hairline underline-offset-4 hover:decoration-clay-ink', focusRing)}>
          Undo
        </button>
      </div>
      {dated && (
        <div role="group" aria-label="Next follow-up" className="mt-1 grid grid-cols-3 gap-2">
          {FOLLOWUP_DAYS.map(days => days === null ? (
            <Tile key="none" small on={entry.days === null} label="None, no follow-up date" onClick={() => onFollowup(null)}><Drawing name="none" className="h-5 w-5" />None</Tile>
          ) : (
            <DayTile key={days} date={addDaysToDateKey(today, days)} today={today} on={entry.days === days} onClick={() => onFollowup(days)} />
          ))}
        </div>
      )}
    </div>
  );
}
