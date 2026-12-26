import { describe, expect, it } from 'vitest';
import type { Deal } from '@/types/crm';
import { DEFAULT_DEAL_SORT, nextDateOf, nextDealSort, sortDealRows, type DealSort } from './deal-sort';

const row = (name: string, over: Partial<Deal> = {}, notStarted = false) => {
  const deal = { id: name, title: `${name} — Butter`, stage: 'contacted', workflow_action: 'reply', followup_date: null, value: null, priority: 'medium', ...over } as Deal;
  return { name, deal, next: nextDateOf(deal, notStarted) };
};
const rows = [
  row('Won Shop', { stage: 'closed_won', workflow_action: 'success', value: 5000, followup_date: '2026-12-01' }),
  row('banana Bar', { workflow_action: 'sample', followup_date: '2026-12-30', value: 12000, priority: 'low' }),
  row('Alpha 10', { workflow_action: 'outreach', stage: 'research' }),
  row('Alpha 2', { workflow_action: 'outreach', stage: 'research', followup_date: '2026-12-20', priority: 'high' }),
  row('Cafe Parked', { workflow_action: 'parked', followup_date: '2027-02-01' }),
];
const order = (sort: DealSort) => sortDealRows(rows, sort).map(r => r.name);

describe('sorting the Pipeline table', () => {
  it('starts with the soonest date; no date, or a won deal\'s old one, comes last', () => {
    expect(order(DEFAULT_DEAL_SORT)).toEqual(['Alpha 2', 'banana Bar', 'Cafe Parked', 'Alpha 10', 'Won Shop']);
  });

  it('keeps blanks last when turned around', () => {
    expect(order({ key: 'next', down: true })).toEqual(['Cafe Parked', 'banana Bar', 'Alpha 2', 'Alpha 10', 'Won Shop']);
    expect(order({ key: 'value', down: true })).toEqual(['banana Bar', 'Won Shop', 'Alpha 2', 'Cafe Parked', 'Alpha 10']);
    expect(order({ key: 'value', down: false })).toEqual(['Won Shop', 'banana Bar', 'Alpha 2', 'Cafe Parked', 'Alpha 10']);
  });

  it('gives a lead nobody has contacted no date, as on the board', () => {
    const lead = row('Aaa Lead', { workflow_action: 'outreach', stage: 'research', followup_date: '2026-09-01' }, true);
    expect(sortDealRows([lead, ...rows], DEFAULT_DEAL_SORT).map(r => r.name)).toEqual(['Alpha 2', 'banana Bar', 'Cafe Parked', 'Aaa Lead', 'Alpha 10', 'Won Shop']);
  });

  it('sorts stages along the journey, then parked and closed', () => {
    expect(order({ key: 'stage', down: false })).toEqual(['Alpha 2', 'Alpha 10', 'banana Bar', 'Cafe Parked', 'Won Shop']);
  });

  it('sorts names whatever their capitals, with numbers in number order', () => {
    expect(order({ key: 'deal', down: false })).toEqual(['Alpha 2', 'Alpha 10', 'banana Bar', 'Cafe Parked', 'Won Shop']);
  });

  it('puts high priority first', () => {
    expect(order({ key: 'priority', down: false })[0]).toBe('Alpha 2');
    expect(order({ key: 'priority', down: false }).at(-1)).toBe('banana Bar');
  });

  it('turns around on a second tap, and starts each column at its useful end', () => {
    expect(nextDealSort(DEFAULT_DEAL_SORT, 'next')).toEqual({ key: 'next', down: true });
    expect(nextDealSort(DEFAULT_DEAL_SORT, 'value')).toEqual({ key: 'value', down: true });
    expect(nextDealSort(DEFAULT_DEAL_SORT, 'deal')).toEqual({ key: 'deal', down: false });
  });

  it('leaves the list it was given alone', () => {
    const before = rows.map(r => r.name);
    sortDealRows(rows, { key: 'deal', down: true });
    expect(rows.map(r => r.name)).toEqual(before);
  });
});
