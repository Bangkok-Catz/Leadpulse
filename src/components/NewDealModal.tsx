'use client';

// ─── New deal ───
// Three choices (Pat, 2026-12-26): who, which product, what happens next. It opens ready to
// save, so with an account picked it is one tap on Start deal. The rules are in
// utils/new-deal.ts; everything rarely needed waits behind More.

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import clsx from 'clsx';
import type { Company, Deal, DealWorkflowAction, SampleStatus } from '@/types/crm';
import * as crm from '@/lib/crm';
import { useCrm } from '@/components/CrmProvider';
import { useToast } from '@/components/ToastProvider';
import Drawing, { type DrawingName } from '@/components/art/Drawing';
import DayTile, { Tile, shortDate } from '@/components/art/Tile';
import WhoView, { Chip, CloseButton, field, focusRing } from '@/components/log/WhoView';
import ModalShell from '@/components/motion/ModalShell';
import { ACQUISITION_SOURCE_OPTIONS, normalizeAcquisition } from '@/utils/acquisition-source';
import { localDateKey } from '@/utils/deal-board';
import { SAMPLE_STATUS_OPTIONS, WORKFLOW_LANES, addDaysToDateKey } from '@/utils/deal-workflow';
import type { Found } from '@/utils/find-account';
import { buildNewDeal, firstDate, firstStep, needsDate, type NewDeal, type ProductPick } from '@/utils/new-deal';
import { likelyPerson, openDealsOf } from '@/utils/touch-form';

