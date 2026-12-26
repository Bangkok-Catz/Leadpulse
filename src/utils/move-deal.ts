// ─── Moving a deal ───
// Pure. The steps a deal goes through in plain words, what the form starts with for each,
// and what a move saves. A touch is logged only when Pat says how it happened: moving a card
// is never a message by itself.

import type { Company, Contact, Deal, DealWorkflowAction, Meeting } from '@/types/crm';
import type { DrawingName } from '@/components/art/Drawing';
import { scheduleUpdateForIntent, validateScheduleIntent, type ScheduleIntent } from './deal-schedule';
import { WORKFLOW_BY_ID, addDaysToDateKey, getWorkflowAction, stageFromWorkflow } from './deal-workflow';
import { withJournalEntry } from './interaction-workflow';
import { LANE_PLAYBOOKS } from './lane-playbook';
import { buildTouch, eventOf, touchLabel, type DatePage, type TouchKind } from './touch-form';
import type { NewMeeting } from './quick-log';

export type MoveStep = Extract<DealWorkflowAction, 'outreach' | 'reply' | 'sample' | 'testing' | 'reschedule'>;

/** How the move came about. `arrived` and `none` log no touch. */
export type MoveHow = Exclude<TouchKind, 'note'> | 'arrived' | 'none';

export const MOVE_STEPS: readonly { id: MoveStep; words: string; ask: string }[] = [
  { id: 'outreach', words: 'First message', ask: 'Who will you write to?' },
  { id: 'reply', words: 'Waiting for reply', ask: 'What did you send?' },
  { id: 'sample', words: 'Sample sent', ask: 'What did you send, and where to?' },
  { id: 'testing', words: 'They are testing', ask: 'What are they making with it?' },
  { id: 'reschedule', words: 'Follow up', ask: 'What are you waiting for?' },
];

export const stepWords = (lane: DealWorkflowAction): string =>
  MOVE_STEPS.find(step => step.id === lane)?.words ?? WORKFLOW_BY_ID[lane].shortLabel;

export const HOW: Record<MoveHow, { word: string; art: DrawingName }> = {
  dm: { word: 'DM', art: 'dm' },
  call: { word: 'Call', art: 'call' },
  visit: { word: 'Visit', art: 'visit' },
  email: { word: 'Email', art: 'email' },
  reply: { word: 'Reply', art: 'reply' },
  sample: { word: 'Sent', art: 'sample' },
  arrived: { word: 'Arrived', art: 'arrived' },
  none: { word: 'Only move', art: 'move' },
};

const HOWS: Record<MoveStep, readonly MoveHow[]> = {
  outreach: [],
  reply: ['dm', 'call', 'visit', 'email', 'none'],
  sample: ['sample', 'arrived'],
  testing: ['dm', 'call', 'visit', 'email', 'reply', 'none'],
  reschedule: ['dm', 'call', 'visit', 'email', 'reply', 'none'],
};
export const howChoices = (step: MoveStep): readonly MoveHow[] => HOWS[step];

/** The step after this one, which is what tapping Move nearly always means. */
export function nextStep(deal: Deal): MoveStep {
  const at = MOVE_STEPS.findIndex(step => step.id === getWorkflowAction(deal));
  return MOVE_STEPS[Math.min(at + 1, MOVE_STEPS.length - 1)].id;
}

/** Already in touch about this deal today, so the move does not log it a second time. */
export function touchedToday(deal: Deal, meetings: readonly Pick<Meeting, 'deal_id' | 'type' | 'date' | 'direction'>[], today: string): boolean {
  return meetings.some(m => m.deal_id === deal.id && m.date.slice(0, 10) === today
    && m.direction !== 'internal' && !['note', 'nudge', 'reward'].includes(m.type));
}

export function startHow(deal: Deal, step: MoveStep, alreadyTouched: boolean): MoveHow {
  if (step === 'sample') return deal.sample_status === 'received' ? 'arrived' : 'sample';
  return step === 'reply' && !alreadyTouched ? 'dm' : 'none';
}

/** The touch a move logs. A sample the deal already shows as sent is not logged twice. */
export function touchOf(deal: Deal, how: MoveHow): Exclude<TouchKind, 'note'> | null {
  if (how === 'none' || how === 'arrived') return null;
  return how === 'sample' && deal.sample_status === 'sent' ? null : how;
}

