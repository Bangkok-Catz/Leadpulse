// ─── A parked deal comes back on its date ───
// Pure. Parking keeps a date to come back on ("Not now · back 24 Feb"). Until that day the deal is
// off every list; from that day it counts as an open lead or a follow-up again, until Pat logs a
// touch (which takes it off the shelf for good) or puts it aside once more. Nothing is saved when
// the day arrives: every list reads it the same way, on the page and on Telegram.

import type { Deal } from '../types/crm';
import { isDateKey } from './business-time.ts';
import { getWorkflowAction } from './deal-workflow.ts';

export function isBack(deal: Deal, today: string): boolean {
  if (deal.stage === 'closed_won' || deal.stage === 'closed_lost') return false;
  if (getWorkflowAction(deal) !== 'parked') return false;
  const date = deal.followup_date?.slice(0, 10);
  return isDateKey(date) && date! <= today;
}

/** A touch logged on a deal that is back takes it off the shelf, whatever else the touch changed;
 *  Undo puts it back there. A deal still on the shelf, or never put there, is left as built. */
export function offShelf<T extends { dealPatch: Partial<Deal>; before: Partial<Deal> }>(saved: Deal | null | undefined, built: T, today: string): T {
  if (!saved || !isBack(saved, today)) return built;
  const dealPatch: Partial<Deal> = { workflow_action: awake(saved, today).workflow_action, park_reason: null, ...built.dealPatch };
  const before: Record<string, unknown> = {};
  for (const key of Object.keys(dealPatch)) before[key] = (saved as unknown as Record<string, unknown>)[key] ?? null;
  return { ...built, dealPatch, before: before as Partial<Deal> };
}

/** The deal as it counts today: off the shelf when its date has come, otherwise as saved. */
export function awake(deal: Deal, today: string): Deal {
  return isBack(deal, today) ? { ...deal, workflow_action: 'outreach', park_reason: null } : deal;
}