const PRODUCTS: { value: ProductPick; word: string; label?: string; art: DrawingName }[] = [
  { value: 'Butter', word: 'Butter', art: 'butter' },
  { value: 'Condensed Milk', word: 'Condensed', label: 'Condensed milk', art: 'milk' },
  { value: 'Both', word: 'Both', art: 'both' },
  { value: 'other', word: 'Other', art: 'more' },
];
const PRIORITIES: { value: Deal['priority']; label: string }[] = [
  { value: 'high', label: 'High' }, { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Low' },
];

export default function NewDealModal({ isOpen, onClose, companyId, onAdd }: {
  isOpen: boolean;
  onClose: () => void;
  /** the account it is for; left out, the form asks who first */
  companyId?: string;
  /** the name typed is not in LeadPulse yet: add it, then come back here */
  onAdd: (query: string) => void;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <ModalShell
      open={isOpen}
      onClose={onClose}
      lockDismiss={saving}
      panelClassName="bg-white dark:bg-clay-card md:max-w-md md:rounded-3xl rounded-t-3xl shadow-2xl max-h-[92vh] flex flex-col"
    >
      {/* Mounted fresh each time it opens, so nothing from the last deal is left in it. */}
      <NewDealForm key={companyId ?? 'anyone'} startCompanyId={companyId ?? null} onClose={onClose} onAdd={onAdd} saving={saving} setSaving={setSaving} />
    </ModalShell>
  );
}

function NewDealForm({ startCompanyId, onClose, onAdd, saving, setSaving }: {
  startCompanyId: string | null;
  onClose: () => void;
  onAdd: (query: string) => void;
  saving: boolean;
  setSaving: (saving: boolean) => void;
}) {
  const { companies, contacts, deals, createDeal, undoActivity } = useCrm();
  const { addToast } = useToast();
  const router = useRouter();
  const today = localDateKey();

  // ─── Who ───
  const [companyId, setCompanyId] = useState(startCompanyId);
  const [contactIds, setContactIds] = useState<string[]>(() => {
    const person = likelyPerson(null, companies.find(c => c.id === startCompanyId), contacts);
    return person ? [person.id] : [];
  });
  const company = companies.find(c => c.id === companyId);
  const person = contacts.find(c => c.id === contactIds[0]);
  const name = company?.name ?? person?.name ?? '';
  const personLine = company && person ? person.name : '';
  const [choosing, setChoosing] = useState(!name);
  const alreadyOpen = openDealsOf(companyId, deals)[0] ?? null;

  // ─── What ───
  const [product, setProduct] = useState<ProductPick>('Butter');
  const [otherProduct, setOtherProduct] = useState('');

  // ─── What happens next ───
  const [lane, setLane] = useState<DealWorkflowAction>('outreach');
  /** null until Pat types or picks: the stage's own suggestion shows */
  const [typedStep, setTypedStep] = useState<string | null>(null);
  const [chosenDate, setChosenDate] = useState<{ date: string | null } | null>(null);
  const [picking, setPicking] = useState(false);
  const nextStep = typedStep ?? firstStep(lane, company);
  const date = chosenDate ? chosenDate.date : firstDate(lane, today);

  // ─── More ───
  const [moreOpen, setMoreOpen] = useState(false);
  const [sampleStatus, setSampleStatus] = useState<SampleStatus | null>(null);
  const [value, setValue] = useState('');
  const [priority, setPriority] = useState<Deal['priority']>('medium');
  const [ask, setAsk] = useState('');
  /** null until Pat changes it: the account's own source shows */
  const [source, setSource] = useState<{ source: string; campaign: string } | null>(null);
  const shownSource = source ?? { source: company?.acquisition_source ?? '', campaign: company?.acquisition_campaign ?? '' };

  const [drawn, setDrawn] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const startRef = useRef<HTMLButtonElement>(null);

  const leaveWho = () => {
    setChoosing(false);
    setError(null);
    requestAnimationFrame(() => startRef.current?.focus({ preventScroll: true }));
  };
  const chooseWho = (row: Found) => {
    const picked = row.person ?? likelyPerson(null, row.company ?? undefined, contacts);
    setCompanyId(row.company?.id ?? null);
    setContactIds(picked ? [picked.id] : []);
    if (row.company?.id !== companyId) setSource(null);
    leaveWho();
  };
  const chooseDate = (key: string, next: string | null) => {
    setPicking(false);
    setChosenDate({ date: next });
    setDrawn(key);
    setError(null);
  };

  const saveSource = async (account: Company) => {
    if (!source) return;
    const patch = normalizeAcquisition({ acquisition_source: source.source, acquisition_campaign: source.campaign });
    if (patch.acquisition_source === (account.acquisition_source ?? null) && patch.acquisition_campaign === (account.acquisition_campaign ?? null)) return;
    await crm.updateCompany(account.id, patch);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (picking && !date) { setError('Pick a date, or choose None.'); return; }
    let deal: NewDeal;
    try {
      deal = buildNewDeal({
        companyId, companyName: company?.name ?? '', contactIds, contactName: person?.name ?? '',
        product, otherProduct, nextStep, date, lane, sampleStatus, value, priority, ask,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start it.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // The source belongs to the account, so it is saved there first.
      if (company) await saveSource(company);
      const activityId = await createDeal(deal);
      addToast(`Deal started · ${name}`, 'success', activityId ? {
        label: 'Undo',
        onClick: () => {
          void undoActivity(activityId).then(done => addToast(done ? 'Undone' : 'Could not undo it.', done ? 'success' : 'error'));
        },
      } : undefined);
      onClose();
    } catch (err) {
      setError(`Could not start it. ${err instanceof Error ? err.message : 'Unknown error.'}`);
    } finally {
      setSaving(false);
    }
  };

  if (choosing) {
    return (
      <WhoView
        title="New deal with"
        verb="New deal with"
        companyId={companyId}
        companies={companies}
        contacts={contacts}
        deals={deals}
        contactIds={contactIds}
        onPerson={id => { setContactIds(id ? [id] : []); leaveWho(); }}
        onPick={chooseWho}
        onAdd={onAdd}
        onBack={name ? leaveWho : undefined}
        onClose={onClose}
      />
    );
  }

  const pages = [...new Set([firstDate(lane, today), today, addDaysToDateKey(today, 3), addDaysToDateKey(today, 7)])].slice(0, 2).sort();
  const ownDate = date && !pages.includes(date) ? date : null;

  return (
    <form
      onSubmit={handleSubmit}
      onKeyDown={event => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); event.currentTarget.requestSubmit(); }
      }}
      aria-label={`New deal · ${name}`}
      className="flex min-h-0 flex-1 flex-col text-clay-ink"
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-4">
        <button type="button" disabled={saving} onClick={() => setChoosing(true)} aria-label={`${name}${personLine ? `, ${personLine}` : ''}. Change`} className={clsx('flex min-h-13 min-w-0 items-center gap-2.5 rounded-xl text-left', focusRing)}>
          <Drawing name="face" className="h-11 w-11" />
          <span className="min-w-0">
            <span className="block truncate text-lg font-semibold leading-tight">{name}</span>
            {personLine && <span className="block truncate text-sm text-clay-muted">{personLine}</span>}
          </span>
        </button>
        <CloseButton onClick={onClose} disabled={saving} />
      </div>

      <fieldset disabled={saving} className="min-h-0 min-w-0 flex-1 space-y-3.5 overflow-y-auto px-4 pb-1 pt-3 disabled:opacity-70">
        {alreadyOpen && (
          <div role="status" className="flex items-center justify-between gap-3 rounded-xl bg-clay-ochre/10 py-1 pl-3.5 pr-1 text-sm">
            <span className="min-w-0 truncate">Already open: {alreadyOpen.product}</span>
            <button type="button" onClick={() => { onClose(); router.push(`/deals?deal=${alreadyOpen.id}`); }} className={clsx('min-h-11 shrink-0 rounded-lg px-3 font-semibold', focusRing)}>Open it</button>
          </div>
        )}

        <div role="group" aria-label="Product" className="grid grid-cols-4 gap-2">
          {PRODUCTS.map(item => (
            <Tile key={item.value} on={product === item.value} label={item.label} onClick={() => { setProduct(item.value); setDrawn(item.value); setError(null); }} className="gap-1 pb-2 pt-3 max-[380px]:text-xs">
              <Drawing name={item.art} className="h-12 w-12" pen={drawn === item.value && product === item.value} />
              {item.word}
            </Tile>
          ))}
        </div>
        {product === 'other' && (
          <input type="text" autoFocus aria-label="Which product?" placeholder="Which product?" value={otherProduct} onChange={event => setOtherProduct(event.target.value)} className={clsx(field, 'h-11')} />
        )}

        <input
          type="text"
          aria-label="Next step"
          placeholder="Next step"
          value={nextStep}
          onChange={event => setTypedStep(event.target.value)}
          className={clsx(field, 'h-12')}
        />

        <div role="group" aria-label="When">
          <div className="grid grid-cols-4 gap-2">
            {pages.map(page => (
              <DayTile key={page} date={page} today={today} on={!picking && date === page} label={page === today ? 'Today' : undefined} pen={drawn === page} onClick={() => chooseDate(page, page)} />
            ))}
            <Tile small on={picking || Boolean(ownDate)} label={ownDate ? `Pick a date, now ${shortDate(ownDate)}` : 'Pick a date'} onClick={() => { setPicking(true); setChosenDate({ date: ownDate }); setDrawn('pick'); setError(null); }}>
              {ownDate ? <Drawing name="leaf" day={Number(ownDate.slice(8, 10))} /> : <Drawing name="pick" pen={drawn === 'pick'} />}
              {ownDate ? shortDate(ownDate).split(' ')[1] : 'Pick'}
            </Tile>
            {!needsDate(lane) && (
              <Tile small on={!picking && !date} label="No date" onClick={() => chooseDate('none', null)}>
                <Drawing name="none" pen={drawn === 'none'} />
                None
              </Tile>
            )}
          </div>
          {picking && (
            <input type="date" autoFocus aria-label="Next step date" min={today} value={ownDate ?? ''} onChange={event => { setChosenDate({ date: event.target.value || null }); setError(null); }} className={clsx(field, 'mt-2 h-11')} />
          )}
        </div>

        <div className="flex min-h-11 justify-end text-[15px] text-clay-muted">
          <button type="button" onClick={() => setMoreOpen(open => !open)} aria-expanded={moreOpen} className={clsx('flex min-h-11 items-center gap-2 rounded-lg pl-2', focusRing)}>
            {moreOpen ? 'Less' : 'More'} <Drawing name="more" className="h-7.5 w-7.5 text-clay-ink" />
          </button>
        </div>

        {moreOpen && (
          <div className="space-y-3.5 pb-1">
            <input type="text" inputMode="decimal" aria-label="Value in baht" placeholder="Value, like 50,000" value={value} onChange={event => { setValue(event.target.value); setError(null); }} className={clsx(field, 'h-11')} />
            <div role="group" aria-label="Priority" className="flex flex-wrap items-center gap-1.5">
              <span aria-hidden="true" className="w-16 text-sm text-clay-muted">Priority</span>
              {PRIORITIES.map(option => <Chip key={option.value} on={priority === option.value} onClick={() => setPriority(option.value)}>{option.label}</Chip>)}
            </div>
            <input type="text" aria-label="One question for the draft" placeholder="One question for the draft" value={ask} onChange={event => setAsk(event.target.value)} className={clsx(field, 'h-11')} />
            <div role="group" aria-label="Stage" className="flex flex-wrap gap-1.5">
              {WORKFLOW_LANES.map(({ id, shortLabel }) => (
                <Chip key={id} on={lane === id} onClick={() => { setLane(id); setChosenDate(null); setPicking(false); setError(null); }}>{shortLabel}</Chip>
              ))}
            </div>
            {lane === 'sample' && (
              <div role="group" aria-label="Sample status" className="flex flex-wrap gap-1.5">
                {SAMPLE_STATUS_OPTIONS.map(option => (
                  <Chip key={option.value} on={sampleStatus === option.value} onClick={() => { setSampleStatus(option.value); setError(null); }}>{option.label}</Chip>
                ))}
              </div>
            )}
            {company && (
              <div className="grid grid-cols-2 gap-2">
                <select aria-label="Where they came from" value={shownSource.source} onChange={event => setSource({ ...shownSource, source: event.target.value })} className={clsx(field, 'h-11', !shownSource.source && 'col-span-2')}>
                  <option value="">Where they came from</option>
                  {ACQUISITION_SOURCE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                {shownSource.source && (
                  <input type="text" aria-label="Campaign or ad" placeholder="Campaign or ad" value={shownSource.campaign} onChange={event => setSource({ ...shownSource, campaign: event.target.value })} className={clsx(field, 'h-11')} />
                )}
              </div>
            )}
          </div>
        )}
      </fieldset>

      <div className="space-y-2 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-2.5">
        {error && <p role="alert" className="text-sm text-clay-error">{error}</p>}
        <button
          ref={startRef}
          type="submit"
          disabled={saving}
          title="Start deal (⌘ Enter)"
          className={clsx('inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-clay-ink text-[15px] font-semibold text-clay-canvas hover:opacity-90 disabled:opacity-60', focusRing)}
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {saving ? 'Starting…' : 'Start deal'}
        </button>
      </div>
    </form>
  );
}
