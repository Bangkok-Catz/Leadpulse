// ─── The message a step starts from ───
// Pure. Picks the situation, language, person and wording for a deal: what the Draft box opens
// with, and what the morning Telegram message carries under each step, so the phone and the app
// never say different things. Nothing here sends anything.

import type { Company, Contact, Deal, Meeting } from '@/types/crm';
import { getWorkflowAction } from './deal-workflow';
import { isBuyerReplyRow, unansweredChaseCount } from './interaction-event';
import { draftRecipient } from './lead-brief';
import { CHAT_APPS } from './main-channel';
import {
  buildDraft, defaultDraftLanguage, defaultTemplateKind, hasBlanks, isDairyFreeAccount, isTradeAccount, nudgeStep,
  type DraftLanguage, type TemplateKind,
} from './message-templates';
import { bestRoute, hasGoneQuiet } from './prospecting';
import type { QuestSeed } from './quests';

export interface DraftStart {
  person: Contact | null;
  email: string | null;
  phone: string | null;
  kind: TemplateKind;
  language: DraftLanguage;
  application: string;
  /** which of the four nudges */
  step: number;
  trade: boolean;
  dairyFree: boolean;
  /** it goes to the shop's own LINE, Instagram or WhatsApp, not to a person */
  viaShop: boolean;
}

/** Who a deal's message goes to, and what it starts as. */
export function draftStart(input: {
  deal: Deal;
  company?: Company;
  contacts: readonly Contact[];
  sendCount?: number;
  quiet?: boolean;
}): DraftStart {
  const { deal, company, contacts, sendCount = 0, quiet = false } = input;
  // A person on the deal, else the account's decision maker: an owner saved from the owner
  // search is not linked to the deal, and the message should still be written to them. Channels
  // may come from the account's routes (info@, front desk) when the person has none.
  const person = draftRecipient(deal, company, contacts);
  const onDeal = contacts.filter(c => (deal.contact_ids ?? []).includes(c.id));
  const atCompany = company ? contacts.filter(c => c.company_id === company.id) : [];
  const pool = [...(person ? [person] : []), ...onDeal, ...atCompany];
  const phone = pool.find(c => c.phone?.trim())?.phone?.trim() ?? null;
  const route = company ? bestRoute(company, [...contacts]) : null;
  return {
    person,
    email: pool.find(c => c.email?.trim())?.email?.trim() ?? null,
    phone,
    kind: defaultTemplateKind({
      lane: getWorkflowAction(deal), companyStatus: company?.status, sampleStatus: deal.sample_status, sendCount, quiet,
    }),
    language: defaultDraftLanguage({
      contactLanguage: person?.outreach_language, buyerReply: deal.buyer_reply, contactName: person?.name, contactPhone: phone, company,
    }),
    application: company?.what_they_make ?? '',
    step: nudgeStep(sendCount),
    trade: isTradeAccount(company),
    dairyFree: isDairyFreeAccount(company),
    viaShop: route?.kind === 'shop' && route.channel !== undefined && CHAT_APPS.includes(route.channel),
  };
}

/** What goes under a step in the morning message: a draft to copy, or why there is none. */
export type RunDraft = { body: string; blanks: string[] } | { note: string };

const BLANK = /\[[^\]\n]+\]/g;

/**
 * The draft for one step of the run, or null when the step is not a message (a call, a visit, a
 * sample to send, funding). A buyer who has written back gets no ready draft: a first message or a
 * "following up on my message" would ignore what they said.
 */
export function draftForStep(seed: QuestSeed, input: {
  deals: readonly Deal[];
  companies: ReadonlyMap<string, Company>;
  contacts: readonly Contact[];
  meetings: readonly Meeting[];
  today: string;
}): RunDraft | null {
  const { source } = seed;
  if (seed.held || !seed.quick || (seed.quick.primary !== 'dm' && seed.quick.primary !== 'email')) return null;
  if (source.type === 'funding') return null;
  if (source.type === 'waiting') return { note: 'They wrote back: answer what they said' };

  const company = seed.companyId ? input.companies.get(seed.companyId) : undefined;
  let deal: Deal | null;
  let sendCount = 0;
  let quiet = false;
  if (source.type === 'lead') {
    deal = source.lead.deal;
    sendCount = source.lead.touches;
    quiet = hasGoneQuiet(source.lead.lastTouch, input.today);
  } else if (source.type === 'followup') {
    deal = source.deal;
    if (deal) sendCount = unansweredChaseCount([...input.meetings], deal.id);
  } else {
    // A customer check-in has no open deal: the account's latest one carries the product and people.
    deal = input.deals.filter(d => d.company_id === seed.companyId).sort((a, b) => (b.updated_at ?? '').localeCompare(a.updated_at ?? ''))[0] ?? null;
  }
  if (!deal) return null;

  const start = draftStart({ deal, company, contacts: input.contacts, sendCount, quiet });
  const kind = source.type === 'checkin' ? 'check_in' : start.kind;
  if (source.type === 'followup') {
    const { id } = deal;
    const answered = Boolean(deal.buyer_reply?.trim()) || input.meetings.some(m => m.deal_id === id && isBuyerReplyRow(m));
    if ((kind === 'first_approach' && getWorkflowAction(deal) !== 'outreach') || (answered && (kind === 'first_approach' || kind === 'nudge'))) {
      return { note: 'No ready draft for this one: open the deal' };
    }
  }
  const { body } = buildDraft({
    kind, language: start.language, companyName: company?.name ?? deal.client ?? '', contactName: start.person?.name,
    product: deal.product, application: start.application, trade: start.trade, dairyFree: start.dairyFree, viaShop: start.viaShop, sendCount: start.step,
  });
  return { body, blanks: hasBlanks(body) ? [...new Set(body.match(BLANK) ?? [])] : [] };
}
