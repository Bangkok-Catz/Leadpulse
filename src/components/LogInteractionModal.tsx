'use client';

// ─── The log form ───
// Drawings instead of words (Pat, 2026-12-26). It opens ready to save: DM, the likely person
// and the next date are picked, so most logs are one tap on Log. What each drawing saves is in
// utils/touch-form.ts. Everything rarely needed waits behind More.

import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import clsx from 'clsx';
import type { Company, Contact, Deal, DealWorkflowAction, Meeting, SampleStatus } from '@/types/crm';
import * as crm from '@/lib/crm';
import { undoTouch, type AfterLog, type SavedTouch } from '@/lib/undo-touch';
import { useCrm } from '@/components/CrmProvider';
import { useToast } from '@/components/ToastProvider';
import Drawing, { type DrawingName } from '@/components/art/Drawing';
import FindRow, { foundKey, foundName } from '@/components/log/FindRow';
import ModalShell from '@/components/motion/ModalShell';
import { SAMPLE_STATUS_OPTIONS, WORKFLOW_BY_ID, addDaysToDateKey, getWorkflowAction } from '@/utils/deal-workflow';
import { formatScheduleDate, type ScheduleIntent } from '@/utils/deal-schedule';
import { localDateKey } from '@/utils/deal-board';
import { findAccounts, type Found } from '@/utils/find-account';
import { lanePrefill } from '@/utils/lane-playbook';
import {
  automaticLane, buildTouch, dateOf, datePages, defaultNext, isClosedDeal, laneChoices, laneNeedsDate, likelyPerson,
  openDealsOf, peopleAt, touchChangeLabel, touchLabel, type BuiltTouch, type TouchKind,
} from '@/utils/touch-form';

interface LogInteractionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (meeting: Omit<Meeting, 'id' | 'created_at'>) => Promise<Meeting | void>;
  /** runs once the touch is saved (a check-in moves the account's next date); returns what Undo needs */
  afterSave?: (meeting: Omit<Meeting, 'id' | 'created_at'>) => Promise<AfterLog | null>;
  deals: Deal[];
  contacts: Contact[];
  companies: Company[];
  selectedDealId?: string;
  initialContactIds?: string[];
  initialCompanyId?: string;
  /** open on this drawing instead of DM, e.g. Email after sending a drafted email */
  initialChannel?: 'call' | 'email' | 'dm' | 'meeting';
  /** a note already written, e.g. "First outreach message sent" */
  initialNotes?: string;
  /** opened from one account's own page: the person can change, the account cannot */
  lockAccount?: boolean;
}

const TILES: { kind: Exclude<TouchKind, 'note'>; word: string; art: DrawingName }[] = [
  { kind: 'dm', word: 'DM', art: 'dm' },
  { kind: 'call', word: 'Call', art: 'call' },
  { kind: 'visit', word: 'Visit', art: 'visit' },
  { kind: 'email', word: 'Email', art: 'email' },
  { kind: 'sample', word: 'Sample', art: 'sample' },
  { kind: 'reply', word: 'Reply', art: 'reply' },
];

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-lavender';
const field = 'w-full rounded-xl border border-clay-hairline bg-transparent px-3.5 text-base text-clay-ink placeholder:text-clay-muted focus:border-clay-ink/40 focus:outline-none focus:ring-2 focus:ring-clay-lavender/40';

const shortDate = (dateKey: string) => formatScheduleDate(dateKey).replace(/^0/, '').replace(/ \d{4}$/, '');
const dayOf = (dateKey: string) => Number(dateKey.slice(8, 10));
const monthOf = (dateKey: string) => shortDate(dateKey).split(' ')[1];
const sameIntent = (a: ScheduleIntent, b: ScheduleIntent) =>
  a.mode === b.mode && (a.mode !== 'replace' || b.mode !== 'replace' || a.date === b.date);

