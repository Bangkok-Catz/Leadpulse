import { describe, expect, it } from 'vitest';
import type { Company, Contact, Deal } from '@/types/crm';
import { canAdd, dealsByPerson, findAccounts, personFound } from './find-account';

const companies = [
  { id: 'c1', name: 'Test Crumb Bakery', last_contact_date: '2026-12-20' },
  { id: 'c2', name: 'Crumb & Co', last_contact_date: '2026-12-24' },
  { id: 'c3', name: 'Crème Test House', last_contact_date: null },
  { id: 'c4', name: 'ร้านทดสอบ', last_contact_date: null },
] as Company[];
const contacts = [
  { id: 'p1', name: 'Nok Example', company_id: 'c1', identity_quality: 'named', phone: '+66 81-234 5678' },
  { id: 'p2', name: 'Crumb & Co LINE', company_id: 'c2', identity_quality: 'company_route', line: 'crumbtest' },
  { id: 'p3', name: 'Solo Example', company_id: null, identity_quality: 'named' },
] as unknown as Contact[];
const deals = [{ id: 'd1', company_id: 'c1', stage: 'contacted', followup_date: null, updated_at: '' }] as Deal[];
const find = (query: string) => findAccounts({ query, companies, contacts, deals }).map(row => [row.company?.id ?? null, row.person?.id ?? null]);

describe('finding by handle and channel', () => {
  const handles = [
    { id: 'h1', name: 'May Example', company_id: 'c1', identity_quality: 'named', instagram: 'maytest', email: 'may@crumbtest.com', line: 'https://line.me/ti/p/abc' },
  ] as unknown as Contact[];

  it('finds a person by Instagram, email name or number, not by the ".com" everyone has', () => {
    expect(personFound(handles[0], '@maytest')).toBe(true);
    expect(personFound(handles[0], 'crumbtest')).toBe(true);
    expect(personFound(handles[0], 'may@crumbtest.com')).toBe(true);
    expect(personFound(handles[0], 'com')).toBe(false);
    expect(personFound(handles[0], 'line')).toBe(false);
    expect(personFound(contacts[0], '081-234')).toBe(true);
  });

  it('finds a deal by someone at its account', () => {
    expect([...dealsByPerson('maytest', deals, handles)]).toEqual(['d1']);
    expect(dealsByPerson('  ', deals, handles).size).toBe(0);
  });

  it('lists everyone on one channel, the ones set to it first', () => {
    const set = companies.map(c => (c.id === 'c4' ? { ...c, main_channel: 'line' as const } : c));
    const ids = (query: string) => findAccounts({ query, companies: set, contacts, deals, channel: 'line' }).map(row => row.company?.id);
    expect(ids('')).toEqual(['c4', 'c2']);
    expect(ids('crumb')).toEqual(['c2']);
  });
});

describe('find anyone', () => {
  it('puts names that start with the search first', () => {
    expect(find('crumb')).toEqual([['c2', null], ['c1', null]]);
  });

  it('finds an account by someone there, their phone, or a LINE name', () => {
    expect(find('nok')).toEqual([['c1', 'p1']]);
    expect(find('081 234')).toEqual([['c1', 'p1']]);
    expect(find('crumbtest')).toEqual([['c2', null]]);
    expect(find('bakery nok')).toEqual([['c1', 'p1']]);
  });

  it('ignores accents and reads Thai as written', () => {
    expect(find('creme')).toEqual([['c3', null]]);
    expect(find('ทดสอบ')).toEqual([['c4', null]]);
  });

  it('finds a person saved without an account', () => {
    expect(find('solo')).toEqual([[null, 'p3']]);
  });

  it('shows the latest contacted accounts before anything is typed, with their open deal', () => {
    expect(find('')).toEqual([['c2', null], ['c1', null]]);
    expect(findAccounts({ query: 'test crumb', companies, contacts, deals })[0].deal?.id).toBe('d1');
  });

  it('offers to add only a name that is not there', () => {
    expect(canAdd('Crumble', companies)).toBe(true);
    expect(canAdd('Crumb', companies)).toBe(false); // the same business as Crumb & Co
    expect(canAdd('crumb & co', companies)).toBe(false);
    expect(canAdd('Creme test house', companies)).toBe(false);
    expect(canAdd('C', companies)).toBe(false);
  });
});
