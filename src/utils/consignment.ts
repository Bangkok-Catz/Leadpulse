// ─── Consignment ───
// Pure. Goods left at a shop are won but not sold: they count as out until the shop reports
// what sold. A win's value is always what sold so far plus what is still out, so This week's
// won total, Sales and the deal agree.

import type { Deal } from '@/types/crm';
import { readBaht } from './baht';
import { formatBaht } from './format';

/** Activity entries Undo has to treat differently from a plain edit. */
export const CONSIGNMENT_SOLD_LABEL = '🧾 Consignment sold';
export const PUT_ON_CONSIGNMENT_LABEL = '🧺 Put on consignment';

const round = (amount: number) => Math.round(amount * 100) / 100;

/** Baht still at the shop; 0 for anything that is not a won consignment. */
export const stillOut = (deal: Pick<Deal, 'stage' | 'consignment_out'>): number =>
  deal.stage === 'closed_won' ? Number(deal.consignment_out ?? 0) : 0;

export const isConsignment = (deal: Pick<Deal, 'stage' | 'consignment_out'>): boolean =>
  deal.stage === 'closed_won' && deal.consignment_out != null;

export const soldSoFar = (deal: Pick<Deal, 'stage' | 'value' | 'consignment_out'>): number =>
  isConsignment(deal) ? Math.max(0, round(Number(deal.value ?? 0) - stillOut(deal))) : 0;

/** Every deal with goods out, the longest out first. */
export function outOnConsignment(deals: Deal[]): Deal[] {
  return deals.filter(deal => stillOut(deal) > 0).sort((a, b) => (a.close_date ?? '').localeCompare(b.close_date ?? ''));
}

export const outTotal = (deals: Deal[]): number => round(deals.reduce((sum, deal) => sum + stillOut(deal), 0));

export interface ConsignmentReport {
  sold: number;
  /** goods the shop gave back: they leave the win, since they were never sold */
  returned: number;
  updates: { consignment_out: number; value?: number };
}

/** Reads what Pat typed in "What sold?". `rest` is what happened to whatever did not sell. */
export function buildReport(
  deal: Pick<Deal, 'stage' | 'value' | 'consignment_out'>,
  typed: string,
  rest: 'stays' | 'back',
): { ok: true; report: ConsignmentReport } | { ok: false; error: string } {
  const out = stillOut(deal);
  const amount = readBaht(typed);
  if (!amount.ok) return amount;
  const sold = amount.value ?? 0;
  if (sold > out) return { ok: false, error: `Only ${formatBaht(out)} is out there.` };
  if (sold === 0 && rest === 'stays') return { ok: false, error: 'Type how much sold.' };
  const returned = rest === 'back' ? round(out - sold) : 0;
  return {
    ok: true,
    report: {
      sold,
      returned,
      updates: {
        consignment_out: round(out - sold - returned),
        ...(returned > 0 && { value: round(Number(deal.value ?? out) - returned) }),
      },
    },
  };
}

/** Correcting a consignment's value moves what is out by the same amount; what sold stays. */
export function outAfterValueEdit(deal: Pick<Deal, 'stage' | 'value' | 'consignment_out'>, value: number | null): number {
  return Math.max(0, round(Number(value ?? 0) - soldSoFar(deal)));
}
