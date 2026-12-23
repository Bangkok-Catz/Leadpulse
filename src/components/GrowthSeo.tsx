'use client';

import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { ExternalLink } from 'lucide-react';
import { GrowthChip, focusRing } from '@/components/GrowthRow';
import * as seo from '@/lib/seo';
import { compactNumber, signed, weekRange } from '@/utils/social';
import {
  buildIndexReport,
  buildSearchReport,
  dayMonth,
  isStale,
  type IndexReport,
  type SearchReport,
  type SearchRow,
  type SeoSnapshot,
} from '@/utils/seo';

const card = 'min-w-0 rounded-xl border border-clay-hairline bg-white p-3.5 dark:bg-clay-card';
const title = 'text-sm font-semibold text-clay-ink';

/** How many missing pages get their own row, and how many of the rest are named. */
const ROWS = 5;
const NAMED = 6;

/**
 * SEO: which of the website's pages Google has, what to fix first, and what people
 * search. Filled every Monday from Google Search Console (through OpenSEO); the app only
 * reads, so each card says which day or period it shows.
 */
export default function GrowthSeo({ today }: { today: string }) {
  const [rows, setRows] = useState<SeoSnapshot[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    seo.getSeoSnapshots().then(
      data => { if (!cancelled) { setRows(data); setFailed(false); } },
      () => { if (!cancelled) setFailed(true); },
    );
    return () => { cancelled = true; };
  }, []);

  const index = useMemo(() => buildIndexReport(rows ?? []), [rows]);
  const search = useMemo(() => buildSearchReport(rows ?? []), [rows]);

  if (failed || rows === null) {
    return (
      <section aria-label="SEO" className={card}>
        <p role="status" className="py-2 text-xs text-clay-muted">{failed ? 'SEO numbers didn’t load.' : 'Loading…'}</p>
      </section>
    );
  }
  return (
    <div className="space-y-4">
      <PagesInGoogle report={index} today={today} />
      <Searches report={search} />
    </div>
  );
}

