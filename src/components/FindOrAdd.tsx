'use client';

// ─── Find or add ───
// One box, on every page: type a name, phone, email or handle, or tap an app to see everyone on
// it, then log, open or start a deal. A name that is not in LeadPulse can be added from here, with
// where you talk, where they came from, and its details read from its link.
// Opens from the + on a phone, from the sidebar on a computer, or with ⌘K.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import clsx from 'clsx';
import { useCrm } from '@/components/CrmProvider';
import { FindContext } from '@/components/find-context';
import { useToast } from '@/components/ToastProvider';
import Drawing from '@/components/art/Drawing';
import { ChannelChips, ChannelEntry } from '@/components/channel/MainChannel';
import LinkFill from '@/components/LinkFill';
import LogInteractionModal from '@/components/LogInteractionModal';
import FindRow, { foundKey, foundName } from '@/components/log/FindRow';
import { AddRow, CloseButton, SearchBox, field, focusRing } from '@/components/log/WhoView';
import NewDealModal from '@/components/NewDealModal';
import ModalShell from '@/components/motion/ModalShell';
import { ACQUISITION_SOURCE_OPTIONS, isAcquisitionSource, type AcquisitionSource } from '@/utils/acquisition-source';
import type { ChannelKey } from '@/utils/contact-channels';
import { canAdd, findAccounts, type Found } from '@/utils/find-account';
import { existingAccount, leadRoute, linkInText, newAccount, routeContact, routeWith } from '@/utils/lead-apply';
import { CHANNEL_WORD } from '@/utils/main-channel';
import type { PageLead } from '@/utils/page-extract';

type Step =
  | { at: 'find' }
  | { at: 'add'; name: string; link: string | null; channel?: ChannelKey | null }
  | { at: 'log'; companyId?: string; contactIds?: string[] }
  | { at: 'deal'; companyId?: string };

const small = clsx('inline-flex min-h-11 shrink-0 items-center rounded-xl px-3.5 text-sm font-semibold transition-colors', focusRing);

export function FindOrAddProvider({ children }: { children: React.ReactNode }) {
  const { companies, contacts, deals, addMeeting } = useCrm();
  const [step, setStep] = useState<Step | null>(null);
  // The dialogs stay mounted while they close, so the last account they were for is kept.
  const [log, setLog] = useState<{ companyId?: string; contactIds?: string[] }>({});
  const [dealFor, setDealFor] = useState<string | undefined>();
  const close = useCallback(() => setStep(null), []);
  const openFind = useCallback(() => setStep({ at: 'find' }), []);

  const go = useCallback((to: Step) => {
    if (to.at === 'log') setLog({ companyId: to.companyId, contactIds: to.contactIds });
    if (to.at === 'deal') setDealFor(to.companyId);
    setStep(to);
  }, []);
  const openDeal = useCallback((companyId?: string) => go({ at: 'deal', companyId }), [go]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      // Another form may be open with something typed in it.
      if (!document.querySelector('[aria-modal="true"]')) openFind();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openFind]);

  const value = useMemo(() => ({ openFind, openDeal }), [openFind, openDeal]);
  return (
    <FindContext.Provider value={value}>
      {children}
      <button
        type="button"
        onClick={openFind}
        aria-label="Find or add"
        className={clsx('fixed bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-clay-ink text-clay-canvas shadow-lg motion-press lg:hidden', focusRing)}
      >
        <Plus className="h-7 w-7" aria-hidden="true" />
      </button>
      <ModalShell
        open={step?.at === 'find' || step?.at === 'add'}
        onClose={close}
        panelClassName="bg-white dark:bg-clay-card md:max-w-md md:rounded-3xl rounded-t-3xl shadow-2xl max-h-[92vh] flex flex-col"
      >
        {step?.at === 'add'
          ? <AddAccount name={step.name} link={step.link} startChannel={step.channel ?? null} onClose={close} onDeal={companyId => go({ at: 'deal', companyId })} />
          : <FindBox onClose={close} go={go} />}
      </ModalShell>
      <LogInteractionModal
        isOpen={step?.at === 'log'}
        onClose={close}
        onSave={addMeeting}
        deals={deals}
        contacts={contacts}
        companies={companies}
        initialCompanyId={log.companyId}
        initialContactIds={log.contactIds}
      />
      <NewDealModal
        isOpen={step?.at === 'deal'}
        onClose={close}
        companyId={dealFor}
        onAdd={query => { const link = linkInText(query); go({ at: 'add', name: link ? '' : query, link }); }}
      />
    </FindContext.Provider>
  );
}