export default function LogInteractionModal({ isOpen, onClose, ...form }: LogInteractionModalProps) {
  const [saving, setSaving] = useState(false);
  return (
    <ModalShell
      open={isOpen}
      onClose={onClose}
      lockDismiss={saving}
      panelClassName="bg-white dark:bg-clay-card md:max-w-md md:rounded-3xl rounded-t-3xl shadow-2xl max-h-[92vh] flex flex-col"
    >
      {/* Mounted fresh each time it opens, so nothing from the last log is left in it. A data
          refresh while it is open keeps what is typed. */}
      <LogForm key={`${form.selectedDealId}|${form.initialCompanyId}`} {...form} onClose={onClose} saving={saving} setSaving={setSaving} />
    </ModalShell>
  );
}

function LogForm({
  onClose, onSave, afterSave, deals, contacts, companies, selectedDealId, initialContactIds, initialCompanyId,
  initialChannel, initialNotes, lockAccount = false, saving, setSaving,
}: Omit<LogInteractionModalProps, 'isOpen'> & { saving: boolean; setSaving: (saving: boolean) => void }) {
  const { refresh, logActivity, undoActivity } = useCrm();
  const { addToast } = useToast();
  const today = localDateKey();

  // ─── Who ───
  const startDeal = selectedDealId
    ? deals.find(item => item.id === selectedDealId) ?? null
    : openDealsOf(initialCompanyId, deals)[0] ?? null;
  const startCompanyId = startDeal?.company_id ?? initialCompanyId ?? null;
  const [companyId, setCompanyId] = useState<string | null>(startCompanyId);
  const [dealId, setDealId] = useState<string | null>(startDeal?.id ?? null);
  const [contactIds, setContactIds] = useState<string[]>(() => {
    if (initialContactIds?.length) return initialContactIds;
    const person = likelyPerson(startDeal, companies.find(c => c.id === startCompanyId), contacts);
    return person ? [person.id] : [];
  });
  const deal = deals.find(item => item.id === dealId) ?? null;
  const company = companies.find(c => c.id === companyId);
  const people = contacts.filter(c => contactIds.includes(c.id));
  const name = company?.name ?? deal?.client ?? people[0]?.name ?? '';
  const personLine = name === people[0]?.name ? '' : people.map(c => c.name).join(', ');
  const [choosing, setChoosing] = useState(!name);

  // ─── What happened ───
  const [kind, setKind] = useState<TouchKind>(initialChannel === 'meeting' ? 'visit' : initialChannel ?? 'dm');
  const [text, setText] = useState(initialNotes ?? '');
  const [words, setWords] = useState('');
  const [noteOpen, setNoteOpen] = useState(Boolean(initialNotes));
  const [moreOpen, setMoreOpen] = useState(false);
  const [date, setDate] = useState(today);
  /** a lane Pat chose; null = the move this touch makes by itself */
  const [lane, setLane] = useState<DealWorkflowAction | null>(null);
  const [sampleStatus, setSampleStatus] = useState<SampleStatus | null>(null);
  /** null until Pat types: the lane he chose may suggest one */
  const [typedNextAction, setTypedNextAction] = useState<string | null>(null);
  /** null until Pat picks a date: the form's own suggestion follows the drawing */
  const [chosenNext, setChosenNext] = useState<ScheduleIntent | null>(null);
  const [picking, setPicking] = useState(false);
  /** the control just tapped, whose line draws itself in */
  const [drawn, setDrawn] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  /** the touch is saved, its deal change is not: only that part is tried again */
  const [pending, setPending] = useState<{ dealId: string; expectedUpdatedAt: string; built: BuiltTouch; saved: SavedTouch; label: string } | null>(null);

  const formRef = useRef<HTMLFormElement>(null);
  const logRef = useRef<HTMLButtonElement>(null);

  const choices = laneChoices(deal, kind);
  const currentLane = deal ? getWorkflowAction(deal) : null;
  const shownLane = lane ?? (deal ? automaticLane(deal, kind) : null);
  const needsDate = laneNeedsDate(deal, lane);
  const suggestedNext = defaultNext(deal, kind, lane, today);
  const next = chosenNext ?? suggestedNext;
  const suggestedAction = deal && lane && lane !== currentLane ? lanePrefill(deal, lane, today).nextAction ?? '' : '';
  const nextAction = typedNextAction ?? suggestedAction;
  const openDeals = selectedDealId ? [] : openDealsOf(companyId, deals);

  const chooseKind = (to: TouchKind) => {
    setKind(to);
    setDrawn(to);
    setError(null);
    // A lane the new event does not allow is dropped, never silently kept.
    if (lane && !laneChoices(deal, to).some(option => option.target === lane) && lane !== currentLane) setLane(null);
    if (to === 'note') setNoteOpen(true);
  };

  const leaveWho = () => {
    setChoosing(false);
    setError(null);
    // The next thing is Log itself, so Enter saves.
    requestAnimationFrame(() => logRef.current?.focus({ preventScroll: true }));
  };

  const chooseWho = (row: Found) => {
    const nextDeal = row.company && row.company.id === companyId ? deal : row.deal;
    setCompanyId(row.company?.id ?? null);
    setDealId(nextDeal?.id ?? null);
    const person = row.person ?? likelyPerson(nextDeal, row.company ?? undefined, contacts);
    setContactIds(person ? [person.id] : []);
    if (nextDeal?.id !== deal?.id) { setLane(null); setSampleStatus(null); setTypedNextAction(null); setChosenNext(null); setPicking(false); }
    leaveWho();
  };

  const chooseDate = (key: string, intent: ScheduleIntent) => {
    setPicking(false);
    setChosenNext(intent);
    setDrawn(key);
    setError(null);
  };

  const finish = (saved: SavedTouch, when: string | null) => {
    addToast(
      `${touchLabel(kind)} · ${name}${when ? ` · next ${shortDate(when)}` : ''}`,
      'success',
      saved.meetingId ? {
        label: 'Undo',
        onClick: () => {
          undoTouch(saved, undoActivity)
            .then(() => addToast('Undone'))
            .catch(err => addToast(`Could not undo: ${err instanceof Error ? err.message : 'unknown error'}`, 'error'))
            .finally(() => { void refresh(); });
        },
      } : undefined,
    );
    onClose();
  };

  const saveDeal = async (request: NonNullable<typeof pending>) => {
    await crm.updateDealIfUnchanged(request.dealId, request.expectedUpdatedAt, request.built.dealPatch);
    const activityId = logActivity({
      type: 'edit', entity: 'deal', entityId: request.dealId, label: request.label,
      description: `${name}: ${touchLabel(kind)}`, undoPayload: request.built.before,
    });
    await refresh();
    return { ...request.saved, dealId: request.dealId, activityId, before: request.built.before };
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (kind === 'note' && !text.trim()) { setError('Write the note first.'); return; }
    if (picking && next.mode !== 'replace') { setError('Pick a date, or choose None.'); return; }

    let built: BuiltTouch;
    try {
      built = pending?.built ?? buildTouch({ kind, text, words, deal, companyId, contactIds, date, next, lane, nextAction, sampleStatus });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log it.');
      return;
    }

    const when = deal && !isClosedDeal(deal) ? dateOf(deal, next) : null;
    setSaving(true);
    setError(null);
    let request = pending;
    try {
      if (!request) {
        const meeting = await onSave(built.meeting);
        const after = afterSave ? await afterSave(built.meeting).catch(() => null) : null;
        const saved: SavedTouch = {
          meetingId: meeting && 'id' in meeting ? meeting.id : null,
          rewardMeetingId: after?.rewardMeetingId ?? null,
          dealId: null,
          activityId: null,
          before: {},
          companyId: company?.id ?? null,
          companyBefore: company ? { last_contact_date: company.last_contact_date ?? null, ...after?.companyBefore } : null,
          peopleBefore: people.map(({ id, last_contacted_date }) => ({ id, last_contacted_date: last_contacted_date ?? null })),
        };
        if (!deal || Object.keys(built.dealPatch).length === 0) {
          finish(saved, when);
          return;
        }
        request = { dealId: deal.id, expectedUpdatedAt: deal.updated_at, built, saved, label: touchChangeLabel(kind, built.movedTo) };
        setPending(request);
      }
      finish(await saveDeal(request), when);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown error.';
      setError(request ? `Logged, but the deal did not update. ${reason}` : `Could not log it. ${reason}`);
    } finally {
      setSaving(false);
    }
  };

  if (choosing) {
    return (
      <WhoView
        companyId={companyId}
        lockAccount={lockAccount}
        companies={companies}
        contacts={contacts}
        deals={deals}
        contactIds={contactIds}
        onPerson={id => { setContactIds(id ? [id] : []); leaveWho(); }}
        onPick={chooseWho}
        onBack={name ? leaveWho : undefined}
        onClose={onClose}
      />
    );
  }

  const canChooseWho = !lockAccount || peopleAt(companyId, contacts).length > 0;
  const who = (
    <>
      <Drawing name="face" className="h-11 w-11" />
      <span className="min-w-0">
        <span className="block truncate text-lg font-semibold leading-tight">{name}</span>
        {personLine && <span className="block truncate text-sm text-clay-muted">{personLine}</span>}
      </span>
    </>
  );
  const dated = deal && !isClosedDeal(deal);
  const pages = dated ? datePages(deal, kind, lane, today) : [];
  const ownDate = next.mode === 'replace' && !pages.some(page => sameIntent(page.intent, next)) ? next.date : null;
  const noDate = next.mode === 'clear' || (next.mode === 'preserve' && !deal?.followup_date);

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      onKeyDown={event => {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          formRef.current?.requestSubmit();
        }
      }}
      className="flex min-h-0 flex-1 flex-col text-clay-ink"
      aria-label={`Log · ${name}`}
    >
      <div className="flex items-center justify-between gap-2 px-4 pt-4">
        {canChooseWho && !pending ? (
          <button type="button" onClick={() => setChoosing(true)} aria-label={`${name}${personLine ? `, ${personLine}` : ''}. Change`} className={clsx('flex min-h-13 min-w-0 items-center gap-2.5 rounded-xl text-left', focusRing)}>
            {who}
          </button>
        ) : <div className="flex min-h-13 min-w-0 items-center gap-2.5">{who}</div>}
        <CloseButton onClick={onClose} disabled={saving} />
      </div>

      <fieldset disabled={saving || Boolean(pending)} className="min-h-0 min-w-0 flex-1 space-y-3.5 overflow-y-auto px-4 pb-1 pt-3 disabled:opacity-70">
        {openDeals.length > 1 && (
          <div role="group" aria-label="Which deal" className="flex flex-wrap gap-1.5">
            {openDeals.map(item => (
              <Chip key={item.id} on={item.id === dealId} onClick={() => { setDealId(item.id === dealId ? null : item.id); setLane(null); setChosenNext(null); setTypedNextAction(null); setPicking(false); }}>
                {item.product} · {WORKFLOW_BY_ID[getWorkflowAction(item)].shortLabel}
              </Chip>
            ))}
          </div>
        )}

        <div role="group" aria-label="What happened" className="grid grid-cols-3 gap-2">
          {TILES.map(tile => (
            <Tile key={tile.kind} on={kind === tile.kind} onClick={() => chooseKind(tile.kind)} className="gap-1 pb-2 pt-3">
              <Drawing name={tile.art} className="h-13 w-13" pen={drawn === tile.kind && kind === tile.kind} />
              {tile.word}
            </Tile>
          ))}
        </div>

        {kind === 'reply' && (
          <textarea
            value={words}
            onChange={event => setWords(event.target.value)}
            rows={3}
            autoFocus
            aria-label="Their exact words"
            placeholder={deal?.buyer_reply ? 'Paste their reply (left empty, the last one is cleared)' : 'Paste their reply'}
            className={clsx(field, 'block resize-none py-3')}
          />
        )}
        {noteOpen && (
          <textarea
            value={text}
            onChange={event => setText(event.target.value)}
            rows={2}
            autoFocus={!initialNotes}
            aria-label="Note"
            placeholder="Note"
            className={clsx(field, 'block resize-none py-3')}
          />
        )}

        <div className="flex min-h-11 items-center justify-between text-[15px] text-clay-muted">
          {noteOpen ? <span /> : (
            <button type="button" onClick={() => setNoteOpen(true)} className={clsx('flex min-h-11 items-center gap-2 rounded-lg pr-2', focusRing)}>
              <Drawing name="note" className="h-7.5 w-7.5 text-clay-ink" /> Note
            </button>
          )}
          <button type="button" onClick={() => setMoreOpen(open => !open)} aria-expanded={moreOpen} className={clsx('flex min-h-11 items-center gap-2 rounded-lg pl-2', focusRing)}>
            {moreOpen ? 'Less' : 'More'} <Drawing name="more" className="h-7.5 w-7.5 text-clay-ink" />
          </button>
        </div>

        {moreOpen && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Chip on={date === today} onClick={() => setDate(today)}>Today</Chip>
              <Chip on={date === addDaysToDateKey(today, -1)} onClick={() => setDate(addDaysToDateKey(today, -1))}>Yesterday</Chip>
              <input
                type="date"
                aria-label="Day it happened"
                value={date}
                max={today}
                onChange={event => setDate(event.target.value || today)}
                className="h-11 rounded-xl border border-clay-hairline bg-transparent px-3 text-base text-clay-ink md:text-sm"
              />
              <Chip on={kind === 'note'} onClick={() => chooseKind(kind === 'note' ? 'dm' : 'note')}>Only a note</Chip>
            </div>
            {deal && currentLane && choices.length > 0 && (
              <div role="group" aria-label="Stage" className="flex flex-wrap gap-1.5">
                {[currentLane, ...choices.map(option => option.target)].map(target => (
                  <Chip key={target} on={shownLane === target} onClick={() => { setLane(target); setChosenNext(null); setPicking(false); setError(null); }}>
                    {WORKFLOW_BY_ID[target].shortLabel}
                  </Chip>
                ))}
              </div>
            )}
            {lane === 'sample' && lane !== currentLane && (
              <div role="group" aria-label="Sample status" className="flex flex-wrap gap-1.5">
                {SAMPLE_STATUS_OPTIONS.map(option => (
                  <Chip key={option.value} on={sampleStatus === option.value} onClick={() => { setSampleStatus(option.value); setError(null); }}>{option.label}</Chip>
                ))}
              </div>
            )}
            {deal && !isClosedDeal(deal) && (
              <input
                type="text"
                aria-label="Next step"
                value={nextAction}
                onChange={event => setTypedNextAction(event.target.value)}
                placeholder={deal.next_action || 'Next step'}
                className={clsx(field, 'h-11')}
              />
            )}
          </div>
        )}

        {dated && (
          <div role="group" aria-label="Next follow-up">
            <div className="grid grid-cols-4 gap-2">
              {pages.map(page => (
                <Tile
                  key={page.date}
                  small
                  on={!picking && sameIntent(page.intent, next)}
                  label={page.intent.mode === 'preserve' ? `Keep ${shortDate(page.date)}` : shortDate(page.date)}
                  onClick={() => chooseDate(page.date, page.intent)}
                >
                  <Drawing name="leaf" day={dayOf(page.date)} pen={drawn === page.date} />
                  <span className={clsx(page.date < today && 'text-clay-error')}>{monthOf(page.date)}</span>
                </Tile>
              ))}
              <Tile small on={picking || Boolean(ownDate)} label={ownDate ? `Pick a date, now ${shortDate(ownDate)}` : 'Pick a date'} onClick={() => { setPicking(true); setDrawn('pick'); setError(null); }}>
                {ownDate ? <Drawing name="leaf" day={dayOf(ownDate)} /> : <Drawing name="pick" pen={drawn === 'pick'} />}
                {ownDate ? monthOf(ownDate) : 'Pick'}
              </Tile>
              {!needsDate && (
                <Tile small on={!picking && noDate} label="No follow-up date" onClick={() => chooseDate('none', { mode: deal.followup_date ? 'clear' : 'preserve' })}>
                  <Drawing name="none" pen={drawn === 'none'} />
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
                onChange={event => { setChosenNext(event.target.value ? { mode: 'replace', date: event.target.value } : null); setError(null); }}
                className={clsx(field, 'mt-2 h-11')}
              />
            )}
          </div>
        )}
      </fieldset>

      <div className="space-y-2 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-2.5">
        {error && <p role="alert" className="text-sm text-clay-error">{error}</p>}
        <button
          ref={logRef}
          type="submit"
          disabled={saving}
          title="Log (⌘ Enter)"
          className={clsx('inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-clay-ink text-[15px] font-semibold text-clay-canvas hover:opacity-90 disabled:opacity-60', focusRing)}
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {saving ? 'Logging…' : pending ? 'Update the deal again' : 'Log'}
        </button>
      </div>
    </form>
  );
}

