'use client';

// ─── What sold? ───
// A shop reports what sold of the goods left there. Sold goods become a sale on that day; the
// rest stays out, or came back. Opened from Sales and from the won deal.

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import clsx from 'clsx';
import type { Deal } from '@/types/crm';
import * as crm from '@/lib/crm';
import { useCrm } from '@/components/CrmProvider';
import { useToast } from '@/components/ToastProvider';
import Drawing from '@/components/art/Drawing';
import { Chip, CloseButton, field, focusRing } from '@/components/log/WhoView';
import ModalShell from '@/components/motion/ModalShell';
import { businessDateKey } from '@/utils/business-time';
import { CONSIGNMENT_SOLD_LABEL, buildReport, stillOut } from '@/utils/consignment';
import { formatBaht } from '@/utils/format';

export default function ConsignmentSold({ deal, name, onClose, onSaved }: {
  deal: Deal;
  /** the shop */
  name: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { logActivity, undoActivity, refresh } = useCrm();
  const { addToast } = useToast();
  const today = businessDateKey();
  const out = stillOut(deal);
  const [amount, setAmount] = useState('');
  const [rest, setRest] = useState<'stays' | 'back'>('stays');
  const [date, setDate] = useState(today);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const read = buildReport(deal, amount, rest);
    if (!read.ok) { setError(read.error); return; }
    if (!date) { setError('Pick the day it sold.'); return; }
    const { report } = read;
    setSaving(true);
    setError(null);
    try {
      const undo = await crm.reportConsignment(deal, report, date);
      const said = [report.sold > 0 && `${formatBaht(report.sold)} sold`, report.returned > 0 && `${formatBaht(report.returned)} came back`].filter(Boolean).join(', ');
      const activityId = logActivity({
        type: 'edit', entity: 'deal', entityId: deal.id,
        label: CONSIGNMENT_SOLD_LABEL,
        description: `${name}: ${said}`,
        undoPayload: undo,
      });
      addToast(`${name}: ${said}`, 'success', {
        label: 'Undo',
        onClick: () => {
          void undoActivity(activityId).then(done => { addToast(done ? 'Undone' : 'Could not undo it.', done ? 'success' : 'error'); if (done) onSaved?.(); });
        },
      });
      await refresh();
      onSaved?.();
      onClose();
    } catch (err) {
      setError(`Could not save. ${err instanceof Error ? err.message : 'Unknown error.'}`);
      // The deal may have moved on: load it again so a second try works on what is there now.
      void refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      open
      onClose={onClose}
      lockDismiss={saving}
      zClassName="z-[70]"
      panelClassName="bg-white dark:bg-clay-card md:max-w-md md:rounded-3xl rounded-t-3xl shadow-2xl max-h-[92vh] flex flex-col"
    >
      <form onSubmit={handleSubmit} aria-label={`What sold? · ${name}`} className="flex min-h-0 flex-1 flex-col text-clay-ink">
        <div className="flex items-center justify-between gap-2 px-4 pt-4">
          <h2 className="flex min-w-0 items-center gap-2.5">
            <Drawing name="shelf" className="h-11 w-11" />
            <span className="min-w-0">
              <span className="block truncate text-lg font-semibold leading-tight">{name}</span>
              <span className="block text-sm text-clay-muted">{formatBaht(out)} out</span>
            </span>
          </h2>
          <CloseButton onClick={onClose} disabled={saving} />
        </div>
        <fieldset disabled={saving} className="min-h-0 min-w-0 flex-1 space-y-3.5 overflow-y-auto px-4 pb-1 pt-3 disabled:opacity-70">
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              autoFocus
              aria-label="How much sold, in baht"
              placeholder="How much sold?"
              value={amount}
              onChange={event => { setAmount(event.target.value); setError(null); }}
              className={clsx(field, 'h-12 min-w-0 flex-1')}
            />
            <button
              type="button"
              onClick={() => { setAmount(out.toLocaleString('en-US')); setRest('stays'); setError(null); }}
              className={clsx('h-12 shrink-0 rounded-xl bg-clay-card px-4 text-[15px] font-semibold dark:bg-white/5', focusRing)}
            >
              All of it
            </button>
          </div>
          <div role="group" aria-label="The rest" className="flex flex-wrap items-center gap-1.5">
            <span aria-hidden="true" className="w-16 text-sm text-clay-muted">The rest</span>
            <Chip on={rest === 'stays'} onClick={() => { setRest('stays'); setError(null); }}>Still there</Chip>
            <Chip on={rest === 'back'} onClick={() => { setRest('back'); setError(null); }}>Came back</Chip>
          </div>
          <label className="flex items-center gap-3 text-sm text-clay-muted">
            <span className="w-14 shrink-0">Sold on</span>
            <input type="date" max={today} value={date} onChange={event => { setDate(event.target.value); setError(null); }} className={clsx(field, 'h-11 text-clay-ink')} />
          </label>
        </fieldset>
        <div className="space-y-2 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-3.5">
          {error && <p role="alert" className="text-sm text-clay-error">{error}</p>}
          <button type="submit" disabled={saving} className={clsx('inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-clay-ink text-[15px] font-semibold text-clay-canvas hover:opacity-90 disabled:opacity-60', focusRing)}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
