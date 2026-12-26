// Takes a logged touch back: the touch itself, a gift saved with it, the deal change, and
// the dates it moved on the account and its people. The note after every log uses it.

import * as crm from '@/lib/crm';
import type { Company, Contact, Deal } from '@/types/crm';

/** A small gift suggested after a check-in. Nothing is recorded unless Pat says it was done. */
export interface GiftIdea {
  label: string;
  /** records it on the account; returns its id, so Undo takes it back too */
  save: () => Promise<string | null>;
}

/** What a check-in did besides saving the touch. */
export interface AfterLog {
  /** the account fields it replaced, for Undo */
  companyBefore: Partial<Company> | null;
  idea?: GiftIdea | null;
  /** what did not save, in words */
  problem?: string | null;
}

export interface SavedTouch {
  meetingId: string | null;
  rewardMeetingId: string | null;
  dealId: string | null;
  /** the activity entry for the deal change, which Undo reverses */
  activityId: string | null;
  before: Partial<Deal>;
  /** the account fields the touch replaced */
  companyId: string | null;
  companyBefore: Partial<Company> | null;
  /** each person's last-contacted date before the touch */
  peopleBefore?: Pick<Contact, 'id' | 'last_contacted_date'>[];
}

/** What Undo puts back on the account and its people after a touch. */
export function contactDatesBefore(company: Company | undefined, people: readonly Contact[]) {
  return {
    companyId: company?.id ?? null,
    companyBefore: company ? { last_contact_date: company.last_contact_date ?? null } : null,
    peopleBefore: people.map(({ id, last_contacted_date }) => ({ id, last_contacted_date: last_contacted_date ?? null })),
  };
}

export async function undoTouch(touch: SavedTouch, undoActivity: (id: string) => Promise<boolean>): Promise<void> {
  if (touch.meetingId) await crm.softDelete('meetings', touch.meetingId);
  if (touch.rewardMeetingId) await crm.softDelete('meetings', touch.rewardMeetingId);
  if (touch.dealId && Object.keys(touch.before).length > 0) {
    const reversed = touch.activityId ? await undoActivity(touch.activityId) : false;
    if (!reversed) await crm.updateDeal(touch.dealId, touch.before);
  }
  if (touch.companyId && touch.companyBefore) await crm.updateCompany(touch.companyId, touch.companyBefore);
  for (const { id, last_contacted_date } of touch.peopleBefore ?? []) await crm.updateContact(id, { last_contacted_date });
}
