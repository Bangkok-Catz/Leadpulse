'use client';

// ─── A choice you tap ───
// The log form's tile, used wherever LeadPulse asks "which one?": an icon with one word
// under it, or a day with its month.

import type { ReactNode } from 'react';
import clsx from 'clsx';
import { formatScheduleDate } from '@/utils/deal-schedule';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-lavender';

/** "29 Dec" */
export const shortDate = (dateKey: string) => formatScheduleDate(dateKey).replace(/^0/, '').replace(/ \d{4}$/, '');

/** An icon with one word under it. */
export function Tile({ on, onClick, label, small = false, disabled, className, children }: {
  /** left out when the tile does something straight away instead of being picked */
  on?: boolean;
  onClick: () => void; label?: string; small?: boolean; disabled?: boolean; className?: string; children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'grid min-w-0 justify-items-center rounded-xl border text-[13px] transition-colors disabled:opacity-50',
        small ? 'gap-1 py-2.5' : className ?? 'gap-1.5 py-3',
        on ? 'border-clay-ink bg-clay-lavender/20 font-semibold text-clay-ink'
          : 'border-clay-hairline text-clay-body hover:border-clay-ink/30 hover:text-clay-ink',
        focusRing,
      )}
    >
      {children}
    </button>
  );
}

/** What a day's tile shows: the day, with its month under it. */
export function DayFace({ date, late = false }: { date: string; late?: boolean }) {
  return (
    <>
      <span className="text-xl font-semibold leading-5 tabular-nums">{Number(date.slice(8, 10))}</span>
      <span className={clsx(late && 'text-clay-error')}>{shortDate(date).split(' ')[1]}</span>
    </>
  );
}

/** One day you can pick. */
export default function DayTile({ date, today, on, onClick, label, disabled }: {
  date: string;
  today: string;
  on: boolean;
  onClick: () => void;
  /** spoken name; the date when left out */
  label?: string;
  disabled?: boolean;
}) {
  return (
    <Tile small on={on} onClick={onClick} disabled={disabled} label={label ?? shortDate(date)}>
      <DayFace date={date} late={date < today} />
    </Tile>
  );
}
