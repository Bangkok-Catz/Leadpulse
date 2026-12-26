// ─── Sorting the Pipeline table ───
// Pure. One column at a time, its useful end first (soonest date, biggest value). A deal with
// nothing in that column stays last whichever way it is sorted, and ties go by the next date.

import type { Deal } from '@/types/crm';
import { JOURNEY_LANE_IDS, getWorkflowAction } from './deal-workflow';

export type DealSortKey = 'deal' | 'stage' | 'next' | 'value' | 'priority';
export interface DealSort { key: DealSortKey; down: boolean }

/** What needs doing first, as This week has it. */
export const DEFAULT_DEAL_SORT: DealSort = { key: 'next', down: false };

/** The same heading again turns it around; another one starts at its useful end. */
export function nextDealSort(current: DealSort, key: DealSortKey): DealSort {
  return current.key === key ? { key, down: !current.down } : { key, down: key === 'value' };
}

const isClosed = (deal: Pick<Deal, 'stage'>) => deal.stage === 'closed_won' || deal.stage === 'closed_lost';

/** One line of the table: the account's name and the date as it shows them. */
export interface DealRow { deal: Deal; name: string; next: string | null }

/** The date a deal waits on. As on the board, a lead nobody has contacted yet has none, nor has a won or lost deal. */
export function nextDateOf(deal: Pick<Deal, 'stage' | 'followup_date'>, notStarted: boolean): string | null {
  return notStarted || isClosed(deal) ? null : deal.followup_date || null;
}

const names = new Intl.Collator(['en', 'th'], { numeric: true, sensitivity: 'base' });
const PRIORITY: Record<Deal['priority'], number> = { high: 0, medium: 1, low: 2 };

/** Along the journey, then parked, won, lost. */
function stageRank(deal: Deal): number {
  const after = JOURNEY_LANE_IDS.length;
  if (deal.stage === 'closed_won') return after + 1;
  if (deal.stage === 'closed_lost') return after + 2;
  const lane = JOURNEY_LANE_IDS.indexOf(getWorkflowAction(deal));
  return lane < 0 ? after : lane;
}

const VALUE: Record<Exclude<DealSortKey, 'deal'>, (row: DealRow) => string | number | null> = {
  stage: row => stageRank(row.deal),
  next: row => row.next,
  value: row => row.deal.value || null,
  priority: row => PRIORITY[row.deal.priority] ?? null,
};

/** `rows` in the chosen order, as a new list. */
export function sortDealRows<Row extends DealRow>(rows: readonly Row[], sort: DealSort): Row[] {
  const by = (key: Exclude<DealSortKey, 'deal'>, down: boolean) => (a: Row, b: Row) => {
    const x = VALUE[key](a);
    const y = VALUE[key](b);
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (x < y ? -1 : 1) * (down ? -1 : 1);
  };
  const byName = (a: Row, b: Row) => names.compare(a.name, b.name) || names.compare(a.deal.title, b.deal.title);
  const chosen = sort.key === 'deal' ? (a: Row, b: Row) => byName(a, b) * (sort.down ? -1 : 1) : by(sort.key, sort.down);
  const soonest = by('next', false);
  return [...rows].sort((a, b) => chosen(a, b) || soonest(a, b) || byName(a, b));
}
