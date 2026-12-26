'use client';

// ─── Try again: bring quiet leads back ───
// Who heard from Pat and then went quiet (utils/try-again.ts), each with one button. A tap dates
// the lead's next message; on that day it is back on This week with a message ready. Nothing is
// sent. The list is fixed when it opens, so an added lead stays in place and a second tap undoes it.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import clsx from 'clsx';
import { Check, X } from 'lucide-react';
import ModalShell from '@/components/motion/ModalShell';
import CompanyLogo from '@/components/CompanyLogo';
import Drawing, { APP_ART } from '@/components/art/Drawing';
import { useCrm } from '@/components/CrmProvider';
import { useToast } from '@/components/ToastProvider';
import * as crm from '@/lib/crm';
import { fitOrders } from '@/utils/account-profile';
import { CHANNEL_WORD } from '@/utils/main-channel';
import { dayLabel } from '@/utils/proposals';
import { BACK_PER_DAY, backDates, bookedDays, buildQuietLeads, tryAgainUpdate, type QuietLead } from '@/utils/try-again';
import { useBusinessDateKey } from '@/utils/useBusinessDateKey';

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-lavender';
const month = (dateKey: string) => dayLabel(dateKey).split(' ')[2];
const longDay = (dateKey: string) => new Date(`${dateKey}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** "LINE, 1 try in Jul" */
function history(lead: QuietLead): string {
  const way = lead.route?.channel ? CHANNEL_WORD[lead.route.channel] : lead.route ? 'Visit' : null;
  const tries = lead.touches === 1 ? `1 try in ${month(lead.lastTouch)}` : `${lead.touches} tries, last in ${month(lead.lastTouch)}`;
  return [way, tries, lead.warm ? 'wrong time before' : null].filter(Boolean).join(', ');
}

/** The slim box on Pipeline that opens the list. Nothing shows when there is nobody to write to. */
export function TryAgainEntry({ startOpen = false }: { startOpen?: boolean }) {
  const { deals, companies, contacts, meetings } = useCrm();
  const today = useBusinessDateKey();
  const [open, setOpen] = useState(startOpen);
  const close = () => {
    setOpen(false);
    // Opened by a link: a reload should not open it again.
    if (startOpen) window.history.replaceState(null, '', window.location.pathname);
  };
  const count = useMemo(() => {
    const leads = buildQuietLeads({ deals, companies, contacts, meetings, fits: new Map(), today });
    return leads.some(lead => lead.route) ? leads.length : 0;
  }, [deals, companies, contacts, meetings, today]);
  return (
    <>
      {count > 0 && (
        <div className="mb-3 flex items-center gap-3 rounded-xl border border-clay-hairline bg-white px-3 py-2 dark:bg-clay-card" data-testid="try-again-entry">
          <Drawing name="wait" className="h-5 w-5 text-clay-ink" />
          <p className="min-w-0 flex-1 text-sm text-clay-ink">
            <b className="font-semibold">{count} {count === 1 ? 'lead' : 'leads'} went quiet</b>
          </p>
          <button type="button" onClick={() => setOpen(true)} className={clsx('h-9 shrink-0 rounded-lg bg-clay-ink px-3.5 text-sm font-medium text-clay-canvas hover:opacity-90 active:scale-[0.97]', focusRing)}>
            Try again
          </button>
        </div>
      )}
      <TryAgain open={open} onClose={close} />
    </>
  );
}

const noop = () => () => {};

export default function TryAgain({ open, onClose }: { open: boolean; onClose: () => void }) {
  // Rendered on the body: the page's entrance motion would pin a fixed dialog to the page.
  const onClient = useSyncExternalStore(noop, () => true, () => false);
  if (!onClient) return null;
  return createPortal(
    <ModalShell
      open={open}
      onClose={onClose}
      panelClassName="bg-clay-canvas dark:bg-clay-card md:max-w-md md:rounded-2xl rounded-t-2xl shadow-2xl max-h-[92vh] overflow-y-auto"
    >
      {open && <QuietList onClose={onClose} />}
    </ModalShell>,
    document.body,
  );
}

interface Added { date: string; activityId: string | null }

function QuietList({ onClose }: { onClose: () => void }) {
  const { deals, companies, contacts, meetings, refresh, logActivity, undoActivity } = useCrm();
  const { addToast } = useToast();
  const today = useBusinessDateKey();
  const start = useRef({ deals, companies, contacts, meetings });
  const [list, setList] = useState<QuietLead[] | null>(null);
  const [booked] = useState(() => bookedDays({ deals, companies, meetings, today }));
  useEffect(() => {
    let live = true;
    const show = (fits: Map<string, number>) => {
      if (!live) return;
      // The ones with no contact saved need that first, so they go last.
      const leads = buildQuietLeads({ ...start.current, fits, today });
      setList([...leads.filter(l => l.route), ...leads.filter(l => !l.route)]);
    };
    crm.getCompanyFits().then(rows => show(fitOrders(rows))).catch(() => show(new Map()));
    return () => { live = false; };
  }, [today]);

  const [added, setAdded] = useState<ReadonlyMap<string, Added>>(new Map());
  const [busy, setBusy] = useState(false);
  const changed = useRef(false);

  // Each deal as last seen, so a lead undone here can be added again.
  const dealOf = (lead: QuietLead) => deals.find(d => d.id === lead.deal.id) ?? lead.deal;
  const ready = (list ?? []).filter(lead => lead.route);
  const left = ready.filter(lead => !added.has(lead.deal.id));
  const first = [...added.values()].map(a => a.date).sort()[0];

  const freeDates = (count: number) => {
    const taken = new Map(booked);
    for (const { date } of added.values()) taken.set(date, (taken.get(date) ?? 0) + 1);
    return backDates(count, today, taken);
  };

  const bringBack = async (leads: QuietLead[]) => {
    const dates = freeDates(leads.length);
    setBusy(true);
    changed.current = true;
    const failed: string[] = [];
    await Promise.all(leads.map(async (lead, i) => {
      const deal = dealOf(lead);
      const { patch, before } = tryAgainUpdate(lead, deal, dates[i]);
      try {
        await crm.updateDealIfUnchanged(deal.id, deal.updated_at, patch);
      } catch (err) {
        console.error('Try again did not save:', err);
        failed.push(lead.company.name);
        return;
      }
      const activityId = logActivity({
        type: 'edit', entity: 'deal', entityId: deal.id, label: 'Try again',
        description: `${lead.company.name}: back on ${dayLabel(dates[i])}`, undoPayload: before,
      });
      setAdded(prev => new Map(prev).set(deal.id, { date: dates[i], activityId }));
    }));
    setBusy(false);
    if (failed.length > 0) addToast(`Not saved: ${failed.join(', ')}. Try once more.`, 'error');
  };

  const takeBack = async (lead: QuietLead) => {
    const entry = added.get(lead.deal.id);
    if (!entry?.activityId) return;
    setBusy(true);
    const ok = await undoActivity(entry.activityId);
    setBusy(false);
    if (!ok) { addToast(`Could not undo ${lead.company.name}`, 'error'); return; }
    setAdded(prev => { const next = new Map(prev); next.delete(lead.deal.id); return next; });
  };

  // However it is closed, the page behind catches up.
  const refreshRef = useRef(refresh);
  useEffect(() => { refreshRef.current = refresh; });
  useEffect(() => () => { if (changed.current) void refreshRef.current(); }, []);

  return (
    <div className="p-4 md:p-5" data-testid="try-again">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-clay-ink">Try again</h2>
          <p className="text-sm text-clay-muted">They heard from you, then nothing</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className={clsx('inline-flex h-9 w-9 items-center justify-center rounded-lg text-clay-muted hover:text-clay-ink', focusRing)}>
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {!list ? (
        <p role="status" className="py-12 text-center text-sm text-clay-muted">Loading…</p>
      ) : list.length === 0 ? (
        <p className="py-12 text-center text-sm text-clay-muted">Nobody has gone quiet.</p>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-clay-hairline rounded-xl border border-clay-hairline bg-white px-3 dark:bg-clay-canvas">
            {list.map(lead => {
              const entry = added.get(lead.deal.id);
              const { company, route } = lead;
              return (
                <li key={lead.deal.id} className="flex items-center gap-3 py-2.5">
                  <CompanyLogo src={company.logo_url} name={company.name} id={company.id} size={32} />
                  <Link href={`/companies?company=${company.id}`} className={clsx('group block min-w-0 flex-1 rounded-lg', focusRing)}>
                    <span className="block truncate text-sm font-semibold text-clay-ink group-hover:underline">{company.name}</span>
                    <span className="flex items-center gap-1.5 text-xs text-clay-muted">
                      {route && !entry && <Drawing name={route.channel ? APP_ART[route.channel] : 'visit'} className="h-3.5 w-3.5" />}
                      <span className="truncate">{entry ? `Back on ${dayLabel(entry.date)}` : history(lead)}</span>
                    </span>
                  </Link>
                  {route ? (
                    <button
                      type="button"
                      aria-pressed={Boolean(entry)}
                      aria-label={`${entry ? 'Added' : 'Try again'}: ${company.name}`}
                      disabled={busy}
                      onClick={() => { void (entry ? takeBack(lead) : bringBack([lead])); }}
                      className={clsx(
                        'inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border px-3 text-[13px] font-medium transition-colors active:scale-[0.97] disabled:opacity-60',
                        entry ? 'border-clay-lavender/60 bg-clay-lavender/20 text-clay-ink' : 'border-clay-hairline text-clay-ink hover:border-clay-ink/30',
                        focusRing,
                      )}
                    >
                      {entry && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      {entry ? 'Added' : 'Try again'}
                    </button>
                  ) : (
                    <Link href={`/companies?company=${company.id}`} className={clsx('inline-flex h-9 shrink-0 items-center rounded-lg px-2 text-[13px] font-medium text-clay-lavender hover:underline', focusRing)}>Add contact</Link>
                  )}
                </li>
              );
            })}
          </ul>
          {ready.length > 0 && (
            <button
              type="button"
              disabled={busy || left.length === 0}
              onClick={() => { void bringBack(left); }}
              className={clsx(
                'mt-3 h-11 w-full rounded-xl text-sm font-semibold transition-colors active:scale-[0.99]',
                left.length === 0 ? 'bg-clay-lavender/20 text-clay-ink' : 'bg-clay-ink text-clay-canvas hover:opacity-90 disabled:opacity-60',
                focusRing,
              )}
            >
              {left.length === 0 ? `All back from ${longDay(first)}` : added.size > 0 ? `Bring the other ${left.length} back` : `Bring all back, ${BACK_PER_DAY} a day`}
            </button>
          )}
          <p className="mt-2 text-xs text-clay-muted">Each one returns to This week with a new message ready. You still send it.</p>
        </>
      )}
    </div>
  );
}
