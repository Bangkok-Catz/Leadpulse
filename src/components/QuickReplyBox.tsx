'use client';

// ─── Deal panel: paste the buyer's reply, one step ───
// One line until it is tapped, then paste, save. Records an inbound interaction and the deal's verbatim reply (the only
// text Laya judges) without opening the log form. Lane, schedule and next action stay.

import { useState } from 'react';
import type { Deal } from '@/types/crm';
import * as crm from '@/lib/crm';
import { contactDatesBefore } from '@/lib/undo-touch';
import { useCrm } from '@/components/CrmProvider';
import { useLoggedNote } from '@/components/LoggedNote';
import Drawing from '@/components/art/Drawing';
import ActionButton from '@/components/ActionButton';
import { localDateKey } from '@/utils/deal-board';
import { QUICK } from '@/utils/quick-log';
import { REPLY_CHANNELS, buildQuickReply, type ReplyChannel } from '@/utils/quick-reply';

export default function QuickReplyBox({ deal }: { deal: Deal }) {
  const { addMeeting, logActivity, refresh, companies } = useCrm();
  const { showLogged } = useLoggedNote();
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState('');
  const [channel, setChannel] = useState<ReplyChannel>('dm');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** shows the drawn tick until the next keystroke */
  const [saved, setSaved] = useState(false);

  const save = async () => {
    const reply = buildQuickReply(deal, words, channel, localDateKey());
    if (!reply || saving) return;
    setSaving(true);
    setError(null);
    try {
      const company = companies.find(c => c.id === deal.company_id);
      const touch = await addMeeting(reply.meeting);
      const changes = Object.keys(reply.dealPatch).length > 0;
      let activityId: string | null = null;
      if (changes) {
        // The words are the point: if this write fails, say so rather than look saved.
        await crm.updateDealIfUnchanged(deal.id, deal.updated_at, reply.dealPatch);
        activityId = logActivity({ type: 'edit', entity: 'deal', entityId: deal.id, label: '💬 Reply pasted', description: `${deal.client} reply saved`, undoPayload: reply.before });
      }
      await refresh();
      setWords('');
      setSaved(true);
      setOpen(false);
      showLogged({
        art: 'reply', name: company?.name ?? deal.client, what: `${QUICK.reply.label} · Your move`,
        meetingId: touch && 'id' in touch ? touch.id : null, rewardMeetingId: null, dealId: deal.id, activityId,
        before: changes ? reply.before : {}, ...contactDatesBefore(company, []),
      });
    } catch {
      setError('Could not save the reply. Check the deal and try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => { setOpen(true); setSaved(false); }}
        data-testid="quick-reply-box"
        className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-clay-hairline px-3 text-left text-sm text-clay-ink hover:border-clay-ink/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clay-lavender"
      >
        <Drawing name="reply" className="h-5 w-5" />
        They replied
        {saved && <span role="status" className="lp-rise ml-auto text-xs text-clay-success">Saved</span>}
      </button>
    );
  }

  return (
    <section aria-label="Paste the buyer's reply" data-testid="quick-reply-box" className="rounded-xl border border-clay-hairline p-3">
      <textarea
        value={words}
        onChange={event => setWords(event.target.value)}
        rows={3}
        autoFocus
        aria-label="Their exact words"
        placeholder="Paste their reply"
        className="w-full resize-none rounded-lg border border-clay-hairline bg-transparent px-3 py-2 text-base text-clay-ink placeholder:text-clay-muted focus:outline-none focus:ring-2 focus:ring-clay-lavender/40 md:text-sm"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="text-xs text-clay-muted">
          <span className="sr-only">How the reply arrived</span>
          <select value={channel} onChange={event => setChannel(event.target.value as ReplyChannel)}
            className="h-8 rounded-lg border border-clay-hairline bg-transparent px-2 text-xs text-clay-body">
            {REPLY_CHANNELS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <ActionButton busy={saving} disabled={!words.trim()} onClick={save}>Save reply</ActionButton>
        <button type="button" onClick={() => setOpen(false)} disabled={saving} className="h-8 rounded-lg px-2 text-xs text-clay-muted hover:text-clay-ink">Cancel</button>
        {deal.buyer_reply && <span className="text-[11px] text-clay-muted">Replaces the last one.</span>}
      </div>
      {error && <p role="alert" className="mt-1.5 text-xs text-clay-error">{error}</p>}
    </section>
  );
}
