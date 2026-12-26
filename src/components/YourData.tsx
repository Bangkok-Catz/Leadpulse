'use client';

// Accounts → Your data: how much there is, when the Mac last saved a copy, and two files to keep
// right now. The Sunday copy itself is made on the Mac (scripts/weekly-backup.ts).

import { useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Check, HardDriveDownload, Loader2 } from 'lucide-react';
import clsx from 'clsx';
import { useCrm } from '@/components/CrmProvider';
import { CloseButton, focusRing } from '@/components/log/WhoView';
import ModalShell from '@/components/motion/ModalShell';
import * as crm from '@/lib/crm';
import { weekdayDayMonth } from '@/utils/game';
import { toXlsx, XLSX_TYPE } from '@/utils/spreadsheet';
import { useBusinessDateKey } from '@/utils/useBusinessDateKey';
import { APP_TABLES, buildCopy, lastBackup, SPREADSHEET_TABLES, toSheets, type LastBackup } from '@/utils/your-copy';

const noSubscribe = () => () => {};

function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // The browser is still reading the file when click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

type Kind = 'backup' | 'sheet';

function YourDataBox({ last, today, onClose }: { last: LastBackup | null; today: string; onClose: () => void }) {
  const { companies, deals } = useCrm();
  const [busy, setBusy] = useState<Kind | null>(null);
  const [saved, setSaved] = useState<Kind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (kind: Kind) => {
    if (busy) return;
    setBusy(kind);
    setSaved(null);
    setError(null);
    try {
      if (kind === 'backup') download(`leadpulse-backup-${today}.json`, JSON.stringify(buildCopy(await crm.readEverything(APP_TABLES))), 'application/json');
      else download(`leadpulse-${today}.xlsx`, toXlsx(toSheets(await crm.readEverything(SPREADSHEET_TABLES))), XLSX_TYPE);
      setSaved(kind);
    } catch {
      setError('Could not read everything, so no file was saved. Try again.');
    } finally {
      setBusy(null);
    }
  };

  const button = (kind: Kind, words: string, done: string, look: string) => (
    <button
      type="button"
      onClick={() => void save(kind)}
      disabled={busy !== null}
      className={clsx('inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-semibold disabled:opacity-60', look, focusRing)}
    >
      {busy === kind ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : saved === kind && <Check className="h-4 w-4" aria-hidden="true" />}
      {busy === kind ? 'Collecting…' : saved === kind ? done : words}
    </button>
  );

  return (
    <div data-testid="your-data" className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-4 text-clay-ink">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Your data</h2>
        <CloseButton onClick={onClose} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2">
        {([['Accounts', companies.length], ['Deals', deals.length]] as const).map(([word, n]) => (
          <div key={word} className="flex flex-col-reverse rounded-xl bg-clay-card px-3 py-2.5 dark:bg-white/5">
            <dt className="text-sm text-clay-muted">{word}</dt>
            <dd className="text-xl font-semibold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <div className="my-4 flex items-baseline justify-between gap-3 text-[15px]">
        <span className="text-clay-muted">Last backup</span>
        <span className={clsx('text-right font-medium', last && (last.late || last.small) && 'text-clay-error')}>
          {last ? weekdayDayMonth(last.date) : 'Not yet'}
          {last?.late ? ' · late' : last?.small ? ' · much smaller' : ''}
        </span>
      </div>
      {last?.late && <p className="-mt-2 mb-4 text-sm text-clay-body">Your Mac makes it. Turn the Mac on and it catches up within a day.</p>}
      {!last?.late && last?.small && <p className="-mt-2 mb-4 text-sm text-clay-body">It holds far fewer rows than the one before. The older backups are kept.</p>}
      <div className="space-y-2">
        {button('backup', 'Back up now', 'Backup downloaded', 'bg-clay-ink text-clay-canvas hover:opacity-90')}
        {button('sheet', 'Download a spreadsheet', 'Spreadsheet downloaded', 'bg-clay-card hover:bg-clay-surface dark:bg-white/5')}
      </div>
      <p role="status" className={clsx('text-sm text-clay-error', error && 'mt-3')}>{error}</p>
      <p className="mt-3 text-sm text-clay-muted">
        Every Sunday a full backup goes to the folder “LeadPulse backups” on your Mac. The last eight are kept. Invoices are only in that one.
      </p>
    </div>
  );
}

/** The button beside List and Map. A red dot when the last backup is late or looks wrong. */
export default function YourData() {
  const { activities = [] } = useCrm();
  const today = useBusinessDateKey();
  const [open, setOpen] = useState(false);
  const onClient = useSyncExternalStore(noSubscribe, () => true, () => false);
  const last = lastBackup(activities, today);
  const wrong = Boolean(last && (last.late || last.small));

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={wrong ? 'Your data, check the backup' : 'Your data'}
        title="Your data"
        className={clsx('relative inline-flex h-9 w-9 items-center justify-center rounded-lg text-clay-muted hover:bg-clay-card hover:text-clay-ink max-md:h-11 max-md:w-11', focusRing)}
      >
        <HardDriveDownload className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        {wrong && <span data-testid="backup-dot" className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-clay-error" />}
      </button>
      {onClient && createPortal(
        <ModalShell open={open} onClose={() => setOpen(false)} panelClassName="bg-white dark:bg-clay-card md:max-w-sm md:rounded-3xl rounded-t-3xl shadow-2xl max-h-[92vh] flex flex-col">
          <YourDataBox last={last} today={today} onClose={() => setOpen(false)} />
        </ModalShell>,
        document.body,
      )}
    </>
  );
}
