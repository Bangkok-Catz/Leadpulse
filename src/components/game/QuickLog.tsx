'use client';

// ─── One-tap logging on This week ───
// A step's button says what Pat did ("Sample sent", "Called") and logs it in one tap, the
// way utils/quick-log.ts builds it. The note afterwards (LoggedNote) offers another date and Undo.

import { useCallback, useRef, useState } from 'react';
import type { Deal, Meeting } from '@/types/crm';
import * as crm from '@/lib/crm';
import type { AfterLog } from '@/lib/undo-touch';
import type { DrawingName } from '@/components/art/Drawing';
import { useCrm } from '@/components/CrmProvider';
import { DATE_NOT_SAVED, useLoggedNote } from '@/components/LoggedNote';
import { useToast } from '@/components/ToastProvider';
import { addDaysToDateKey } from '@/utils/deal-workflow';
import { FOLLOWUP_DAYS, QUICK, buildQuickLog, type QuickKind } from '@/utils/quick-log';

export interface QuickTarget {
  /** the step's key, so its button can show it is saving */
  key: string;
  name: string;
  deal?: Deal | null;
  companyId?: string | null;
  /** runs once the touch is saved (a check-in moves the account's next date); returns what Undo needs */
  after?: () => Promise<AfterLog | null>;
}

const ART: Record<QuickKind, DrawingName> = {
  dm: 'dm', call: 'call', no_answer: 'missed', email: 'email', visit: 'visit', sample: 'sample', reply: 'reply',
};

const errorText = (err: unknown) => (err instanceof Error ? err.message : 'unknown error');

export function useQuickLog(today: string) {
  const { addMeeting, refresh, logActivity, companies } = useCrm();
  const { addToast } = useToast();
  const { showLogged } = useLoggedNote();
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef<string | null>(null);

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
        console.error('Touch saved, but the deal did not update:', err);
      }
    }
    busyRef.current = null;
    setBusy(null);
    const { followupDate } = built;
    showLogged({
      art: ART[kind],
      name: target.name,
      what: kind === 'reply' ? `${QUICK.reply.label} · Your move` : QUICK[kind].label,
      next: patched && followupDate ? followupDate : undefined,
      nextWord: kind === 'sample' ? 'Check it arrived' : undefined,
      dates: FOLLOWUP_DAYS.map(days => (days === null ? null : addDaysToDateKey(today, days))),
      idea: after?.idea,
      problem: patched ? after?.problem : DATE_NOT_SAVED,
      meetingId: saved && 'id' in saved ? saved.id : null,
      dealId: target.deal?.id ?? null,
      companyId,
      companyBefore,
      rewardMeetingId: null,
      activityId,
      before: patched ? built.before : {},
    });
  }, [today, addMeeting, refresh, logActivity, addToast, showLogged, companies]);

  return { log, busy };
}
