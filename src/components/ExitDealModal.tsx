'use client';

// ─── Won, Lost, Park ───
// The three ways a deal leaves the board. Won asks two things: what it was worth, and whether
// it was invoiced or left at the shop on consignment. The rules are in utils/deal-close.ts.

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import clsx from 'clsx';
import type { Deal } from '@/types/crm';
import Drawing, { type DrawingName } from '@/components/art/Drawing';
import DayTile, { Tile, shortDate } from '@/components/art/Tile';
import { Chip, CloseButton, field, focusRing } from '@/components/log/WhoView';
import ModalShell from '@/components/motion/ModalShell';
import { readBaht } from '@/utils/baht';
import { businessDateKey } from '@/utils/business-time';
import type { CloseActionPlan, ExitKind } from '@/utils/deal-close';
import { addDaysToDateKey } from '@/utils/deal-workflow';
import { formatBaht } from '@/utils/format';
import { LOST_REASON_OPTIONS, type LostReason } from './exit-deal-helpers';

// Re-export helpers that live next to this file for cleaner imports elsewhere.
export type { ExitKind, LostReason };
export { LOST_REASON_OPTIONS };

export interface ExitDealPayload {
  kind: ExitKind;
  close_date?: string | null;
  won_note?: string | null;
  value?: number | null;
  /** goods left at the shop: they count as sold when the shop reports it */
  consignment?: boolean;
  lost_reason?: LostReason | null;
  followup_date?: string | null;
  park_reason?: string | null;
  /** How this close resolves the deal's current sales action (Won only). */
  action?: CloseActionPlan | null;
}

interface ExitDealModalProps {
  deal: Deal;
  kind: ExitKind;
  onCancel: () => void;
  onConfirm: (payload: ExitDealPayload) => Promise<void>;
}

const LOOK: Record<ExitKind, { title: string; button: string; art: DrawingName }> = {
  won: { title: 'Won', button: 'Mark won', art: 'won' },
  lost: { title: 'Lost', button: 'Mark lost', art: 'none' },
  park: { title: 'Park', button: 'Park deal', art: 'park' },
};

