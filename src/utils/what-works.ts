// ─── What works: who answers, and after how many tries ───
// Pure. Counts the leads Pat wrote to first, in three groups. Interested: a logged reply, a first
// order, a sample or testing under way, or "not now, later". No: a bad result, "not interested" in
// the notes, or lost over price, taste or their vendor list. Quiet: nothing back that was logged.
// A no is an answer too, so it is never shown as silence.
//
// Accounts that were already buying when Pat first wrote are left out: writing to a customer
// says nothing about winning one. So are the ones who wrote first; they are only counted.

import type { Company, Contact, Deal, Meeting } from '../types/crm';
import { classifyCompanyRole, type CompanyRole } from './companyRole.ts';
import { getWorkflowAction } from './deal-workflow.ts';
import { countTries, isTry } from './prospecting.ts';
import { groupBy, saidNotInterested } from './try-again.ts';

/** Fewer leads than this and a rate is luck. */
export const ENOUGH = 5;

export type Answer = 'interested' | 'no' | null;

export interface WrittenLead {
  company: Company;
  /** tries up to the answer, or all of them when none came */
  tries: number;
  answer: Answer;
  kind: string;
}

export interface WorksRow { label: string; leads: number; interested: number; no: number }

export interface WhatWorks {
  leads: WrittenLead[];
  /** they wrote before Pat did */
  wroteFirst: number;
  byTries: WorksRow[];
  byKind: WorksRow[];
}

/** Each account's first order, from its invoices and from orders logged by hand. */
export function firstOrderDays(
  rhythms: readonly { crm_company_id: string | null; first_order: string }[],
  logged: readonly { company_id: string; event_date: string }[] = [],
): Map<string, string> {
  const first = new Map<string, string>();
  const add = (id: string | null, date: string) => {
    const known = id && first.get(id);
    if (id && day(date) && (!known || day(date) < known)) first.set(id, day(date));
  };
  rhythms.forEach(r => add(r.crm_company_id, r.first_order));
  logged.forEach(e => add(e.company_id, e.event_date));
  return first;
}

/** One finding, in words the counts can carry. */
export interface Finding { bold: string; rest: string | null }

const total = (rows: readonly WorksRow[], key: 'leads' | 'interested') => rows.reduce((sum, row) => sum + row[key], 0);

export function triesFinding({ leads, byTries }: Pick<WhatWorks, 'leads' | 'byTries'>): Finding {
  const interested = total(byTries, 'interested');
  const later = leads.filter(l => l.answer === 'interested' && l.tries > 1).length;
  const once = leads.filter(l => l.answer === null && l.tries === 1).length;
  const rest = once > 0 ? `${once} ${once === 1 ? 'lead' : 'leads'} had one message and no answer.` : null;
  if (interested < ENOUGH) return { bold: 'Too few answers to tell yet.', rest };
  if (later * 2 > interested) return { bold: `Send the second message: ${later} of the ${interested} interested came after it.`, rest };
  return { bold: `The first message does most of it: ${interested - later} of the ${interested} interested came from it.`, rest };
}

export function kindFinding({ byKind }: Pick<WhatWorks, 'byKind'>): Finding {
  const rate = (row: WorksRow) => row.interested / row.leads;
  const known = byKind.filter(row => row.label !== 'Other' && row.leads >= ENOUGH).sort((a, b) => rate(b) - rate(a));
  const [best, next] = known;
  // Ahead by one lead is luck: it has to be twice as good as the next, on three or more.
  if (best && next && best.interested >= 3 && rate(best) >= 2 * rate(next)) return { bold: `${best.label} is the most interested so far.`, rest: null };
  return { bold: 'No kind of buyer stands out yet.', rest: null };
}

const KIND: Partial<Record<CompanyRole, string>> = {
  bakery_chain: 'Bakery and dessert', patisserie_chain: 'Bakery and dessert',
  foodservice_restaurant: 'Restaurant and cafe', cloud_kitchen: 'Restaurant and cafe', catering: 'Restaurant and cafe',
  foodservice_hotel: 'Hotel',
  modern_trade_retail: 'Shop and importer', importer: 'Shop and importer', distributor: 'Shop and importer', wholesaler: 'Shop and importer',
};

