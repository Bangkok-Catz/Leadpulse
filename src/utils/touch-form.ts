// ─── The log form's rules ───
// Pure. What the form starts with and what it saves for each of its drawings. A drawing saves
// what the same one-tap button on This week saves (quick-log.ts), plus whatever Pat changed:
//
//   DM, Call, Visit, Email → an outbound touch. A deal still at Outreach moves to Waiting on
//                            reply, and the next date starts at +3 days. A later date already
//                            on the deal is kept.
//   Sample                 → the sample is marked sent, with a check that it arrived in 3 days.
//   Reply                  → an inbound touch. Pasted words replace the saved reply. The date is
//                            left alone: the deal now waits on Pat.
//   Only a note            → Pat's own note. The deal stays where it is.

import type { Company, Contact, Deal, DealWorkflowAction, SampleStatus } from '@/types/crm';
import { isCompanyRoute } from './contact-identity';
import { scheduleUpdateForIntent, validateScheduleIntent, type ScheduleIntent } from './deal-schedule';
import { WORKFLOW_BY_ID, addDaysToDateKey, getWorkflowAction } from './deal-workflow';
import { directionForEvent, type InteractionEventKind } from './interaction-event';
import { buildInteractionWorkflowUpdate, laneTargetOptions, type LaneTargetOption } from './interaction-workflow';
import { lanePrefill } from './lane-playbook';
import { draftRecipient, findDecider } from './lead-brief';
import { buyerReplyUpdate } from './buyer-reply';
import { QUICK, QUICK_FOLLOWUP_DAYS, SAMPLE_CHECK_DAYS, buildQuickLog, canSendSample, type NewMeeting, type QuickKind } from './quick-log';

export type TouchKind = Exclude<QuickKind, 'no_answer'> | 'note';

const KEEP: ScheduleIntent = { mode: 'preserve' };

export function eventOf(kind: TouchKind): InteractionEventKind {
  if (kind === 'reply') return 'customer_response';
  if (kind === 'note') return 'internal_note';
  return 'outbound_attempt';
}

export function touchLabel(kind: TouchKind): string {
  return kind === 'note' ? 'Note' : QUICK[kind].label;
}

export function isClosedDeal(deal: Pick<Deal, 'stage'>): boolean {
  return deal.stage === 'closed_won' || deal.stage === 'closed_lost';
}

/** The account's open deals, the one due soonest first. */
export function openDealsOf(companyId: string | null | undefined, deals: readonly Deal[]): Deal[] {
  if (!companyId) return [];
  return deals
    .filter(deal => deal.company_id === companyId && !isClosedDeal(deal))
    .sort((a, b) => (a.followup_date ?? '9999').localeCompare(b.followup_date ?? '9999') || b.updated_at.localeCompare(a.updated_at));
}

/** Everyone saved at an account: people first, then its general channels. */
export function peopleAt(companyId: string | null | undefined, contacts: readonly Contact[]): Contact[] {
  if (!companyId) return [];
  return contacts
    .filter(contact => contact.company_id === companyId && contact.name?.trim())
    .sort((a, b) => Number(isCompanyRoute(a)) - Number(isCompanyRoute(b)) || a.name.localeCompare(b.name));
}

/** Who the touch was most likely with: the person on the deal, the decision maker, or the only person there. */
export function likelyPerson(deal: Deal | null, company: Company | undefined, contacts: readonly Contact[]): Contact | null {
  const known = deal ? draftRecipient(deal, company, contacts) : company ? findDecider(company, contacts, [], [])?.contact : null;
  if (known) return known;
  const people = peopleAt(company?.id, contacts).filter(contact => !isCompanyRoute(contact));
  return people.length === 1 ? people[0] : null;
}

// ─── Lane ───

/** The lane the deal lands in when Pat chooses none: the same move the one-tap button makes. */
export function automaticLane(deal: Deal, kind: TouchKind): DealWorkflowAction {
  const current = getWorkflowAction(deal);
  if (isClosedDeal(deal)) return current;
  if (kind === 'sample') return canSendSample(deal) && current !== 'testing' ? 'sample' : current;
  return current === 'outreach' && eventOf(kind) === 'outbound_attempt' ? 'reply' : current;
}

/** The lanes Pat can choose for this touch. A sample owns its own move; a note never moves a deal. */
export function laneChoices(deal: Deal | null, kind: TouchKind): LaneTargetOption[] {
  return deal && !isClosedDeal(deal) && kind !== 'sample' ? laneTargetOptions(deal, eventOf(kind)) : [];
}

/** Testing and Follow-up are entered with a date, so the date cannot be left out. */
export function laneNeedsDate(deal: Deal | null, lane: DealWorkflowAction | null): boolean {
  return Boolean(deal && lane && lane !== getWorkflowAction(deal) && (lane === 'testing' || lane === 'reschedule'));
}

// ─── Next date ───

/** The next date the form starts with. `lane` is a lane Pat chose, or null. */
export function defaultNext(deal: Deal | null, kind: TouchKind, lane: DealWorkflowAction | null, today: string): ScheduleIntent {
  if (!deal || isClosedDeal(deal)) return KEEP;
  if (lane && lane !== getWorkflowAction(deal)) {
    const prefill = lanePrefill(deal, lane, today);
    return prefill.followupDate && (prefill.dateIsDefault || laneNeedsDate(deal, lane)) ? { mode: 'replace', date: prefill.followupDate } : KEEP;
  }
  if (kind === 'reply' || kind === 'note') return KEEP;
  if (kind === 'sample') return { mode: 'replace', date: addDaysToDateKey(today, SAMPLE_CHECK_DAYS) };
  if (deal.followup_date && deal.followup_date > today) return KEEP;
  return { mode: 'replace', date: addDaysToDateKey(today, QUICK_FOLLOWUP_DAYS) };
}

