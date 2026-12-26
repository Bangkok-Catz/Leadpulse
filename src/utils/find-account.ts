// ─── Find anyone ───
// Pure. One search over accounts and the people saved at them: by name, by a person's name,
// or by a phone, email, LINE, Instagram or WhatsApp, on one channel or all of them. Thai is matched
// as written; accents are ignored.

import type { Company, Contact, Deal } from '@/types/crm';
import { channelsOf, type ChannelKey } from './contact-channels';
import { isCompanyRoute } from './contact-identity';
import { phoneDigits, sameBusiness } from './lead-apply';
import { companiesOnChannel, mainChannel } from './main-channel';
import { openDealsOf } from './touch-form';

export interface Found {
  /** null only for a person saved without an account */
  company: Company | null;
  /** the person the search matched, if it matched a person */
  person: Contact | null;
  /** the account's open deal, the one due soonest */
  deal: Deal | null;
}

const plain = (value: string | null | undefined) =>
  (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().trim();

const startsAWord = (text: string, query: string) => ` ${text}`.includes(` ${query}`);

/** The parts of an address that name someone: ".com" and "lin.ee/" are in too many to mean anything. */
const emailNames = (email: string | null | undefined) => {
  const [local, domain = ''] = plain(email).split('@');
  return [local, domain.split('.')[0]];
};
const lineName = (line: string | null | undefined) => plain(line).replace(/(https?:\/\/)?((page\.)?line\.me|lin\.ee)\/(r\/ti\/p\/)?/, '');

function personMatches(contact: Contact, query: string): boolean {
  const handle = query.replace(/^@/, '');
  if (!handle) return false;
  if ([plain(contact.name), plain(contact.job_title), ...emailNames(contact.email), lineName(contact.line), plain(contact.instagram)].some(value => value.includes(handle))) return true;
  if (/[@./]/.test(handle) && [contact.email, contact.line].some(value => plain(value).includes(handle))) return true;
  const digits = phoneDigits(query);
  return digits.length >= 4 && [contact.phone, contact.phone_second, contact.whatsapp].some(value => phoneDigits(value).includes(digits));
}

/** True when a person is found by what was typed: their name, role, number, email or handle. */
export const personFound = (contact: Contact, typed: string) => personMatches(contact, plain(typed));

/** Deals whose people, or whose account's people, are found by what was typed. */
export function dealsByPerson(typed: string, deals: readonly Deal[], contacts: readonly Contact[]): Set<string> {
  const query = plain(typed);
  if (!query) return new Set();
  const people = new Set<string>();
  const accounts = new Set<string>();
  for (const contact of contacts) {
    if (!personMatches(contact, query)) continue;
    people.add(contact.id);
    if (contact.company_id) accounts.add(contact.company_id);
  }
  return new Set(deals.filter(deal => (deal.company_id && accounts.has(deal.company_id)) || (deal.contact_ids ?? []).some(id => people.has(id))).map(deal => deal.id));
}

export function findAccounts(input: {
  query: string;
  companies: readonly Company[];
  contacts: readonly Contact[];
  deals: readonly Deal[];
  /** only accounts on this channel: every one of them, not the first few */
  channel?: ChannelKey | null;
  limit?: number;
}): Found[] {
  const { contacts: everyone, deals, channel = null, limit = channel ? Infinity : 6 } = input;
  const reachable = channel ? companiesOnChannel(channel, input.companies, everyone) : null;
  const companies = reachable ? input.companies.filter(company => reachable.has(company.id)) : input.companies;
  const contacts = channel ? everyone.filter(contact => contact.company_id || channelsOf(contact)[channel]) : everyone;
  const query = plain(input.query);
  const found = (company: Company | null, person: Contact | null): Found =>
    ({ company, person, deal: openDealsOf(company?.id, deals)[0] ?? null });
  const latestFirst = (a: Company, b: Company) =>
    (b.last_contact_date ?? '').localeCompare(a.last_contact_date ?? '') || a.name.localeCompare(b.name);

  // On one channel: the accounts Pat put there first, then those that only have it on file.
  if (!query && channel) {
    return [...companies]
      .sort((a, b) => Number(mainChannel(b) === channel) - Number(mainChannel(a) === channel) || latestFirst(a, b))
      .slice(0, limit).map(company => found(company, null));
  }
  // Nothing typed: the accounts Pat was last in touch with.
  if (!query) {
    return companies.filter(company => company.last_contact_date).sort(latestFirst).slice(0, limit).map(company => found(company, null));
  }

  const byCompany = new Map<string, Contact[]>();
  for (const contact of contacts) {
    if (contact.company_id) byCompany.set(contact.company_id, [...(byCompany.get(contact.company_id) ?? []), contact]);
  }

  const words = query.split(/\s+/);
  const ranked: { rank: number; row: Found }[] = [];
  for (const company of companies) {
    const name = plain(company.name);
    const people = byCompany.get(company.id) ?? [];
    if (name.startsWith(query)) ranked.push({ rank: 0, row: found(company, null) });
    else if (startsAWord(name, query)) ranked.push({ rank: 1, row: found(company, null) });
    else if (name.includes(query)) ranked.push({ rank: 2, row: found(company, null) });
    else {
      const person = people.find(contact => personMatches(contact, query));
      if (person) ranked.push({ rank: 3, row: found(company, isCompanyRoute(person) ? null : person) });
      else if (words.length > 1) {
        // "crumb nok": each word may come from the account or from someone there.
        const everything = [name, ...people.map(contact => plain(contact.name))].join(' ');
        if (words.every(word => everything.includes(word))) {
          ranked.push({ rank: 4, row: found(company, people.find(contact => !isCompanyRoute(contact) && words.some(word => plain(contact.name).includes(word))) ?? null) });
        }
      }
    }
  }
  for (const contact of contacts) {
    if (!contact.company_id && personMatches(contact, query)) ranked.push({ rank: 3, row: found(null, contact) });
  }

  return ranked
    .sort((a, b) => a.rank - b.rank
      || Number(Boolean(b.row.deal)) - Number(Boolean(a.row.deal))
      || (a.row.company && b.row.company ? latestFirst(a.row.company, b.row.company) : Number(Boolean(b.row.company)) - Number(Boolean(a.row.company))))
    .slice(0, limit)
    .map(entry => entry.row);
}

/** True when what was typed could be a new account: two letters or more, and no account by that name. */
export function canAdd(query: string, companies: readonly Company[]): boolean {
  return query.trim().length >= 2 && !companies.some(company => sameBusiness(company.name, query.trim()) || plain(company.name) === plain(query));
}
