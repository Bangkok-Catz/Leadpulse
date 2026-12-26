'use client';

// ─── Where you talk ───
// The account's main channel (utils/main-channel.ts), the same way everywhere: a mark that says
// it, five tiles that ask it when an account is added, and filters that find every lead on one
// app. The chip that changes it in one tap is in MainChannelChip.tsx.

import { useState } from 'react';
import clsx from 'clsx';
import { ChevronDown, MessagesSquare } from 'lucide-react';
import Drawing, { APP_ART } from '@/components/art/Drawing';
import { Tile } from '@/components/art/Tile';
import { CHANNEL_ORDER, type ChannelKey } from '@/utils/contact-channels';
import { CHANNEL_ASK, CHANNEL_FILTERS, CHANNEL_WORD, channelProblem, isChannel, type ChannelFilter } from '@/utils/main-channel';

/** "LINE" with its icon. */
export function ChannelMark({ channel, className }: { channel: ChannelKey; className?: string }) {
  return (
    <span className={clsx('inline-flex shrink-0 items-center gap-1 text-clay-ink', className)}>
      <Drawing name={APP_ART[channel]} className="h-4 w-4" />{CHANNEL_WORD[channel]}
    </span>
  );
}

/** The five ways to talk, one tap each. Tapping the picked one again clears it. */
export function ChannelTiles({ value, onPick }: { value: ChannelKey | null; onPick: (channel: ChannelKey | null) => void }) {
  return (
    <div role="group" aria-label="Main channel">
      <p aria-hidden="true" className="mb-1.5 text-sm text-clay-muted">Where do you talk?</p>
      <div className="grid grid-cols-5 gap-1.5">
        {CHANNEL_ORDER.map(channel => (
          <Tile key={channel} on={value === channel} onClick={() => onPick(value === channel ? null : channel)} className="gap-1.5 py-2.5 text-xs! max-[380px]:text-[11px]!">
            <Drawing name={APP_ART[channel]} className="h-5 w-5" />
            {CHANNEL_WORD[channel]}
          </Tile>
        ))}
      </div>
    </div>
  );
}

/** The tiles, then one box for the handle or number once an app is picked. */
export function ChannelEntry({ channel, value, onChannel, onValue, className }: {
  channel: ChannelKey | null;
  value: string;
  onChannel: (channel: ChannelKey | null) => void;
  onValue: (value: string) => void;
  /** the form's own field style */
  className: string;
}) {
  const [left, setLeft] = useState(false);
  const problem = channel && left ? channelProblem(channel, value) : null;
  return (
    <div className="space-y-2">
      <ChannelTiles value={channel} onPick={next => { setLeft(false); onChannel(next); }} />
      {channel && (
        <input
          type={channel === 'email' ? 'email' : channel === 'phone' || channel === 'whatsapp' ? 'tel' : 'text'}
          autoComplete="off"
          autoCapitalize="none"
          aria-label={CHANNEL_ASK[channel]}
          placeholder={CHANNEL_ASK[channel]}
          value={value}
          onChange={event => onValue(event.target.value)}
          onBlur={() => setLeft(true)}
          className={className}
        />
      )}
      {problem && <p role="status" className="text-sm text-clay-muted">{problem}</p>}
    </div>
  );
}

/** A native select, unseen, over the face people see: the phone's own picker, never cut off by a row. */
export const face = 'pointer-events-none inline-flex items-center gap-1 whitespace-nowrap rounded-md';
export const cover = 'peer absolute inset-0 h-full w-full cursor-pointer appearance-none text-base opacity-0 disabled:cursor-default';
export const ring = 'peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-clay-lavender';

/** Finds every lead on one app. On a phone only its icon shows until one is picked. */
export function ChannelSelect({ value, onChange, className = 'h-8', short = false }: {
  value: ChannelFilter;
  onChange: (value: ChannelFilter) => void;
  /** its height, to match the row it stands in */
  className?: string;
  /** on a phone, an icon alone */
  short?: boolean;
}) {
  const on = value !== 'all';
  const word = CHANNEL_FILTERS.find(option => option.value === value)?.label;
  return (
    <span className="relative inline-flex shrink-0">
      <select aria-label="Filter by main channel" value={value} onChange={event => onChange(event.target.value as ChannelFilter)} className={cover}>
        {CHANNEL_FILTERS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <span className={clsx(
        face, ring, className, 'gap-1.5 rounded-lg! border px-2.5 text-xs',
        on ? 'border-clay-lavender/60 bg-clay-lavender/20 text-clay-ink' : 'border-clay-hairline bg-white text-clay-body dark:bg-clay-card',
      )}>
        {isChannel(value) ? <Drawing name={APP_ART[value]} className="h-4 w-4" /> : <MessagesSquare className="lp-icon h-4 w-4" aria-hidden="true" />}
        <span className={clsx(short && 'max-md:hidden')}>{word}</span>
        <ChevronDown className={clsx('h-3 w-3 text-clay-muted', short && 'max-md:hidden')} aria-hidden="true" />
      </span>
    </span>
  );
}

/** The five apps as chips above a search: tap one to see only the accounts on it. */
export function ChannelChips({ value, onChange }: { value: ChannelKey | null; onChange: (value: ChannelKey | null) => void }) {
  return (
    <div role="group" aria-label="Only on" className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 py-0.5">
      {CHANNEL_ORDER.map(channel => (
        <button
          key={channel}
          type="button"
          aria-pressed={value === channel}
          onClick={() => onChange(value === channel ? null : channel)}
          className={clsx(
            'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-lavender',
            value === channel ? 'border-clay-ink bg-clay-lavender/20 font-semibold text-clay-ink' : 'border-clay-hairline text-clay-body hover:border-clay-ink/30 hover:text-clay-ink',
          )}
        >
          <Drawing name={APP_ART[channel]} className="h-4 w-4" />{CHANNEL_WORD[channel]}
        </button>
      ))}
    </div>
  );
}