function PagesInGoogle({ report, today }: { report: IndexReport | null; today: string }) {
  if (!report) {
    return (
      <section aria-labelledby="seo-pages" className={card}>
        <h2 id="seo-pages" className={title}>Pages in Google</h2>
        <p className="py-2 text-sm text-clay-muted">No check yet. It runs every Monday morning.</p>
      </section>
    );
  }
  const { inGoogle, total, change } = report;
  const rows = report.fixFirst.slice(0, ROWS);
  const more = [...report.fixFirst.slice(ROWS), ...report.others];
  const named = more.slice(0, NAMED).map(p => p.label).join(', ');
  return (
    <section aria-labelledby="seo-pages" className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="seo-pages" className={title}>Pages in Google</h2>
        <span className="text-xs text-clay-muted">{report.site}, checked {dayMonth(report.checkedOn)}</span>
      </div>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-2xl font-semibold tabular-nums text-clay-ink">{inGoogle}</span>
        <span className="text-xs text-clay-muted">of {total} pages checked</span>
        {change && change.by !== 0 && (
          <GrowthChip tone={change.by > 0 ? 'mint' : 'late'}>{signed(change.by)} since {dayMonth(change.since)}</GrowthChip>
        )}
      </p>
      <span
        role="img"
        aria-label={`${inGoogle} of ${total} pages in Google`}
        className="relative mt-2 block h-2.5 overflow-hidden rounded-full bg-clay-card dark:bg-clay-surface"
      >
        <span className="lp-grow-x absolute inset-y-0 left-0 rounded-full bg-zams-violet dark:bg-clay-lavender" style={{ width: `${(inGoogle / total) * 100}%` }} />
      </span>
      {isStale(report.checkedOn, today) && (
        <p role="status" className="mt-2 text-xs text-clay-muted">The Monday check hasn’t run since {dayMonth(report.checkedOn)}, so this may be out of date.</p>
      )}

      {rows.length === 0 && more.length === 0 && <p className="mt-3 text-sm text-clay-muted">Google has every page checked.</p>}
      {rows.length > 0 && (
        <>
          <h3 className="mt-4 text-xs font-medium text-clay-ink">
            Fix first <span className="font-normal text-clay-muted">· open it in Google, then press Request indexing</span>
          </h3>
          <ul className="mt-1">
            {rows.map((page, i) => (
              <li
                key={page.url}
                data-testid="seo-page-row"
                style={{ animationDelay: `${i * 40}ms` }}
                className="lp-rise flex items-center gap-3 border-t border-clay-hairline px-1 py-2 first:border-t-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-clay-ink">{page.label}</p>
                  <p className="mt-0.5 text-xs text-clay-muted">{page.reason}</p>
                </div>
                <a
                  href={page.link}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Open ${page.label} in Google`}
                  className={clsx('inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-sm text-xs font-medium text-zams-violet underline underline-offset-2 dark:text-clay-lavender', focusRing)}
                >
                  Open in Google <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {more.length > 0 && (
        <p className="mt-1 border-t border-clay-hairline px-1 pt-2.5 text-xs text-clay-muted">
          {more.length} {rows.length > 0 ? 'more ' : ''}not in Google: {named}{more.length > NAMED ? ` and ${more.length - NAMED} others` : ''}.
        </p>
      )}
    </section>
  );
}

function Searches({ report }: { report: SearchReport | null }) {
  const totals = report?.totals ?? null;
  const tiles = [
    { label: 'Clicks', value: totals ? compactNumber(totals.clicks) : '–' },
    { label: 'Times shown', value: totals ? compactNumber(totals.impressions) : '–' },
    { label: 'Average place', value: totals?.position != null ? totals.position.toFixed(1) : '–' },
  ];
  return (
    <section aria-labelledby="seo-searches" className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="seo-searches" className={title}>What people search</h2>
        <span className="text-xs text-clay-muted">
          {report && totals ? `${weekRange(report.from, report.to)} · ` : ''}from Google Search Console
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
        {tiles.map(tile => (
          <div key={tile.label} className="flex flex-col justify-between rounded-lg bg-clay-card px-3 py-2.5 dark:bg-clay-surface">
            <dt className="text-xs text-clay-muted">{tile.label}</dt>
            <dd className={clsx('mt-0.5 text-lg font-semibold tabular-nums', totals ? 'text-clay-ink' : 'text-clay-muted')}>{tile.value}</dd>
          </div>
        ))}
      </dl>
      {!totals ? (
        <p className="mt-3 text-xs text-clay-muted">
          Waiting for Google’s first numbers. They usually start a few days after a site is verified. Search words and top pages will be listed here.
        </p>
      ) : (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <TopRows heading="Search words" rows={report!.queries} empty="Google hasn’t shared any search words for these days." />
          <TopRows heading="Top pages" rows={report!.pages} empty="No page was shown on these days." />
        </div>
      )}
    </section>
  );
}

function TopRows({ heading, rows, empty }: { heading: string; rows: SearchRow[]; empty: string }) {
  return (
    <div className="min-w-0">
      <h3 className="text-xs font-medium text-clay-ink">{heading}</h3>
      {rows.length === 0 ? (
        <p className="py-2 text-xs text-clay-muted">{empty}</p>
      ) : (
        <ul className="mt-1">
          {rows.map((row, i) => (
            <li key={`${i}-${row.label}`} className="border-t border-clay-hairline px-1 py-2 first:border-t-0">
              <p className="truncate text-[13px] font-medium text-clay-ink" title={row.label}>{row.label}</p>
              <p className="mt-0.5 text-xs tabular-nums text-clay-muted">
                {compactNumber(row.clicks)} {row.clicks === 1 ? 'click' : 'clicks'} · shown {compactNumber(row.impressions)} {row.impressions === 1 ? 'time' : 'times'}
                {row.position != null && ` · place ${row.position.toFixed(1)}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
