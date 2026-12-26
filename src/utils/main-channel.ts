// ─── The main channel: where Pat and an account actually talk ───
// Pure. A contact can hold a LINE, an Instagram, a phone and an email at once: ways an account
// could be reached, not where the conversation is. companies.main_channel is Pat's own answer
// (Pat, 2026-12-26: "since it's very fragmented … I get lost sometimes when I search for the
// lead"). null = not set. It is never filled in for him; the ways on file only stand in for it.

import type { Company, Contact } from '../types/crm';
import { CHANNEL_LABEL, CHANNEL_ORDER, channelLink, channelsOf, type ChannelKey } from './contact-channels.ts';
import { isCompanyRoute } from './contact-identity.ts';

/** One word each, as a button says it. */
export const CHANNEL_WORD: Record<ChannelKey, string> = { ...CHANNEL_LABEL, phone: 'Phone', email: 'Email' };

export const CHAT_APPS: readonly ChannelKey[] = ['line', 'instagram', 'whatsapp'];

export const isChannel = (value: unknown): value is ChannelKey =>
  typeof value === 'string' && (CHANNEL_ORDER as readonly string[]).includes(value);

type WithChannel = Pick<Company, 'main_channel'>;

export const mainChannel = (company: WithChannel | null | undefined): ChannelKey | null =>
  (isChannel(company?.main_channel) ? company.main_channel : null);

/** What is saved for an account on one channel: a person's own first, then the shop's. */
export function savedOn(channel: ChannelKey, contacts: readonly Contact[]): { contact: Contact; value: string; link: string | null } | null {
  const inOrder = [...contacts.filter(c => !isCompanyRoute(c)), ...contacts.filter(isCompanyRoute)];
  for (const contact of inOrder) {
    const value = channelsOf(contact)[channel];
    if (value) return { contact, value, link: channelLink(channel, value) };
  }
  return null;
}

/* ── Finding accounts by channel ─────────────────────────────────────────── */

export type ChannelFilter = 'all' | ChannelKey | 'unset';

export const CHANNEL_FILTERS: { value: ChannelFilter; label: string }[] = [
  { value: 'all', label: 'Any channel' },
  ...CHANNEL_ORDER.map(value => ({ value, label: CHANNEL_WORD[value] })),
  { value: 'unset', label: 'Channel not set' },
];

/**
 * True when an account is found under a channel. Its main channel decides; until one is set,
 * every channel saved for it counts, so a lead is not hidden just because nobody chose yet.
 */
export function onChannel(filter: ChannelFilter, company: WithChannel, contacts: readonly Contact[]): boolean {
  if (filter === 'all') return true;
  const main = mainChannel(company);
  if (filter === 'unset') return main === null;
  return main ? main === filter : contacts.some(contact => channelsOf(contact)[filter]);
}

/** The accounts under a channel, by id. */
export function companiesOnChannel(
  filter: ChannelFilter,
  companies: readonly Pick<Company, 'id' | 'main_channel'>[],
  contacts: readonly Contact[],
): Set<string> {
  const byCompany = new Map<string, Contact[]>();
  for (const contact of contacts) {
    if (!contact.company_id) continue;
    const list = byCompany.get(contact.company_id);
    if (list) list.push(contact); else byCompany.set(contact.company_id, [contact]);
  }
  return new Set(companies.filter(company => onChannel(filter, company, byCompany.get(company.id) ?? [])).map(company => company.id));
}

/* ── Typing it in ────────────────────────────────────────────────────────── */

export const CHANNEL_ASK: Record<ChannelKey, string> = {
  line: 'LINE ID or link', instagram: 'Instagram name', whatsapp: 'WhatsApp number', phone: 'Phone number', email: 'Email address',
};

/** What looks wrong with a value, or null. A LINE name has no fixed form, so it is taken as typed. */
export function channelProblem(channel: ChannelKey, value: string): string | null {
  if (!value.trim() || channel === 'line' || channelLink(channel, value)) return null;
  return channel === 'email' ? 'That is not a full email address.'
    : channel === 'instagram' ? 'That is not an Instagram name.'
      : 'That number looks too short.';
}
