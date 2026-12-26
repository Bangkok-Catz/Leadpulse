// Takes a logged touch back: the touch itself, a reward saved with it, the deal change, and
// the dates it moved on the account and its people. Shared by the one-tap note and the log form.

import * as crm from '@/lib/crm';
import type { Company, Contact, Deal } from '@/types/crm';

/** What a check-in did besides saving the touch, so Undo can take all of it back. */
export interface AfterLog {
  /** the account fields it replaced */
  companyBefore: Partial<Company> | null;
  /** the reward idea it saved, if one was drawn */
  rewardMeetingId: string | null;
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