/** Who it was with: the people at this account, or a search for another one. */
function WhoView({ companyId, lockAccount, companies, contacts, deals, contactIds, onPerson, onPick, onBack, onClose }: {
  companyId: string | null;
  lockAccount: boolean;
  companies: Company[];
  contacts: Contact[];
  deals: Deal[];
  contactIds: string[];
  onPerson: (id: string | null) => void;
  onPick: (row: Found) => void;
  onBack?: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const here = query.trim() ? [] : peopleAt(companyId, contacts);
  const found = lockAccount ? [] : findAccounts({ query, companies, contacts, deals }).filter(row => query.trim() || row.company?.id !== companyId);
  return (
    <div role="group" aria-label="Who was it with?" className={clsx('flex min-h-0 flex-col text-clay-ink md:h-auto md:flex-1', !lockAccount && 'h-[88dvh]')}>
      <div className="flex items-center justify-between gap-2 px-4 pt-4">
        <h2 className="text-lg font-semibold">Who?</h2>
        <CloseButton onClick={onBack ?? onClose} label={onBack ? 'Back' : 'Close'} />
      </div>
      {!lockAccount && (
        <div className="px-4 pt-2">
          <SearchBox value={query} onChange={setQuery} onEnter={() => found[0] && onPick(found[0])} />
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-2">
        {here.length > 0 && (
          <div role="group" aria-label="People here" className="flex flex-wrap gap-1.5 py-2">
            {here.map(person => (
              <Chip key={person.id} on={contactIds.includes(person.id)} onClick={() => onPerson(person.id)}>{person.name}</Chip>
            ))}
            <Chip on={contactIds.length === 0} onClick={() => onPerson(null)}>No one</Chip>
          </div>
        )}
        <ul>
          {found.map(row => <FindRow key={foundKey(row)} row={row} label={`Log for ${foundName(row)}`} onPick={() => onPick(row)} />)}
        </ul>
        {query.trim() && found.length === 0 && <p className="py-4 text-sm text-clay-muted">No one by that name.</p>}
      </div>
    </div>
  );
}

export function SearchBox({ value, onChange, onEnter }: { value: string; onChange: (value: string) => void; onEnter?: () => void }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-clay-muted" aria-hidden="true" />
      <input
        type="search"
        autoFocus
        autoComplete="off"
        autoCorrect="off"
        aria-label="Name, phone or email"
        placeholder="Name, phone or email"
        value={value}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); onEnter?.(); } }}
        className={clsx(field, 'h-12 pl-10')}
      />
    </div>
  );
}

export function CloseButton({ onClick, disabled, label = 'Close' }: { onClick: () => void; disabled?: boolean; label?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} className={clsx('-mr-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-clay-muted hover:bg-clay-surface hover:text-clay-ink disabled:opacity-40', focusRing)}>
      <X className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}

/** A drawing with one word under it. */
function Tile({ on, onClick, label, small = false, className, children }: {
  on: boolean; onClick: () => void; label?: string; small?: boolean; className?: string; children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className={clsx(
        'grid min-w-0 justify-items-center rounded-2xl border-2 text-sm transition-colors',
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

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={clsx(
        'inline-flex min-h-11 items-center rounded-xl border px-3 text-sm transition-colors',
        on ? 'border-clay-ink bg-clay-lavender/25 font-semibold text-clay-ink' : 'border-clay-hairline text-clay-body hover:border-clay-ink/30 hover:text-clay-ink',
        focusRing,
      )}
    >
      {children}
    </button>
  );
}