/** Lost for one of these is something they told Pat. "Other" and "no reply" are not. */
const THEIR_REASON: ReadonlySet<string> = new Set(['price', 'taste', 'vendor_list']);
const closed = (deal: Deal) => deal.stage === 'closed_lost' || deal.stage === 'closed_won';
const trying = (deal: Deal) => !closed(deal) && ['sample', 'testing'].includes(getWorkflowAction(deal));

const day = (value: string | null | undefined) => value?.slice(0, 10) ?? '';
/** Same-day entries keep the order they were logged in. */
const at = (m: Meeting) => `${day(m.date)} ${m.created_at ?? ''}`;

export function buildWhatWorks(input: {
  companies: readonly Company[];
  deals: readonly Deal[];
  contacts: readonly Contact[];
  meetings: readonly Meeting[];
  /** account id → the day of its first order (firstOrderDays) */
  firstOrders: ReadonlyMap<string, string>;
}): WhatWorks {
  const dealsOf = groupBy(input.deals, d => d.company_id);
  const contactsOf = groupBy(input.contacts, c => c.company_id);
  const companyOfDeal = new Map(input.deals.map(d => [d.id, d.company_id]));
  const meetingsOf = groupBy(input.meetings, m => m.company_id ?? companyOfDeal.get(m.deal_id ?? ''));

  const leads: WrittenLead[] = [];
  let wroteFirst = 0;
  for (const company of input.companies) {
    const deals = dealsOf.get(company.id) ?? [];
    const meetings = meetingsOf.get(company.id) ?? [];
    const sent = meetings.filter(m => isTry(m) && day(m.date));
    const tries = sent.map(at).sort();
    if (countTries(sent) > sent.length) tries.unshift(tries[0]);
    const replies = meetings.filter(m => m.direction === 'inbound' && day(m.date)).map(at).sort();

    const bought = [input.firstOrders.get(company.id), ...deals.filter(d => d.stage === 'closed_won').map(d => day(d.close_date))]
      .filter((d): d is string => Boolean(d)).sort()[0];
    const customer = company.status === 'active_customer' || company.status === 'inactive';
    if (replies.length > 0 && (!tries.length || replies[0] < tries[0]) && !(bought && bought < day(replies[0]))) { wroteFirst++; continue; }
    if (!tries.length) continue;
    if (bought ? bought <= day(tries[0]) : customer && !replies.length) continue; // already a customer

    const noes = meetings.filter(m => m.outcome === 'negative' || saidNotInterested(`${m.description ?? ''} ${m.summary ?? ''}`));
    const saidNo = noes.length > 0 || deals.some(d => saidNotInterested(d.last_outcome) || THEIR_REASON.has(d.lost_reason ?? ''))
      || (contactsOf.get(company.id) ?? []).some(c => c.status === 'not_interested');
    const keen = deals.some(d => d.lost_reason === 'timing' || trying(d));
    const replied = replies.length > 0 || deals.some(d => d.buyer_reply?.trim());
    const answer: Answer = bought || customer || keen ? 'interested' : saidNo ? 'no' : replied ? 'interested' : null;

    const answered = answer && [replies[0], bought && `${bought} ~`, ...noes.map(at)].filter((x): x is string => Boolean(x)).sort()[0];
    const before = answered ? tries.filter(t => t <= answered).length : tries.length;
    leads.push({ company, tries: Math.max(1, before), answer, kind: KIND[classifyCompanyRole(company).role] ?? 'Other' });
  }

  const row = (label: string, group: readonly WrittenLead[]): WorksRow => ({
    label, leads: group.length,
    interested: group.filter(l => l.answer === 'interested').length,
    no: group.filter(l => l.answer === 'no').length,
  });
  const triesLabel = (n: number) => (n >= 5 ? '5 tries or more' : n === 1 ? '1 try' : `${n} tries`);
  const byTries = [1, 2, 3, 4, 5].map(n => row(triesLabel(n), leads.filter(l => Math.min(l.tries, 5) === n))).filter(r => r.leads > 0);
  const byKind = [...groupBy(leads, l => l.kind)].map(([label, group]) => row(label, group))
    .sort((a, b) => Number(a.label === 'Other') - Number(b.label === 'Other') || b.leads - a.leads || a.label.localeCompare(b.label));
  return { leads, wroteFirst, byTries, byKind };
}
