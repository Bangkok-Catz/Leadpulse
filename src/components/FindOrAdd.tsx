'use client';

// ─── Find or add ───
// One box, on every page: type a name, phone or email, then log, open or start a deal. A name
// that is not in LeadPulse can be added from here, with its details read from its link.
// Opens from the + on a phone, from the sidebar on a computer, or with ⌘K.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import clsx from 'clsx';
import * as crm from '@/lib/crm';
import { useCrm } from '@/components/CrmProvider';
import { FindContext } from '@/components/find-context';
import { useToast } from '@/components/ToastProvider';
import CreateModal from '@/components/CreateModal';
import Drawing from '@/components/art/Drawing';
import LinkFill from '@/components/LinkFill';
import LogInteractionModal, { CloseButton, SearchBox } from '@/components/LogInteractionModal';
import FindRow, { foundKey, foundName } from '@/components/log/FindRow';
import ModalShell from '@/components/motion/ModalShell';
import { splitDealFormSource } from '@/utils/acquisition-source';
import { canAdd, findAccounts, type Found } from '@/utils/find-account';
import { existingAccount, leadRoute, linkInText, newAccount, routeContact } from '@/utils/lead-apply';
import type { PageLead } from '@/utils/page-extract';

type Step =
  | { at: 'find' }
  | { at: 'add'; name: string; link: string | null }
  | { at: 'log'; companyId?: string; contactIds?: string[] }
  | { at: 'deal'; companyId: string };

const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-lavender';
const small = clsx('inline-flex min-h-11 shrink-0 items-center rounded-xl px-3.5 text-sm font-semibold transition-colors', focusRing);

export function FindOrAddProvider({ children }: { children: React.ReactNode }) {
  const { companies, contacts, deals, addMeeting, createDeal } = useCrm();
  const [step, setStep] = useState<Step | null>(null);
  // The dialogs stay mounted while they close, so the last account they were for is kept.
  const [log, setLog] = useState<{ companyId?: string; contactIds?: string[] }>({});
  const [dealFor, setDealFor] = useState<{ company_id: string } | undefined>();
  const close = useCallback(() => setStep(null), []);
  const openFind = useCallback(() => setStep({ at: 'find' }), []);

  const go = (to: Step) => {
    if (to.at === 'log') setLog({ companyId: to.companyId, contactIds: to.contactIds });
    if (to.at === 'deal') setDealFor({ company_id: to.companyId });
    setStep(to);
  };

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

  const value = useMemo(() => ({ openFind }), [openFind]);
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
          ? <AddAccount name={step.name} link={step.link} onClose={close} onDeal={companyId => go({ at: 'deal', companyId })} />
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
      <CreateModal
        isOpen={step?.at === 'deal'}
        onClose={close}
        onSave={async data => {
          const { deal, companyPatch } = splitDealFormSource(data);
          if (companyPatch) {
            const { id, ...patch } = companyPatch;
            await crm.updateCompany(id, patch);
          }
          await createDeal(deal);
        }}
        type="deal"
        companies={companies}
        contacts={contacts}
        initialValues={dealFor}
      />
    </FindContext.Provider>
  );
}

function FindBox({ onClose, go }: { onClose: () => void; go: (step: Step) => void }) {
  const { companies, contacts, deals } = useCrm();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const link = linkInText(query);
  const known = link ? existingAccount(companies, '', link) : null;
  const found: Found[] = known
    ? findAccounts({ query: known.name, companies: [known], contacts, deals })
    : findAccounts({ query, companies, contacts, deals });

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
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-2">
        <ul aria-label={query.trim() ? 'Found' : 'Recent'}>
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
        {!known && canAdd(query, companies) && (
          <button
            type="button"
            onClick={() => go({ at: 'add', name: link ? '' : query.trim(), link })}
            className={clsx('mt-2 flex min-h-14 w-full items-center gap-3 rounded-2xl bg-clay-card px-3 py-2 text-left dark:bg-white/5', focusRing)}
          >
            <Drawing name="visit" className="h-10 w-10" />
            <span className="min-w-0 truncate text-[15px] font-semibold">{link ? 'Add from this link' : `Add ${query.trim()}`}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function AddAccount({ name: startName, link, onClose, onDeal }: {
  name: string;
  link: string | null;
  onClose: () => void;
  onDeal: (companyId: string) => void;
}) {
  const { companies, createCompany, createContact } = useCrm();
  const { addToast } = useToast();
  const [name, setName] = useState(startName);
  const [lead, setLead] = useState<PageLead | null>(null);
  const [saving, setSaving] = useState<'deal' | 'only' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const twin = existingAccount(companies, name, lead?.website ?? '');

  const save = async (then: 'deal' | 'only') => {
    if (saving) return;
    if (!name.trim()) { setError('Type a name first.'); return; }
    setSaving(then);
    setError(null);
    try {
      const created = await createCompany(newAccount(name, lead));
      // An email, phone or LINE read from their page is kept as a way to reach the account.
      const route = lead && leadRoute(lead);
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
        <h2 className="flex items-center gap-2.5 text-lg font-semibold"><Drawing name="visit" className="h-11 w-11" /> New account</h2>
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
