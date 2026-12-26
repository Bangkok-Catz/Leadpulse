'use client';

import { useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { ArrowDown, ArrowUp, CircleCheck, CircleX, SignalHigh, SignalLow, SignalMedium } from 'lucide-react';
import type { Company, Contact, Deal, Meeting } from '@/types/crm';
import { ChannelMark } from '@/components/channel/MainChannel';
import CompanyLogo from '@/components/CompanyLogo';
import LaneIcon from '@/components/LaneIcon';
import { PRIORITY_CLASSES, PRIORITY_LABELS, buildDealCardPresentation, nudgeChipLabel, productNote, type DealCardPresentation } from '@/utils/deal-card';
import { DEFAULT_DEAL_SORT, nextDateOf, nextDealSort, sortDealRows, type DealSort, type DealSortKey } from '@/utils/deal-sort';
import { WORKFLOW_BY_ID, deriveNudge, formatDerivedNudgeBadge, getWorkflowAction, outboundSendCountForDeal } from '@/utils/deal-workflow';
import { formatBaht } from '@/utils/format';
import { splitToContact } from '@/utils/to-contact';
import { dueStateFor } from './board-view';

const PRIORITY_ICON = { high: SignalHigh, medium: SignalMedium, low: SignalLow } as const;

/** A phone has room for the first four; priority joins on a wider screen. */
const COLUMNS: { key: DealSortKey; label: string; className: string }[] = [
  { key: 'deal', label: 'Deal', className: 'pl-3 sm:pl-4' },
  { key: 'stage', label: 'Step', className: 'w-[5.75rem] sm:w-44' },
  { key: 'next', label: 'Next', className: 'w-[3.75rem] sm:w-28' },
  { key: 'value', label: 'Value', className: 'w-[4.5rem] pr-3 text-right sm:w-32 sm:pr-8' },
  { key: 'priority', label: 'Priority', className: 'hidden sm:table-cell sm:w-32 sm:pr-4' },
];
const CELL = Object.fromEntries(COLUMNS.map(column => [column.key, clsx('py-2.5 align-middle', column.className)])) as Record<DealSortKey, string>;

/** One stage per deal, the board's: its lane, or Won / Lost once it is closed. */
function StageCell({ deal }: { deal: Deal }) {
  if (deal.stage === 'closed_won' || deal.stage === 'closed_lost') {
    const won = deal.stage === 'closed_won';
    const Icon = won ? CircleCheck : CircleX;
    return (
      <span className={clsx('flex items-center gap-1.5 text-xs', won ? 'text-clay-teal dark:text-clay-mint' : 'text-clay-muted')}>
        <Icon className="mx-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{won ? 'Won' : 'Lost'}
      </span>
    );
  }
  const lane = WORKFLOW_BY_ID[getWorkflowAction(deal)];
  return (
    <span className="flex items-center gap-1.5 text-xs text-clay-body"><LaneIcon lane={lane.id} className="h-[18px] w-[18px] shrink-0 text-clay-ink" />{lane.shortLabel}</span>
  );
}

/** "6d late", "Today" or "2 Jan". */
function NextCell({ date, timing }: { date: string | null; timing: DealCardPresentation['timing'] }) {
  if (!date) return <span className="text-clay-muted-soft" aria-label="No date">–</span>;
  if (timing.tone === 'overdue') return <span className="font-medium text-clay-error">{timing.date ? `${timing.date} late` : timing.label}</span>;
  if (timing.tone === 'today') return <span className="font-medium text-clay-ink">Today</span>;
  return <>{new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</>;
}

function PriorityIcon({ priority }: { priority: Deal['priority'] }) {
  const Icon = PRIORITY_ICON[priority];
  return <Icon className="h-3 w-3" aria-hidden="true" />;
}

export default function DealsTable({
  deals,
  totalCount,
  searchQuery,
  contacts,
  companies,
  meetings,
  today,
  onOpen,
}: {
  deals: Deal[];
  totalCount: number;
  searchQuery: string;
  contacts: Contact[];
  companies: Company[];
  meetings: Meeting[];
  today: string;
  onOpen: (dealId: string) => void;
}) {
  const [sort, setSort] = useState<DealSort>(DEFAULT_DEAL_SORT);
  const box = useRef<HTMLDivElement>(null);

  const rows = useMemo(() => {
    const leads = new Set(splitToContact(deals, meetings).toContact.map(deal => deal.id));
    return deals.map(deal => {
      const card = buildDealCardPresentation(deal, contacts, companies, dueStateFor(deal, today), { today });
      const nudge = deriveNudge(deal, today, { sendCount: outboundSendCountForDeal(meetings, deal.id) });
      return {
        deal,
        card,
        name: card.companyName,
        next: nextDateOf(deal, leads.has(deal.id)),
        nudge: nudge ? nudgeChipLabel(formatDerivedNudgeBadge(nudge)) : null,
      };
    });
  }, [deals, contacts, companies, meetings, today]);
  const sorted = useMemo(() => sortDealRows(rows, sort), [rows, sort]);

  const sortBy = (key: DealSortKey) => {
    setSort(current => nextDealSort(current, key));
    // Sorted from halfway down the list, the answer is at the top.
    if (box.current && box.current.getBoundingClientRect().top < 0) box.current.scrollIntoView({ block: 'start' });
  };

  return (
    <>
      <p className="mb-2 text-xs text-clay-muted">Tap a heading to sort, a deal to open it.</p>
      {/* `clip`, not `auto`: a scroll box here would stop the headings from sticking to the page. */}
      <div ref={box} className="flex-1 scroll-mt-14 overflow-clip rounded-xl border border-clay-hairline bg-white dark:bg-clay-card lg:scroll-mt-0">
        {searchQuery.trim() !== '' && (
          <p data-table-search-note className="border-b border-clay-hairline px-3 py-2 text-[11px] text-clay-muted">
            Searching every deal for “{searchQuery.trim()}” — {deals.length} matching, {totalCount} in total.
          </p>
        )}
        <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left text-xs text-clay-muted">
              {COLUMNS.map(({ key, label, className }) => {
                const active = sort.key === key;
                const Arrow = sort.down ? ArrowDown : ArrowUp;
                return (
                  <th key={key} scope="col" aria-sort={active ? (sort.down ? 'descending' : 'ascending') : undefined} className={clsx('sticky top-0 z-10 border-b border-clay-hairline bg-white p-0 font-medium dark:bg-clay-card', className)}>
                    <button
                      type="button"
                      onClick={() => sortBy(key)}
                      className={clsx('inline-flex min-h-11 items-center gap-0.5 rounded transition-colors hover:text-clay-ink focus-visible:outline-2 focus-visible:outline-clay-teal', active && 'font-semibold text-clay-ink')}
                    >
                      {label}
                      {active && <Arrow className="h-3 w-3" aria-hidden="true" />}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr>td]:border-clay-hairline">
            {sorted.map(({ deal, name, next, card, nudge }) => {
              const product = productNote(deal.product);
              return (
                <tr
                  key={deal.id}
                  tabIndex={0}
                  onClick={() => onOpen(deal.id)}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onOpen(deal.id);
                    }
                  }}
                  className="cursor-pointer transition-colors hover:bg-clay-surface active:bg-clay-surface focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-clay-teal"
                >
                  <td className={CELL.deal}>
                    <div className="flex min-w-0 items-center gap-2.5 pr-2">
                      <span className="hidden shrink-0 sm:block"><CompanyLogo src={card.companyLogoUrl} name={name} id={deal.company_id} size={28} /></span>
                      <div className="min-w-0">
                        <p className="line-clamp-2 break-words font-medium leading-snug text-clay-ink">{name}</p>
                        <p className="flex min-w-0 items-center gap-2 text-[11px] text-clay-muted">
                          {card.channel && <ChannelMark channel={card.channel} />}
                          <span className="hidden truncate sm:block">{deal.title}</span>
                          {product && <span className="truncate sm:hidden">{product}</span>}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className={clsx(CELL.stage, 'pr-2')}>
                    <StageCell deal={deal} />
                    {nudge && <p className="mt-0.5 hidden text-[10px] text-clay-muted sm:block">{nudge}</p>}
                  </td>
                  <td className={clsx(CELL.next, 'whitespace-nowrap text-xs tabular-nums text-clay-body')}><NextCell date={next} timing={card.timing} /></td>
                  <td className={clsx(CELL.value, 'whitespace-nowrap text-xs tabular-nums text-clay-body')}>
                    {deal.value ? formatBaht(deal.value) : <span className="text-clay-muted-soft" aria-label="No value">–</span>}
                  </td>
                  <td className={CELL.priority}>
                    <span className={clsx('inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold', PRIORITY_CLASSES[deal.priority])}>
                      <PriorityIcon priority={deal.priority} />{PRIORITY_LABELS[deal.priority]}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