export interface DatePage {
  date: string;
  intent: ScheduleIntent;
}

/** The two dated calendar pages: the deal's own date when it is still a choice, then +3 days and +1 week. */
export function datePages(deal: Deal, kind: TouchKind, lane: DealWorkflowAction | null, today: string): DatePage[] {
  const saved = deal.followup_date || null;
  const pages: DatePage[] = [];
  if (saved && (saved > today || defaultNext(deal, kind, lane, today).mode === 'preserve')) {
    pages.push({ date: saved, intent: laneNeedsDate(deal, lane) ? { mode: 'replace', date: saved } : KEEP });
  }
  for (const days of [QUICK_FOLLOWUP_DAYS, 7]) {
    const date = addDaysToDateKey(today, days);
    if (pages.length < 2 && !pages.some(page => page.date === date)) pages.push({ date, intent: { mode: 'replace', date } });
  }
  return pages;
}

/** The date a choice leaves on the deal; null when it leaves none. */
export function dateOf(deal: Deal | null, intent: ScheduleIntent): string | null {
  if (intent.mode === 'replace') return intent.date || null;
  return intent.mode === 'preserve' ? deal?.followup_date || null : null;
}

// ─── Saving ───

export interface TouchDraft {
  kind: TouchKind;
  /** Pat's own note: the first line is the title, the rest the notes */
  text: string;
  /** a reply's exact words */
  words: string;
  deal: Deal | null;
  companyId: string | null;
  contactIds: string[];
  /** the day it happened */
  date: string;
  next: ScheduleIntent;
  /** a lane Pat chose; null = the automatic one */
  lane: DealWorkflowAction | null;
  nextAction: string;
  sampleStatus: SampleStatus | null;
}

export interface BuiltTouch {
  meeting: NewMeeting;
  dealPatch: Partial<Deal>;
  /** the deal's values before, for every field the patch changes (Undo) */
  before: Partial<Deal>;
  /** the lane the deal lands in, when it moves */
  movedTo: DealWorkflowAction | null;
}

export function buildTouch(draft: TouchDraft): BuiltTouch {
  const { kind, deal } = draft;
  const event = eventOf(kind);
  const needsDate = laneNeedsDate(deal, draft.lane);
  const scheduleError = validateScheduleIntent(draft.next);
  if (scheduleError) throw new Error('Pick a date, or choose None.');

  const text = draft.text.trim();
  const [title = '', ...rest] = text.split('\n');
  const label = touchLabel(kind);
  const type = kind === 'note' ? 'note' as const : QUICK[kind].type;

  const patch: Partial<Deal> = {};
  let movedTo: DealWorkflowAction | null = null;
  if (deal) {
    const current = getWorkflowAction(deal);
    const lane = draft.lane ?? automaticLane(deal, kind);
    if (kind === 'sample' && canSendSample(deal)) {
      Object.assign(patch, buildQuickLog({ kind: 'sample', today: draft.date, deal, contactIds: draft.contactIds }).dealPatch);
    } else if (lane !== current) {
      Object.assign(patch, buildInteractionWorkflowUpdate(deal, lane, {
        kind: event, outcome: null, interactionDescription: text || label, channel: type,
        sampleStatus: draft.sampleStatus, testingDate: needsDate ? dateOf(deal, draft.next) : null,
      }));
    }
    if (lane !== current) movedTo = lane;
    // The date Pat sees selected is the date saved, whatever the lane's own default was.
    if (!needsDate) {
      delete patch.followup_date;
      Object.assign(patch, scheduleUpdateForIntent(deal, draft.next));
    }
    const nextAction = draft.nextAction.trim();
    if (nextAction && nextAction !== (deal.next_action ?? '').trim()) patch.next_action = nextAction;
    if (kind === 'reply') Object.assign(patch, buyerReplyUpdate(deal.buyer_reply, draft.words));
  }

  const before: Record<string, unknown> = {};
  for (const key of Object.keys(patch)) before[key] = (deal as unknown as Record<string, unknown>)[key] ?? null;

  return {
    meeting: {
      description: title.trim() || label,
      type,
      date: draft.date,
      company_id: draft.companyId ?? deal?.company_id ?? null,
      contact_ids: draft.contactIds,
      deal_id: deal?.id ?? null,
      product: deal?.product || 'Butter',
      summary: rest.join('\n').trim() || null,
      outcome: null,
      followup_date: deal && draft.next.mode === 'replace' ? draft.next.date : null,
      direction: directionForEvent(event),
    },
    dealPatch: patch,
    before: before as Partial<Deal>,
    movedTo,
  };
}

/** What the deal's entry in Recent changes says. */
export function touchChangeLabel(kind: TouchKind, movedTo: DealWorkflowAction | null): string {
  return movedTo ? `${touchLabel(kind)} · now ${WORKFLOW_BY_ID[movedTo].shortLabel}` : touchLabel(kind);
}