function FindBox({ onClose, go }: { onClose: () => void; go: (step: Step) => void }) {
  const { companies, contacts, deals } = useCrm();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [channel, setChannel] = useState<ChannelKey | null>(null);
  const link = linkInText(query);
  const known = link ? existingAccount(companies, '', link) : null;
  const found: Found[] = known
    ? findAccounts({ query: known.name, companies: [known], contacts, deals })
    : findAccounts({ query, companies, contacts, deals, channel });

  const visit = (href: string) => { onClose(); router.push(href); };
  const logFor = (row: Found) => go({ at: 'log', companyId: row.company?.id, contactIds: row.person ? [row.person.id] : undefined });
  const open = (row: Found) => (row.company ? visit(`/companies?company=${row.company.id}`) : logFor(row));

  return (
    // Tall on a phone from the start, so the results stay above the keyboard.
    <div className="flex h-[88dvh] min-h-0 flex-col text-clay-ink md:h-auto md:flex-1">
      <div className="flex items-center gap-1 px-4 pt-4">
        <div className="min-w-0 flex-1"><SearchBox value={query} onChange={setQuery} onEnter={() => found[0] && logFor(found[0])} /></div>
        <CloseButton onClick={onClose} />
      </div>
      <div className="px-4 pt-2"><ChannelChips value={channel} onChange={setChannel} /></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-2">
        <ul aria-label={query.trim() ? 'Found' : channel ? `On ${CHANNEL_WORD[channel]}` : 'Recent'}>
          {found.map(row => {
            const { company, deal } = row;
            return (
              <FindRow key={foundKey(row)} row={row} label={company ? `Open ${foundName(row)}` : `Log for ${foundName(row)}`} onPick={() => open(row)}>
                {company && (
                  <button
                    type="button"
                    onClick={() => (deal ? visit(`/deals?deal=${deal.id}`) : go({ at: 'deal', companyId: company.id }))}
                    aria-label={deal ? `Open the deal with ${company.name}` : `Start a deal with ${company.name}`}
                    className={clsx(small, 'border border-clay-hairline hover:border-clay-ink/40')}
                  >
                    {deal ? 'Deal' : '+ Deal'}
                  </button>
                )}
                <button type="button" onClick={() => logFor(row)} aria-label={`Log for ${foundName(row)}`} className={clsx(small, 'bg-clay-ink text-clay-canvas hover:opacity-90')}>Log</button>
              </FindRow>
            );
          })}
        </ul>
        {channel && found.length === 0 && <p className="py-4 text-sm text-clay-muted">No one on {CHANNEL_WORD[channel]}{query.trim() ? ' by that name' : ' yet'}.</p>}
        {!known && canAdd(query, companies) && <AddRow query={query} onAdd={() => go({ at: 'add', name: link ? '' : query.trim(), link, channel })} />}
      </div>
    </div>
  );
}

function AddAccount({ name: startName, link, startChannel, onClose, onDeal }: {
  name: string;
  link: string | null;
  /** the app they were being looked for on */
  startChannel: ChannelKey | null;
  onClose: () => void;
  onDeal: (companyId: string) => void;
}) {
  const { companies, createCompany, createContact } = useCrm();
  const { addToast } = useToast();
  const [name, setName] = useState(startName);
  const [lead, setLead] = useState<PageLead | null>(null);
  const [channel, setChannel] = useState<ChannelKey | null>(startChannel);
  /** what Pat typed for each app; until then, what their page says shows */
  const [typed, setTyped] = useState<Partial<Record<ChannelKey, string>>>({});
  const handle = channel ? typed[channel] ?? (channel === 'whatsapp' ? '' : lead?.[channel] ?? '') : '';
  const [source, setSource] = useState<AcquisitionSource | null>(null);
  const [saving, setSaving] = useState<'deal' | 'only' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const twin = existingAccount(companies, name, lead?.website ?? '');

  const save = async (then: 'deal' | 'only') => {
    if (saving) return;
    if (!name.trim()) { setError('Type a name first.'); return; }
    setSaving(then);
    setError(null);
    try {
      const created = await createCompany(newAccount(name, lead, { source, channel }));
      // What was typed for the app, and an email, phone or LINE read from their page, are kept as ways to reach them.
      const route = routeWith(lead && leadRoute(lead), channel, handle);
      if (route) await createContact(routeContact(created.id, created.name, route)).catch(() => addToast('Added, but their contact details were not saved.', 'error'));
      if (then === 'deal') onDeal(created.id);
      else { addToast(`${created.name} added`); onClose(); }
    } catch (err) {
      setError(`Could not add it. ${err instanceof Error ? err.message : 'Unknown error.'}`);
      setSaving(null);
    }
  };

  return (
    <form onSubmit={event => { event.preventDefault(); void save('deal'); }} aria-label="New account" className="space-y-3.5 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-4 text-clay-ink">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2.5 text-lg font-semibold"><Drawing name="visit" /> New account</h2>
        <CloseButton onClick={onClose} disabled={Boolean(saving)} />
      </div>
      <input
        type="text"
        value={name}
        onChange={event => { setName(event.target.value); setError(null); }}
        autoFocus={!startName && !link}
        aria-label="Account name"
        placeholder="Name"
        className="h-12 w-full rounded-xl border border-clay-hairline bg-transparent px-3.5 text-base focus:outline-none focus:ring-2 focus:ring-clay-lavender/40"
      />
      <LinkFill initialLink={link} onLead={found => { setLead(found); setName(typed => typed.trim() ? typed : found.name ?? ''); }} />
      {twin && <p role="status" className="text-sm text-clay-muted">You already have {twin.name}.</p>}
      <ChannelEntry
        channel={channel}
        value={handle}
        onChannel={setChannel}
        onValue={value => channel && setTyped(before => ({ ...before, [channel]: value }))}
        className={clsx(field, 'h-12')}
      />
      <select aria-label="Where they came from" value={source ?? ''} onChange={event => setSource(isAcquisitionSource(event.target.value) ? event.target.value : null)} className={clsx(field, 'h-12', !source && 'text-clay-muted')}>
        <option value="">Where they came from</option>
        {ACQUISITION_SOURCE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      {error && <p role="alert" className="text-sm text-clay-error">{error}</p>}
      <div className="grid gap-2">
        <button type="submit" disabled={Boolean(saving)} className={clsx('inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-clay-ink text-[15px] font-semibold text-clay-canvas disabled:opacity-60', focusRing)}>
          {saving === 'deal' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Add and start a deal
        </button>
        <button type="button" onClick={() => void save('only')} disabled={Boolean(saving)} className={clsx('inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-clay-card text-[15px] font-semibold disabled:opacity-60 dark:bg-white/5', focusRing)}>
          {saving === 'only' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Add only
        </button>
      </div>
    </form>
  );
}
