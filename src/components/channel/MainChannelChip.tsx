'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { ChevronDown, ExternalLink } from 'lucide-react';
import type { Company } from '@/types/crm';
import { useCrm } from '@/components/CrmProvider';
import { useToast } from '@/components/ToastProvider';
import { ChannelMark, cover, face, ring } from '@/components/channel/MainChannel';
import * as crm from '@/lib/crm';
import { CHANNEL_ORDER, type ChannelKey } from '@/utils/contact-channels';
import { CHANNEL_WORD, isChannel, mainChannel, savedOn } from '@/utils/main-channel';

/** The main channel on an account, a deal or a lead: one tap changes it, with Undo. With a handle
 *  or number saved for it, the arrow beside it opens the chat. */
export default function MainChannelChip({ company }: { company: Company }) {
  const { contacts, refresh, logActivity, undoActivity } = useCrm();
  const { addToast } = useToast();
  const [saving, setSaving] = useState(false);
  const channel = mainChannel(company);
  const saved = channel ? savedOn(channel, contacts.filter(contact => contact.company_id === company.id)) : null;

  const choose = async (next: ChannelKey | null) => {
    if (next === channel) return;
    setSaving(true);
    try {
      await crm.updateCompany(company.id, { main_channel: next });
      const word = next ? CHANNEL_WORD[next] : 'Channel not set';
      const id = logActivity({
        type: 'edit', entity: 'company', entityId: company.id,
        label: `${company.name} · ${word}`, undoPayload: { main_channel: channel },
      });
      await refresh();
      addToast(`${company.name}: ${word}`, 'success', { label: 'Undo', onClick: () => { void undoActivity(id); } });
    } catch (err) {
      addToast('Could not save: ' + (err instanceof Error ? err.message : 'error'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <span className="pointer-events-auto inline-flex items-center gap-1" onClick={event => event.stopPropagation()}>
      <span className="relative inline-flex max-md:min-h-11 max-md:items-center">
        <select
          aria-label={`Main channel for ${company.name}`}
          value={channel ?? ''}
          disabled={saving}
          onChange={event => { void choose(isChannel(event.target.value) ? event.target.value : null); }}
          className={cover}
        >
          <option value="">Not set</option>
          {CHANNEL_ORDER.map(option => <option key={option} value={option}>{CHANNEL_WORD[option]}</option>)}
        </select>
        <span className={clsx(
          face, ring, 'h-6 px-1.5 text-xs font-medium', saving && 'opacity-50',
          channel ? 'bg-clay-card text-clay-ink dark:bg-white/[0.06]' : 'border border-dashed border-clay-muted/50 text-clay-muted',
        )}>
          {channel ? <ChannelMark channel={channel} /> : 'Channel?'}
          <ChevronDown className="h-3 w-3 text-clay-muted" aria-hidden="true" />
        </span>
      </span>
      {channel && saved?.link && (
        <a
          href={saved.link}
          target={/^https/.test(saved.link) ? '_blank' : undefined}
          rel="noreferrer"
          aria-label={`Open ${CHANNEL_WORD[channel]}: ${saved.value}`}
          title={saved.value}
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-clay-muted hover:text-clay-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-clay-lavender max-md:h-11 max-md:w-9"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      )}
    </span>
  );
}