// ─── Next step and date ───

/** Testing and Follow up are about a day, so they always have one. */
export const stepNeedsDate = (step: MoveStep): boolean => step === 'testing' || step === 'reschedule';

export function suggestedAction(deal: Deal, step: MoveStep): string {
  const own = deal.next_action?.trim() ?? '';
  return step === getWorkflowAction(deal) ? own : LANE_PLAYBOOKS[step]?.nextAction ?? own;
}

/** The two dates offered, and the one picked to start with. A date still to come is kept. */
export function moveDates(deal: Deal, step: MoveStep, today: string): { pages: DatePage[]; start: ScheduleIntent } {
  const pages: DatePage[] = [];
  if (deal.followup_date && deal.followup_date > today) pages.push({ date: deal.followup_date, intent: { mode: 'preserve' } });
  for (const days of [LANE_PLAYBOOKS[step]?.days ?? 0, step === 'outreach' ? 3 : 7, 14]) {
    const date = addDaysToDateKey(today, days);
    if (pages.length < 2 && !pages.some(page => page.date === date)) pages.push({ date, intent: { mode: 'replace', date } });
  }
  return { start: pages[0].intent, pages: [...pages].sort((a, b) => a.date.localeCompare(b.date)) };
}

// ─── Saving ───

export interface MoveDraft {
  deal: Deal;
  step: MoveStep;
  how: MoveHow;
  note: string;
  /** a reply's exact words */
  words: string;
  contactIds: string[];
  next: ScheduleIntent;
  nextAction: string;
  today: string;
}

export interface BuiltMove {
  dealPatch: Partial<Deal>;
  /** the deal's values before, for every field the patch changes (Undo) */
  before: Partial<Deal>;
  /** what goes in the deal's history: the touch, or a note on its own; null = nothing */
  meeting: NewMeeting | null;
  moved: boolean;
}

export function buildMove(draft: MoveDraft): BuiltMove {
  const { deal, step, how, next, today } = draft;
  if (validateScheduleIntent(next) || (next.mode === 'clear' && stepNeedsDate(step))) throw new Error('Pick a date.');

  const current = getWorkflowAction(deal);
  const moved = step !== current;
  const touch = touchOf(deal, how);
  const kind: TouchKind | null = touch ?? (draft.note.trim() ? 'note' : null);

  // The log form words and dates the entry, so a touch reads the same wherever it was logged.
  const logged = kind && buildTouch({
    kind, text: draft.note, words: draft.words, deal, companyId: deal.company_id, contactIds: draft.contactIds,
    date: today, next, lane: current, nextAction: '', sampleStatus: null,
  });

  const patch: Partial<Deal> = {};
  if (moved) {
    patch.workflow_action = step;
    patch.stage = stageFromWorkflow(step, deal.stage);
    if (deal.nudge_stage) patch.nudge_stage = null;
    if (touch) patch.last_outcome = withJournalEntry(deal.last_outcome, eventOf(touch), step, draft.note.trim() || touchLabel(touch));
  }
  // They cannot test a sample they don't have.
  const sample = step === 'sample' ? (how === 'arrived' ? 'received' : 'sent') : step === 'testing' ? 'received' : null;
  if (sample && sample !== deal.sample_status) patch.sample_status = sample;
  if (touch === 'reply' && logged && 'buyer_reply' in logged.dealPatch) patch.buyer_reply = logged.dealPatch.buyer_reply;
  Object.assign(patch, scheduleUpdateForIntent(deal, next));
  const nextAction = draft.nextAction.trim();
  if (nextAction && nextAction !== (deal.next_action ?? '').trim()) patch.next_action = nextAction;

  const before: Record<string, unknown> = {};
  for (const key of Object.keys(patch)) before[key] = (deal as unknown as Record<string, unknown>)[key] ?? null;

  return { dealPatch: patch, before: before as Partial<Deal>, meeting: logged ? logged.meeting : null, moved };
}

/** What Undo puts back on the account and its people after a touch. */
export function contactDatesBefore(company: Company | undefined, people: readonly Contact[]) {
  return {
    companyId: company?.id ?? null,
    companyBefore: company ? { last_contact_date: company.last_contact_date ?? null } : null,
    peopleBefore: people.map(({ id, last_contacted_date }) => ({ id, last_contacted_date: last_contacted_date ?? null })),
  };
}
