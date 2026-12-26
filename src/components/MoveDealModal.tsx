'use client';

// ─── Moving a deal ───
// One question: where is it now? A drag opens it with the step picked, Move on a phone with
// the next one. How it happened, the next step and the date are filled in, so most moves are
// one tap. What each choice saves is in utils/move-deal.ts.

import { useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import clsx from 'clsx';
import * as crm from '@/lib/crm';
import { undoTouch, type SavedTouch } from '@/lib/undo-touch';
import { useCrm } from '@/components/CrmProvider';
import { useToast } from '@/components/ToastProvider';
import LaneIcon from '@/components/LaneIcon';
import Drawing from '@/components/art/Drawing';
import { Tile, shortDate } from '@/components/art/Tile';
import NextDates from '@/components/log/NextDates';
import WhoView, { CloseButton, WhoAvatar, field, focusRing, FormBody } from '@/components/log/WhoView';
import ModalShell from '@/components/motion/ModalShell';
import type { Deal, DealWorkflowAction } from '@/types/crm';
import type { ExitKind } from '@/utils/deal-close';
import { localDateKey } from '@/utils/deal-board';
import type { ScheduleIntent } from '@/utils/deal-schedule';
import { WORKFLOW_BY_ID, getWorkflowAction } from '@/utils/deal-workflow';
import {
  HOW, MOVE_STEPS, buildMove, contactDatesBefore, howChoices, moveDates, nextStep, startHow, stepNeedsDate, stepWords, suggestedAction,
  touchOf, touchedToday, type BuiltMove, type MoveHow, type MoveStep,
} from '@/utils/move-deal';
import { dateOf, likelyPerson, peopleAt } from '@/utils/touch-form';

interface MoveDealModalProps {
  deal: Deal;
  /** the column it was dropped on; left out, the form starts on the next step */
  step?: MoveStep;
  onClose: () => void;
  onMoved: (lane: DealWorkflowAction) => void;
  onExit: (kind: ExitKind) => void;
}

const EXITS: readonly { kind: ExitKind; word: string }[] = [
  { kind: 'won', word: 'Won' },
  { kind: 'lost', word: 'Lost' },
  { kind: 'park', word: 'Come back later' },
];

export default function MoveDealModal({ deal: opened, step: dropped, onClose, onMoved, onExit }: MoveDealModalProps) {
  const { deals, contacts, companies, meetings, addMeeting, refresh, logActivity, undoActivity } = useCrm();
  const { addToast } = useToast();
  const today = localDateKey();
  // The newest copy, so a second try after someone else's change is checked against that change.
  const deal = deals.find(item => item.id === opened.id) ?? opened;
  const company = companies.find(c => c.id === deal.company_id);

  const [contactIds, setContactIds] = useState<string[]>(() => {
    const person = likelyPerson(deal, company, contacts);
    return person ? [person.id] : [];
  });
  const [choosingWho, setChoosingWho] = useState(false);
  const people = contacts.filter(c => contactIds.includes(c.id));
  const name = company?.name ?? deal.client;
  const personLine = people.map(c => c.name).filter(person => person !== name).join(', ');

  const [step, setStep] = useState<MoveStep>(() => dropped ?? nextStep(deal));
  /** null until Pat picks: the form's own suggestion follows the step */
  const [chosenHow, setChosenHow] = useState<MoveHow | null>(null);
  const [chosenNext, setChosenNext] = useState<ScheduleIntent | null>(null);
  const [typedAction, setTypedAction] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState('');
  const [words, setWords] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** the deal has moved, its touch is not saved: only the touch is tried again */
  const [pending, setPending] = useState<{ built: BuiltMove; saved: SavedTouch; when: string | null } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const current = getWorkflowAction(deal);
  const how = chosenHow ?? startHow(deal, step, touchedToday(deal, meetings, today));
  const hows = howChoices(step);
  const dates = moveDates(deal, step, today);
  const next = chosenNext ?? dates.start;
  const action = typedAction ?? suggestedAction(deal, step);
  const ownAction = deal.next_action?.trim() ?? '';
  const ask = MOVE_STEPS.find(item => item.id === step)!.ask;
  const logs = Boolean(touchOf(deal, how));
  const moves = step !== current;

  const chooseStep = (to: MoveStep) => {
    setStep(to);
    setChosenHow(null);
    setChosenNext(null);
    setTypedAction(null);
    setPicking(false);
    setError(null);
  };

  const finish = (saved: SavedTouch, built: BuiltMove, when: string | null) => {
    addToast(
      `${built.moved ? stepWords(step) : 'Saved'} · ${name}${when ? ` · next ${shortDate(when)}` : ''}`,
      'success',
      {
        label: 'Undo',
        onClick: () => {
          undoTouch(saved, undoActivity)
            .then(() => addToast('Undone'))
            .catch(err => addToast(`Could not undo: ${err instanceof Error ? err.message : 'unknown error'}`, 'error'))
            .finally(() => { void refresh(); });
        },
      },
    );
    if (built.moved) onMoved(step);
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (picking && next.mode !== 'replace') { setError(stepNeedsDate(step) ? 'Pick a date.' : 'Pick a date, or choose None.'); return; }

    let request = pending;
    setSaving(true);
    setError(null);
    try {
      if (!request) {
        const built = buildMove({ deal, step, how, note, words, contactIds, next, nextAction: action, today });
        const saved: SavedTouch = { meetingId: null, rewardMeetingId: null, dealId: deal.id, activityId: null, before: built.before, companyId: null, companyBefore: null };
        const changes = Object.keys(built.dealPatch).length > 0;
        if (!changes && !built.meeting) { onClose(); return; }
        if (changes) {
          // The deal first: when it changed somewhere else, nothing is saved at all.
          await crm.updateDealIfUnchanged(deal.id, deal.updated_at, built.dealPatch);
          const lane = WORKFLOW_BY_ID[step];
          saved.activityId = logActivity({
            type: 'edit', entity: 'deal', entityId: deal.id, label: `${lane.icon} ${lane.label}`,
            description: built.moved ? `${deal.client} moved to the ${lane.shortLabel} lane` : `${deal.client} updated`, undoPayload: built.before,
          });
        }
        request = { built, saved, when: dateOf(deal, next) };
      }
      if (request.built.meeting) {
        setPending(request);
        const meeting = await addMeeting(request.built.meeting);
        request.saved = { ...request.saved, meetingId: meeting && 'id' in meeting ? meeting.id : null, ...contactDatesBefore(company, people) };
      }
      await refresh();
      finish(request.saved, request.built, request.when);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Unknown error.';
      setError(request ? `${request.built.moved ? 'Moved' : 'Saved'}, but what happened was not logged. ${reason}` : `Not moved. ${reason}`);
      await refresh();
    } finally {
      setSaving(false);
    }
  };

  const who = (
    <>
      <WhoAvatar company={company} name={name} />
      <span className="min-w-0">
        <span className="block truncate text-lg font-semibold leading-tight">{name}</span>
        {personLine && <span className="block truncate text-sm text-clay-muted">{personLine}</span>}
      </span>
    </>
  );

  return (
    <ModalShell
      open
      onClose={onClose}
      lockDismiss={saving}
      zClassName="z-[70]"
      panelClassName="bg-white dark:bg-clay-card md:max-w-md md:rounded-3xl rounded-t-3xl shadow-2xl max-h-[92vh] flex flex-col"
    >
      {choosingWho ? (
        <WhoView
          companyId={deal.company_id}
          lockAccount
          companies={companies}
          contacts={contacts}
          deals={deals}
          contactIds={contactIds}
          onPerson={id => { setContactIds(id ? [id] : []); setChoosingWho(false); }}
          onPick={() => {}}
          onBack={() => setChoosingWho(false)}
          onClose={onClose}
        />
      ) : (
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          onKeyDown={event => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
          aria-label={`Move · ${name}`}
          className="flex min-h-0 flex-1 flex-col text-clay-ink"
        >
          <div className="flex items-center justify-between gap-2 px-4 pt-4">
            {!pending && peopleAt(deal.company_id, contacts).length > 0 ? (
              <button type="button" onClick={() => setChoosingWho(true)} aria-label={`${name}${personLine ? `, ${personLine}` : ''}. Change the person`} className={clsx('flex min-h-13 min-w-0 items-center gap-2.5 rounded-xl text-left', focusRing)}>
                {who}
              </button>
            ) : <div className="flex min-h-13 min-w-0 items-center gap-2.5">{who}</div>}
            <CloseButton onClick={onClose} disabled={saving} />
          </div>

          <FormBody disabled={saving || Boolean(pending)}>
            <div>
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <h2 id="move-where" className="text-[15px] font-semibold">Where is it now?</h2>
                {moves && <span className="truncate text-sm text-clay-muted">was {stepWords(current).replace(/^\w/, first => first.toLowerCase())}</span>}
              </div>
              <div role="group" aria-labelledby="move-where" className="grid grid-cols-5 gap-1 min-[380px]:gap-1.5">
                {MOVE_STEPS.map(item => (
                  <Tile key={item.id} on={step === item.id} onClick={() => chooseStep(item.id)} className="content-start gap-1.5 px-0 py-3 text-center leading-tight">
                    <LaneIcon lane={item.id} className="h-5 w-5" />
                    {item.words}
                  </Tile>
                ))}
              </div>
            </div>

            {hows.length > 0 && (
              <div role="group" aria-label="What happened?" className={clsx('grid gap-1 min-[380px]:gap-1.5', hows.length === 2 ? 'grid-cols-2' : hows.length === 5 ? 'grid-cols-5' : 'grid-cols-6')}>
                {hows.map(id => (
                  <Tile key={id} on={how === id} onClick={() => { setChosenHow(id); setError(null); }} className="content-start gap-1 px-0 py-2.5 text-center leading-tight">
                    <Drawing name={HOW[id].art} className="h-5 w-5" />
                    {HOW[id].word}
                  </Tile>
                ))}
              </div>
            )}

            {how === 'reply' && (
              <textarea
                value={words}
                onChange={event => setWords(event.target.value)}
                rows={3}
                aria-label="Their exact words"
                placeholder={deal.buyer_reply ? 'Paste their reply (left empty, the last one is cleared)' : 'Paste their reply'}
                className={clsx(field, 'block resize-none py-3')}
              />
            )}
            {step !== 'outreach' && (
              <input type="text" aria-label="Note" placeholder={ask} value={note} onChange={event => setNote(event.target.value)} className={clsx(field, 'h-12')} />
            )}

            <div>
              <label className="flex items-center gap-2.5">
                <span className="shrink-0 text-[15px] font-semibold">Next</span>
                <input
                  type="text"
                  value={action}
                  onChange={event => setTypedAction(event.target.value)}
                  placeholder={step === 'outreach' ? ask : ownAction || 'Next step'}
                  className={clsx(field, 'h-12')}
                />
              </label>
              {ownAction && action.trim() && action.trim() !== ownAction && (
                <button type="button" onClick={() => setTypedAction(ownAction)} className={clsx('mt-1 flex min-h-11 w-full items-center gap-1.5 rounded-lg text-left text-sm text-clay-muted hover:text-clay-ink md:min-h-8', focusRing)}>
                  <span className="shrink-0 font-semibold">Keep</span>
                  <span className="truncate">{ownAction}</span>
                </button>
              )}
            </div>

            <NextDates
              pages={dates.pages}
              next={next}
              today={today}
              saved={deal.followup_date || null}
              optional={!stepNeedsDate(step)}
              picking={picking}
              onPicking={() => { setPicking(true); setError(null); }}
              onChoose={intent => { setPicking(false); setChosenNext(intent); setError(null); }}
              onDate={picked => { setChosenNext(picked ? { mode: 'replace', date: picked } : null); setError(null); }}
            />
          </FormBody>

          <div className="px-4 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] pt-3.5">
            {error && <p role="alert" className="mb-2 text-sm text-clay-error">{error}</p>}
            <button
              type="submit"
              disabled={saving}
              className={clsx('inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-clay-ink text-[15px] font-semibold text-clay-canvas hover:opacity-90 disabled:opacity-60', focusRing)}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {saving ? 'Saving…' : pending ? 'Log it again' : moves ? (logs ? 'Move and log it' : 'Move') : logs ? 'Log it' : 'Save'}
            </button>
            {!pending && (
              <div role="group" aria-label="Or close it" className="mt-1 flex justify-center gap-1">
                {EXITS.map(({ kind, word }) => (
                  <button key={kind} type="button" disabled={saving} onClick={() => onExit(kind)} className={clsx('flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-sm text-clay-muted hover:text-clay-ink disabled:opacity-50', focusRing)}>
                    <Drawing name={kind} className="h-4 w-4" />
                    {word}
                  </button>
                ))}
              </div>
            )}
          </div>
        </form>
      )}
    </ModalShell>
  );
}
