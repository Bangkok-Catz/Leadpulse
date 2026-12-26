// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Deal } from '@/types/crm';
import DealsTable from './DealsTable';

const TODAY = '2026-12-23'; // a Wednesday
const deal = (client: string, over: Partial<Deal> = {}) => ({
  id: client, title: `${client} — Butter`, client, company_id: null, contact_ids: [], stage: 'contacted', workflow_action: 'sample',
  followup_date: null, value: null, priority: 'medium', product: 'Butter', next_action: '', ...over,
}) as unknown as Deal;

const DEALS = [
  deal('Won Shop', { stage: 'closed_won', workflow_action: 'success', value: 5000, followup_date: '2026-12-01' }),
  deal('Later Cafe', { followup_date: '2027-01-02', value: 12000 }),
  deal('Late Hotel', { followup_date: '2026-12-21', product: 'Condensed milk' }),
  deal('Dateless Deli', { priority: 'high' }),
];

const show = (deals = DEALS, onOpen = vi.fn()) => {
  render(<DealsTable deals={deals} totalCount={deals.length} searchQuery="" contacts={[]} companies={[]} meetings={[]} today={TODAY} onOpen={onOpen} />);
  return onOpen;
};
const rows = () => screen.getAllByRole('row').slice(1);
const names = () => rows().map(row => DEALS.find(d => row.textContent?.includes(d.client))?.client);
const heading = (name: string) => screen.getByRole('columnheader', { name });

afterEach(cleanup);

describe('the Pipeline table', () => {
  it('opens on what is due first, with the heading saying so', () => {
    show();
    expect(names()).toEqual(['Late Hotel', 'Later Cafe', 'Dateless Deli', 'Won Shop']);
    expect(heading('Next').getAttribute('aria-sort')).toBe('ascending');
    expect(heading('Deal').getAttribute('aria-sort')).toBeNull();
  });

  it('sorts by the heading tapped, and turns around on a second tap', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Value' }));
    expect(names().slice(0, 2)).toEqual(['Later Cafe', 'Won Shop']);
    expect(heading('Value').getAttribute('aria-sort')).toBe('descending');
    expect(heading('Next').getAttribute('aria-sort')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Value' }));
    expect(names().slice(0, 2)).toEqual(['Won Shop', 'Later Cafe']);
    expect(heading('Value').getAttribute('aria-sort')).toBe('ascending');
  });

  it('says how late, when, or nothing for a closed deal', () => {
    show();
    const row = (name: string) => within(rows()[names().indexOf(name)]);
    expect(row('Late Hotel').getByText('2d late')).toBeTruthy();
    expect(row('Later Cafe').getByText('2 Jan')).toBeTruthy();
    expect(row('Later Cafe').getByText('฿12,000')).toBeTruthy();
    expect(row('Won Shop').getByText('Won')).toBeTruthy();
    expect(row('Won Shop').getByLabelText('No date')).toBeTruthy();
  });

  it('shows no date on a lead nobody has contacted, and lists it after the dated ones', () => {
    const lead = deal('Lead Bakery', { stage: 'research', workflow_action: 'outreach', followup_date: '2026-09-01' });
    show([lead, ...DEALS]);
    const line = rows().findIndex(row => row.textContent?.includes('Lead Bakery'));
    expect(line).toBeGreaterThan(1);
    expect(within(rows()[line]).getByLabelText('No date')).toBeTruthy();
  });

  it('opens a deal by tap or by keyboard', () => {
    const onOpen = show();
    fireEvent.click(rows()[0]);
    fireEvent.keyDown(rows()[1], { key: 'Enter' });
    expect(onOpen.mock.calls.map(call => call[0])).toEqual(['Late Hotel', 'Later Cafe']);
  });
});
