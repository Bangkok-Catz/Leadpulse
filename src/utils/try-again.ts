// ─── Try again: leads that went quiet ───
// Pure. An account Pat wrote to, that never answered and never said no, with nothing sent for a
// month and nothing planned. Trying again gives its deal a date, a few a day, so it comes back to
// This week by itself with a message ready. Pat still sends it.
//
// Someone who said no is never offered: a "not interested", a bad result, a lost reason other than
// no reply or wrong timing. Neither is one who answered, one set aside on purpose, or a deal
// further along than waiting for a reply: those are conversations, not silence.

import type { Company, Contact, Deal, Meeting } from '../types/crm';
import { isDateKey } from './business-time.ts';
import { addDaysToDateKey, getWorkflowAction } from './deal-workflow.ts';
import { withJournalEntry } from './interaction-workflow.ts';
import { QUIET_DAYS, TOUCH_LIMIT, bestRoute, countTries, isOpenLead, leadTries, touchLabel, type Route } from './prospecting.ts';

export const BACK_PER_DAY = 3;
/** Butter goes out again from Mon 4 Jan 2027 (Pat, 2026-12-22), so nobody comes back before the day after. */
export const BACK_FROM = '2027-01-05';

export interface QuietLead {
  deal: Deal;
  company: Company;
  /** the best way in, or null until a channel is known */
  route: Route | null;
  /** messages, calls, emails and visits so far */
  touches: number;
  /** the last of them */
  lastTouch: string;
  /** worth trying first: they liked it but the time was wrong */
  warm: boolean;
}

/** Lost for one of these is an answer. */
const SAID_WHY: ReadonlySet<string> = new Set(['price', 'taste', 'vendor_list', 'other']);
const NOT_INTERESTED = /(\b(?:pat is|we are|we're|i am|i'm) )?not interested|ไม่สนใจ/gi;
/** The notes say they are not interested. Pat turning something down is not their no. */
export const saidNotInterested = (text: string | null | undefined): boolean =>
  [...(text ?? '').matchAll(NOT_INTERESTED)].some(match => !match[1]);

const day = (value: string | null | undefined) => value?.slice(0, 10) ?? '';
const lost = (deal: Deal) => deal.stage === 'closed_lost';

export function groupBy<T>(items: readonly T[], keyOf: (item: T) => string | null | undefined): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    if (!key) continue;
    const list = out.get(key);
    if (list) list.push(item); else out.set(key, [item]);
  }
  return out;
}

