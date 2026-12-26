import { describe, expect, it } from 'vitest';
import type { Company, Contact } from '@/types/crm';
import { channelProblem, companiesOnChannel, mainChannel, onChannel, savedOn } from './main-channel';

const contact = (id: string, over: Partial<Contact> = {}) =>
  ({ id, company_id: 'c1', name: 'Nok Example', identity_quality: 'named', line: null, phone: null, email: null, ...over } as unknown as Contact);
const shop = (over: Partial<Contact> = {}) => contact('r1', { name: 'Shop', identity_quality: 'company_route', ...over });

describe('main channel', () => {
  it('is only what was set, and nothing the app does not know', () => {
    expect(mainChannel({ main_channel: 'line' })).toBe('line');
    expect(mainChannel({ main_channel: null })).toBeNull();
    expect(mainChannel({ main_channel: 'fax' as never })).toBeNull();
    expect(mainChannel(undefined)).toBeNull();
  });

  it('opens a person before the shop, and nothing when neither has it', () => {
    const contacts = [shop({ phone: '021234567' }), contact('p1', { phone: '0812345678' })];
    expect(savedOn('phone', contacts)).toMatchObject({ contact: { id: 'p1' }, value: '0812345678' });
    expect(savedOn('phone', [shop({ phone: '021234567' })])?.contact.id).toBe('r1');
    expect(savedOn('instagram', contacts)).toBeNull();
  });
});

describe('finding accounts by channel', () => {
  const withBoth = [contact('p1', { line: '@nok', email: 'nok@example.test' })];

  it('uses the main channel once set, and every saved one until then', () => {
    expect(onChannel('email', { main_channel: null }, withBoth)).toBe(true);
    expect(onChannel('line', { main_channel: null }, withBoth)).toBe(true);
    expect(onChannel('email', { main_channel: 'line' }, withBoth)).toBe(false);
    expect(onChannel('instagram', { main_channel: 'instagram' }, withBoth)).toBe(true);
    expect(onChannel('all', { main_channel: 'line' }, [])).toBe(true);
  });

  it('finds the ones with no main channel', () => {
    expect(onChannel('unset', { main_channel: null }, withBoth)).toBe(true);
    expect(onChannel('unset', { main_channel: 'line' }, [])).toBe(false);
  });

  it('lists the accounts by id', () => {
    const companies = [{ id: 'c1', main_channel: null }, { id: 'c2', main_channel: 'line' }, { id: 'c3', main_channel: null }] as Company[];
    expect([...companiesOnChannel('line', companies, withBoth)]).toEqual(['c1', 'c2']);
  });
});

describe('what was typed', () => {
  it('says when it cannot work, and takes any LINE name', () => {
    expect(channelProblem('email', 'nok@')).toBe('That is not a full email address.');
    expect(channelProblem('phone', '12')).toBe('That number looks too short.');
    expect(channelProblem('email', 'nok@example.test')).toBeNull();
    expect(channelProblem('line', 'nok bakery')).toBeNull();
    expect(channelProblem('phone', '')).toBeNull();
  });
});
