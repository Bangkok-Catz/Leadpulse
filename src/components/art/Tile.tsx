'use client';

// ─── A drawing you tap ───
// The log form's tile, used wherever LeadPulse asks "which one?": a drawing with one word
// under it, or a calendar page with its day written on it.

import type { ReactNode } from 'react';
import clsx from 'clsx';
import Drawing from '@/components/art/Drawing';
import { formatScheduleDate } from '@/utils/deal-schedule';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-lavender';

/** "29 Dec" */
export const shortDate = (dateKey: string) => formatScheduleDate(dateKey).replace(/^0/, '').replace(/ \d{4}$/, '');

/** A drawing with one word under it. */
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
        'grid min-w-0 justify-items-center rounded-2xl border-2 text-sm transition-colors disabled:opacity-50',
        small ? 'gap-0.5 py-1.5' : className,
        on ? 'border-clay-ink bg-clay-lavender/25 font-semibold'
          : clsx('border-transparent', small ? 'hover:bg-clay-card dark:hover:bg-white/5' : 'bg-clay-card hover:border-clay-ink/20 dark:bg-white/5'),
        focusRing,
      )}
    >
      {children}
    </button>
  );
}

/** A calendar page: the day is drawn on it, the month is the word. */
export default function DayTile({ date, today, on, onClick, label, pen, disabled }: {
  date: string;
  today: string;
  on: boolean;
  onClick: () => void;
  /** spoken name; the date when left out */
  label?: string;
  pen?: boolean;
  disabled?: boolean;
}) {
  return (
    <Tile small on={on} onClick={onClick} disabled={disabled} label={label ?? shortDate(date)}>
      <Drawing name="leaf" day={Number(date.slice(8, 10))} pen={pen} />
      <span className={clsx(date < today && 'text-clay-error')}>{shortDate(date).split(' ')[1]}</span>
    </Tile>
  );
}
