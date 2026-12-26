'use client';

// ─── What works: who answers, and after how many tries ───
// One finding, then a bar per number of tries (or kind of buyer): interested, no, quiet. The
// counting is utils/what-works.ts. The numbers are small, so the finding says so when it must.

import { useMemo, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { focusRing } from '@/components/GrowthRow';
import type { Company, Contact, Deal, Meeting } from '@/types/crm';
import { buildWhatWorks, kindFinding, triesFinding, type WorksRow } from '@/utils/what-works';

const card = 'min-w-0 rounded-xl border border-clay-hairline bg-white p-3.5 dark:bg-clay-card';
const INTERESTED = 'bg-zams-violet dark:bg-clay-lavender';
const NO = 'bg-[#8f8879]';
const QUIET = 'bg-clay-card dark:bg-clay-surface';

type By = 'tries' | 'kind';

export default function GrowthWorks({ companies, deals, contacts, meetings, firstOrders }: {
  companies: Company[]; deals: Deal[]; contacts: Contact[]; meetings: Meeting[];
  /** account id → day of its first order; null while Sales is loading */
  firstOrders: ReadonlyMap<string, string> | null;
}) {
  const [by, setBy] = useState<By>('tries');
  const works = useMemo(
    () => firstOrders && buildWhatWorks({ companies, deals, contacts, meetings, firstOrders }),
    [companies, deals, contacts, meetings, firstOrders],
  );
  if (!works) return <section aria-label="What works" className={card}><p role="status" className="py-2 text-xs text-clay-muted">Loading…</p></section>;
  if (works.leads.length === 0) {
    return (
      <section aria-label="What works" className={card}>
        <p className="py-2 text-sm text-clay-muted">Log your first message to a lead and the answers show here.</p>
      </section>
    );
  }
  const finding = by === 'tries' ? triesFinding(works) : kindFinding(works);
  const rows = by === 'tries' ? works.byTries : works.byKind;
  return (
    <section aria-labelledby="works-title" className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="works-title" className="text-sm font-semibold text-clay-ink">What works</h2>
        <span className="text-xs text-clay-muted">{works.leads.length} {works.leads.length === 1 ? 'lead' : 'leads'} you wrote to first</span>
      </div>

      <div data-testid="works-finding" className="mt-3 rounded-lg bg-clay-lavender/20 px-3 py-2.5 text-sm text-clay-ink">
        <p className="font-semibold">{finding.bold}</p>
        {finding.rest && (
          <p className="mt-0.5 text-clay-body">
            {finding.rest}{' '}
            <Link href="/deals?again=1" className={clsx('font-medium text-clay-ink underline underline-offset-2 max-md:-mb-2.5 max-md:inline-flex max-md:items-center', focusRing)}>Try again</Link>
          </p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div role="group" aria-label="Show" className="flex gap-1.5">
          {([['tries', 'By tries'], ['kind', 'By kind of buyer']] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={by === id}
              onClick={() => setBy(id)}
              className={clsx(
                'inline-flex h-8 items-center rounded-lg border px-3 text-sm transition-colors',
                by === id ? 'border-clay-lavender/60 bg-clay-lavender/20 text-clay-ink' : 'border-clay-hairline text-clay-muted hover:text-clay-ink',
                focusRing,
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <ul aria-label="Colours" className="flex gap-3 text-xs text-clay-body">
          {([['Interested', INTERESTED], ['No', NO], ['Quiet', clsx(QUIET, 'border border-clay-muted-soft/50')]] as const).map(([label, fill]) => (
            <li key={label} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={clsx('h-2.5 w-2.5 rounded-[3px]', fill)} />{label}</li>
          ))}
        </ul>
      </div>

      <ul className="mt-2">
        {rows.map((row, i) => <Bar key={`${by}-${row.label}`} row={row} index={i} />)}
      </ul>

      <p className="mt-2 text-xs text-clay-muted">
        Interested out of leads.{works.wroteFirst > 0 && ` ${works.wroteFirst} more wrote to you first.`} Counts only what you logged.
      </p>
    </section>
  );
}

function Bar({ row, index }: { row: WorksRow; index: number }) {
  const quiet = row.leads - row.interested - row.no;
  const all = `${row.interested} interested, ${row.no} no, ${quiet} quiet`;
  return (
    <li
      data-testid="works-row"
      tabIndex={0}
      aria-label={`${row.label}: ${all}`}
      className={clsx('group relative grid grid-cols-[6.75rem_minmax(0,1fr)_3.75rem] items-center gap-3 rounded-lg py-2 text-sm sm:grid-cols-[10rem_minmax(0,1fr)_4rem]', focusRing)}
    >
      <span className="leading-tight text-clay-ink">{row.label}</span>
      <span aria-hidden="true" className="flex h-4 gap-0.5 overflow-hidden rounded-[4px]">
        {([[row.interested, INTERESTED], [row.no, NO], [quiet, QUIET]] as const).map(([count, fill], part) => count > 0 && (
          <span key={part} style={{ flexGrow: count, animationDelay: `${index * 40}ms` }} className={clsx('lp-grow-x basis-0', fill)} />
        ))}
      </span>
      <span className="text-right text-xs tabular-nums text-clay-body"><b className="text-sm font-semibold text-clay-ink">{row.interested}</b> of {row.leads}</span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-full left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md bg-clay-ink px-2 py-1 text-xs text-clay-canvas opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100"
      >
        {all}
      </span>
    </li>
  );
}
