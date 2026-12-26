'use client';

// ─── When next? ───
// Two days to tap, a picker, and None. Shared by the log form and the move form.

import DayTile, { DayFace, Tile, shortDate } from '@/components/art/Tile';
import Drawing from '@/components/art/Drawing';
import { field } from '@/components/log/WhoView';
import type { ScheduleIntent } from '@/utils/deal-schedule';
import type { DatePage } from '@/utils/touch-form';
import clsx from 'clsx';

const sameIntent = (a: ScheduleIntent, b: ScheduleIntent) =>
  a.mode === b.mode && (a.mode !== 'replace' || b.mode !== 'replace' || a.date === b.date);

export default function NextDates({ pages, next, today, saved, optional, picking, onPicking, onChoose, onDate }: {
  pages: DatePage[];
  next: ScheduleIntent;
  today: string;
  /** the date on the deal now */
  saved: string | null;
  /** offers None */
  optional: boolean;
  /** the date field is open */
  picking: boolean;
  onPicking: () => void;
  onChoose: (intent: ScheduleIntent) => void;
  /** a date typed in the field; null when it is emptied */
  onDate: (date: string | null) => void;
}) {
  const ownDate = next.mode === 'replace' && !pages.some(page => sameIntent(page.intent, next)) ? next.date : null;
  const noDate = next.mode === 'clear' || (next.mode === 'preserve' && !saved);
  return (
    <div role="group" aria-label="Next follow-up">
      <div className="grid grid-cols-4 gap-2">
        {pages.map(page => (
          <DayTile
            key={page.date}
            date={page.date}
            today={today}
            on={!picking && sameIntent(page.intent, next)}
            label={page.intent.mode === 'preserve' ? `Keep ${shortDate(page.date)}` : undefined}
            onClick={() => onChoose(page.intent)}
          />
        ))}
        <Tile small on={picking || Boolean(ownDate)} label={ownDate ? `Pick a date, now ${shortDate(ownDate)}` : 'Pick a date'} onClick={onPicking}>
          {ownDate ? <DayFace date={ownDate} /> : <><Drawing name="pick" className="h-5 w-5" />Pick</>}
        </Tile>
        {optional && (
          <Tile small on={!picking && noDate} label="No follow-up date" onClick={() => onChoose({ mode: saved ? 'clear' : 'preserve' })}>
            <Drawing name="none" className="h-5 w-5" />
            None
          </Tile>
        )}
      </div>
      {picking && (
        <input
          type="date"
          autoFocus
          aria-label="Next follow-up date"
          value={ownDate ?? ''}
          min={today}
          onChange={event => onDate(event.target.value || null)}
          className={clsx(field, 'mt-2 h-11')}
        />
      )}
    </div>
  );
}