export function buildQuietLeads(input: {
  deals: readonly Deal[];
  companies: readonly Company[];
  contacts: readonly Contact[];
  meetings: readonly Meeting[];
  fits: ReadonlyMap<string, number>;
  today: string;
}): QuietLead[] {
  const { today, fits } = input;
  const since = addDaysToDateKey(today, -QUIET_DAYS);
  const dealsOf = groupBy(input.deals, d => d.company_id);
  const contactsOf = groupBy(input.contacts, c => c.company_id);
  const companyOfDeal = new Map(input.deals.map(d => [d.id, d.company_id]));
  const meetingsOf = groupBy(input.meetings, m => m.company_id ?? companyOfDeal.get(m.deal_id ?? ''));

  const out: QuietLead[] = [];
  for (const company of input.companies) {
    if (company.status !== 'prospect') continue;
    const deals = dealsOf.get(company.id) ?? [];
    const meetings = meetingsOf.get(company.id) ?? [];
    const contacts = contactsOf.get(company.id) ?? [];

    // Lost for timing is Pat's own word that they may want it later, whatever was said before.
    const later = deals.some(d => lost(d) && d.lost_reason === 'timing');
    const answered = meetings.some(m => m.direction === 'inbound') || deals.some(d => d.buyer_reply?.trim());
    const saidNo = meetings.some(m => m.outcome === 'negative' || saidNotInterested(`${m.description ?? ''} ${m.summary ?? ''}`))
      || deals.some(d => saidNotInterested(d.last_outcome));
    if (!later && (answered || saidNo)) continue;
    if (contacts.some(c => c.status === 'not_interested') || deals.some(d => SAID_WHY.has(d.lost_reason ?? ''))) continue;

    const open = deals.filter(d => !lost(d));
    if (open.some(d => !isOpenLead(d, company, meetings) || day(d.followup_date) > today)) continue;

    // Nothing at all for a month: a sample on its way is not silence.
    const recent = meetings.some(m => m.type !== 'note' && m.direction !== 'internal' && day(m.date) > since);
    if (recent) continue;

    const deal = deals
      .map(d => ({ d, last: leadTries(d, meetings).map(m => day(m.date)).filter(isDateKey).sort().at(-1) ?? '' }))
      .filter(({ last }) => last)
      .sort((a, b) => Number(b.d.lost_reason === 'timing') - Number(a.d.lost_reason === 'timing') || Number(lost(a.d)) - Number(lost(b.d)) || b.last.localeCompare(a.last) || (b.d.updated_at ?? '').localeCompare(a.d.updated_at ?? ''))[0];
    if (!deal) continue;
    const touches = countTries(leadTries(deal.d, meetings));
    if (touches >= TOUCH_LIMIT) continue;

    out.push({
      deal: deal.d, company, touches, lastTouch: deal.last,
      route: bestRoute(company, contacts),
      warm: deal.d.lost_reason === 'timing',
    });
  }
  return out.sort((a, b) =>
    Number(b.warm) - Number(a.warm)
    || (fits.get(b.company.id) ?? -1) - (fits.get(a.company.id) ?? -1)
    || b.lastTouch.localeCompare(a.lastTouch)
    || a.company.name.localeCompare(b.company.name));
}

/** How many leads already come back on each day to come. */
export function bookedDays(input: { deals: readonly Deal[]; companies: readonly Company[]; meetings: readonly Meeting[]; today: string }): Map<string, number> {
  const companies = new Map(input.companies.map(c => [c.id, c]));
  const booked = new Map<string, number>();
  for (const deal of input.deals) {
    const date = day(deal.followup_date);
    if (!isDateKey(date) || date <= input.today) continue;
    const company = companies.get(deal.company_id ?? '');
    const parked = !lost(deal) && getWorkflowAction(deal) === 'parked' && company?.status === 'prospect';
    if (!parked && !(isOpenLead(deal, company, input.meetings) && leadTries(deal, input.meetings).length > 0)) continue;
    booked.set(date, (booked.get(date) ?? 0) + 1);
  }
  return booked;
}

/** The next `count` free places, BACK_PER_DAY on each weekday, tomorrow at the earliest. */
export function backDates(count: number, today: string, booked: ReadonlyMap<string, number> = new Map()): string[] {
  const out: string[] = [];
  const tomorrow = addDaysToDateKey(today, 1);
  for (let date = tomorrow > BACK_FROM ? tomorrow : BACK_FROM; out.length < count; date = addDaysToDateKey(date, 1)) {
    const weekday = new Date(`${date}T12:00:00`).getDay();
    if (weekday === 0 || weekday === 6) continue;
    for (let free = BACK_PER_DAY - (booked.get(date) ?? 0); free > 0 && out.length < count; free--) out.push(date);
  }
  return out;
}

/** What trying again saves on the deal, and what Undo puts back. */
export function tryAgainUpdate(lead: Pick<QuietLead, 'touches' | 'route'>, deal: Deal, date: string): { patch: Partial<Deal>; before: Partial<Deal> } {
  const patch: Partial<Deal> = {
    stage: 'contacted',
    workflow_action: 'reply',
    lost_reason: null,
    park_reason: null,
    nudge_stage: null,
    followup_date: date,
    next_action: lead.route ? touchLabel(lead.touches + 1, lead.route) : 'Try again',
    last_outcome: withJournalEntry(deal.last_outcome, 'internal_note', 'reply', `Trying again on ${date}`),
  };
  const before: Record<string, unknown> = {};
  for (const key of Object.keys(patch)) before[key] = (deal as unknown as Record<string, unknown>)[key] ?? null;
  return { patch, before: before as Partial<Deal> };
}