export default function ExitDealModal({ deal, kind, onCancel, onConfirm }: ExitDealModalProps) {
  const today = businessDateKey();
  const look = LOOK[kind];
  const currentAction = deal.next_action?.trim() ?? '';
  const estimate = Number(deal.value ?? 0);

  // ─── Won ───
  /** Starts empty on purpose: the deal's estimate becomes an order only when Pat taps it. */
  const [value, setValue] = useState('');
  const [paid, setPaid] = useState<'invoice' | 'consignment'>('invoice');
  const [actionDone, setActionDone] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  /** An open deal's own close date is only when it was expected to close. */
  const [closeDate, setCloseDate] = useState(today);
  const [wonNote, setWonNote] = useState(deal.won_note || '');
  const [newAction, setNewAction] = useState('');
  const [newActionDate, setNewActionDate] = useState('');

  // ─── Lost, Park ───
  const [lostReason, setLostReason] = useState<LostReason | null>(null);
  const [revisitDate, setRevisitDate] = useState(deal.followup_date && deal.followup_date > today ? deal.followup_date : '');
  const [picking, setPicking] = useState(false);
  const [parkWhy, setParkWhy] = useState(deal.park_reason || '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typedValue = readBaht(value);

  const problem = (): string | null => {
    if (kind === 'won') {
      if (!typedValue.ok) return typedValue.error;
      if (paid === 'consignment' && !typedValue.value) return 'Type what the goods are worth.';
      if (newActionDate && !newAction.trim()) return 'Type the next step for that date.';
    }
    if (kind === 'lost' && !lostReason) return 'Pick a reason.';
    if (kind === 'park' && !revisitDate) return 'Pick when to come back to it.';
    if (kind === 'park' && !parkWhy.trim()) return 'Add a short why.';
    return null;
  };

  const actionPlan = (): CloseActionPlan => {
    if (newAction.trim()) return { resolution: 'replace', action: newAction.trim(), date: newActionDate || null };
    return { resolution: actionDone ? 'complete' : 'keep', action: null, date: null };
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const found = problem();
    if (found) { setError(found); return; }
    setSaving(true);
    setError(null);
    try {
      await onConfirm({
        kind,
        close_date: kind === 'won' ? closeDate || null : null,
        won_note: kind === 'won' ? wonNote.trim() || null : null,
        value: kind === 'won' && typedValue.ok ? typedValue.value : null,
        consignment: kind === 'won' && paid === 'consignment',
        lost_reason: kind === 'lost' ? lostReason : null,
        followup_date: kind === 'park' ? revisitDate : null,
        park_reason: kind === 'park' ? parkWhy.trim() : null,
        action: kind === 'won' ? actionPlan() : null,
      });
    } catch (err) {
      setError(`Could not save. ${err instanceof Error ? err.message : 'Unknown error.'}`);
    } finally {
      // A handler that returns early (a refused close) must not leave the form on a spinner.
      setSaving(false);
    }
  };

  const pages = [7, 30, 90].map(days => addDaysToDateKey(today, days));
  const ownDate = revisitDate && !pages.includes(revisitDate) ? revisitDate : null;

  return (
    <ModalShell
      open
      onClose={onCancel}
      lockDismiss={saving}
      zClassName="z-[70]"
      panelClassName="bg-white dark:bg-clay-card md:max-w-md md:rounded-3xl rounded-t-3xl shadow-2xl max-h-[92vh] flex flex-col"
    >
      <form onSubmit={handleSubmit} aria-label={`${look.title} · ${deal.client}`} className="flex min-h-0 flex-1 flex-col text-clay-ink">
        <div className="flex items-center justify-between gap-2 px-4 pt-4">
          <h2 className="flex min-w-0 items-center gap-2.5">
            <Drawing name={look.art} className="h-11 w-11" pen={kind === 'won'} />
            <span className="min-w-0">
              <span className="block text-lg font-semibold leading-tight">{look.title}</span>
              <span className="block truncate text-sm text-clay-muted">{deal.client}</span>
            </span>
          </h2>
          <CloseButton onClick={onCancel} disabled={saving} />
        </div>

        <fieldset disabled={saving} className="min-h-0 min-w-0 flex-1 space-y-3.5 overflow-y-auto px-4 pb-1 pt-3 disabled:opacity-70">
          {kind === 'won' && (
            <>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Order value in baht"
                  placeholder={paid === 'consignment' ? 'What the goods are worth' : 'Order value'}
                  value={value}
                  onChange={event => { setValue(event.target.value); setError(null); }}
                  className={clsx(field, 'h-12 min-w-0 flex-1')}
                />
                {estimate > 0 && !value && (
                  <button
                    type="button"
                    aria-label={`Use the deal's ${formatBaht(estimate)}`}
                    onClick={() => { setValue(estimate.toLocaleString('en-US')); setError(null); }}
                    className={clsx('h-12 shrink-0 rounded-xl bg-clay-card px-3.5 text-[15px] font-semibold dark:bg-white/5', focusRing)}
                  >
                    {formatBaht(estimate)}
                  </button>
                )}
              </div>

              <div role="group" aria-label="How is it paid?" className="grid grid-cols-2 gap-2">
                <Tile on={paid === 'invoice'} onClick={() => { setPaid('invoice'); setError(null); }} className="gap-1 pb-2 pt-3">
                  <Drawing name="sales" className="h-12 w-12" />
                  Invoice
                </Tile>
                <Tile on={paid === 'consignment'} onClick={() => { setPaid('consignment'); setError(null); }} className="gap-1 pb-2 pt-3">
                  <Drawing name="shelf" className="h-12 w-12" />
                  Consignment
                </Tile>
              </div>
              {paid === 'consignment' && <p className="text-sm text-clay-muted">Out until they report what sold.</p>}

              {currentAction && !newAction.trim() && (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
                  <input type="checkbox" checked={actionDone} onChange={event => setActionDone(event.target.checked)} className="h-5 w-5 shrink-0 accent-clay-ink" />
                  <span className="min-w-0 truncate"><span className="text-clay-muted">Done: </span>{currentAction}</span>
                </label>
              )}

              <div className="flex min-h-11 justify-end text-[15px] text-clay-muted">
                <button type="button" onClick={() => setMoreOpen(open => !open)} aria-expanded={moreOpen} className={clsx('flex min-h-11 items-center gap-2 rounded-lg pl-2', focusRing)}>
                  {moreOpen ? 'Less' : 'More'} <Drawing name="more" className="h-7.5 w-7.5 text-clay-ink" />
                </button>
              </div>
              {moreOpen && (
                <div className="space-y-3.5 pb-1">
                  <label className="flex items-center gap-3 text-sm text-clay-muted">
                    <span className="w-16 shrink-0">Won on</span>
                    <input type="date" max={today} value={closeDate} onChange={event => setCloseDate(event.target.value)} className={clsx(field, 'h-11 text-clay-ink')} />
                  </label>
                  <input type="text" aria-label="Order note" placeholder="Order note, like 10 kg butter" value={wonNote} onChange={event => setWonNote(event.target.value)} className={clsx(field, 'h-11')} />
                  <input type="text" aria-label="Next step" placeholder="Next step, like confirm the delivery" value={newAction} onChange={event => { setNewAction(event.target.value); setError(null); }} className={clsx(field, 'h-11')} />
                  {newAction.trim() && (
                    <input type="date" aria-label="Next step date" min={today} value={newActionDate} onChange={event => setNewActionDate(event.target.value)} className={clsx(field, 'h-11')} />
                  )}
                </div>
              )}
            </>
          )}

          {kind === 'lost' && (
            <div role="group" aria-label="Why?" className="flex flex-wrap gap-1.5">
              {LOST_REASON_OPTIONS.map(option => (
                <Chip key={option.value} on={lostReason === option.value} onClick={() => { setLostReason(option.value); setError(null); }}>{option.label}</Chip>
              ))}
            </div>
          )}

          {kind === 'park' && (
            <>
              <div role="group" aria-label="Come back on">
                <div className="grid grid-cols-4 gap-2">
                  {pages.map(page => (
                    <DayTile key={page} date={page} today={today} on={!picking && revisitDate === page} onClick={() => { setPicking(false); setRevisitDate(page); setError(null); }} />
                  ))}
                  <Tile small on={picking || Boolean(ownDate)} label={ownDate ? `Pick a date, now ${shortDate(ownDate)}` : 'Pick a date'} onClick={() => { setPicking(true); setRevisitDate(ownDate ?? ''); setError(null); }}>
                    {ownDate ? <Drawing name="leaf" day={Number(ownDate.slice(8, 10))} /> : <Drawing name="pick" />}
                    {ownDate ? shortDate(ownDate).split(' ')[1] : 'Pick'}
                  </Tile>
                </div>
                {picking && (
                  <input type="date" autoFocus aria-label="Come back on" min={today} value={ownDate ?? ''} onChange={event => { setRevisitDate(event.target.value); setError(null); }} className={clsx(field, 'mt-2 h-11')} />
                )}
              </div>
              <input type="text" aria-label="Why" placeholder="Why, like budget freeze until March" value={parkWhy} onChange={event => { setParkWhy(event.target.value); setError(null); }} className={clsx(field, 'h-12')} />
            </>
          )}
        </fieldset>

        <div className="space-y-2 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-3.5">
          {error && <p role="alert" className="text-sm text-clay-error">{error}</p>}
          <button type="submit" disabled={saving} className={clsx('inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-clay-ink text-[15px] font-semibold text-clay-canvas hover:opacity-90 disabled:opacity-60', focusRing)}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {saving ? 'Saving…' : look.button}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
