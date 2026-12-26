'use client';

// ─── Who? ───
// The search the log form and the new deal form share, with the small parts they are built
// from: the search box, the close button and the chip.

import { useState } from 'react';
import type { ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import clsx from 'clsx';
import type { Company, Contact, Deal } from '@/types/crm';
import CompanyLogo from '@/components/CompanyLogo';
import EntityAvatar from '@/components/EntityAvatar';
import Drawing from '@/components/art/Drawing';
import FindRow, { foundKey, foundName } from '@/components/log/FindRow';
import { canAdd, findAccounts, type Found } from '@/utils/find-account';
import { linkInText } from '@/utils/lead-apply';
import { peopleAt } from '@/utils/touch-form';

export const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-lavender';
export const field = 'w-full rounded-xl border border-clay-hairline bg-transparent px-3.5 text-base text-clay-ink placeholder:text-clay-muted focus:border-clay-ink/40 focus:outline-none focus:ring-2 focus:ring-clay-lavender/40';

/** Who it is with: the people at this account, or a search for another one. */
export default function WhoView({ companyId, lockAccount = false, companies, contacts, deals, contactIds, title = 'Who?', verb = 'Log for', onPerson, onPick, onAdd, onBack, onClose }: {
  companyId: string | null;
  lockAccount?: boolean;
  companies: Company[];
  contacts: Contact[];
  deals: Deal[];
  contactIds: string[];
  title?: string;
  /** what picking a row does, for screen readers */
  verb?: string;
  onPerson: (id: string | null) => void;
  onPick: (row: Found) => void;
  /** offers a name that is not in LeadPulse yet as a new account */
  onAdd?: (query: string) => void;
  onBack?: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const here = query.trim() ? [] : peopleAt(companyId, contacts);
  const found = lockAccount ? [] : findAccounts({ query, companies, contacts, deals }).filter(row => query.trim() || row.company?.id !== companyId);
  return (
    <div role="group" aria-label={title} className={clsx('flex min-h-0 flex-col text-clay-ink md:h-auto md:flex-1', !lockAccount && 'h-[88dvh]')}>
      <div className="flex items-center justify-between gap-2 px-4 pt-4">
        <h2 className="text-lg font-semibold">{title}</h2>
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
          {found.map(row => <FindRow key={foundKey(row)} row={row} label={`${verb} ${foundName(row)}`} onPick={() => onPick(row)} />)}
        </ul>
        {onAdd && canAdd(query, companies) && <AddRow query={query} onAdd={() => onAdd(query.trim())} />}
        {!onAdd && query.trim() && found.length === 0 && <p className="py-4 text-sm text-clay-muted">No one by that name.</p>}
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

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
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

/** The part of a form that scrolls when it is taller than the screen. The scroller is a box of its
    own: a fieldset that scrolls lets its rows slide under the button below it. */
export function FormBody({ disabled, children }: { disabled: boolean; children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <fieldset disabled={disabled} className="min-w-0 space-y-3.5 px-4 pb-1 pt-3 disabled:opacity-70">{children}</fieldset>
    </div>
  );
}

/** Who the form is about: the account's logo, or the person when there is no account. */
export function WhoAvatar({ company, name }: { company?: Company; name: string }) {
  return company
    ? <CompanyLogo src={company.logo_url} name={company.name} id={company.id} size={38} />
    : <EntityAvatar kind="person" name={name} size={38} interactive={false} />;
}

/** The last row of a search: what was typed is not in LeadPulse, so add it. */
export function AddRow({ query, onAdd }: { query: string; onAdd: () => void }) {
  return (
    <button
      type="button"
      onClick={onAdd}
      className={clsx('mt-2 flex min-h-14 w-full items-center gap-3 rounded-2xl bg-clay-card px-3 py-2 text-left dark:bg-white/5', focusRing)}
    >
      <Drawing name="visit" className="mx-1 h-6 w-6" />
      <span className="min-w-0 truncate text-[15px] font-semibold">{linkInText(query) ? 'Add from this link' : `Add ${query.trim()}`}</span>
    </button>
  );
}
