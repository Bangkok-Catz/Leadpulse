'use client';

// ─── Consignment on a won deal ───
// How much is still at the shop, with Sold beside it. A past win that was really consignment
// can be put on it here.

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { Deal } from '@/types/crm';
import * as crm from '@/lib/crm';
import { useCrm } from '@/components/CrmProvider';
import { useToast } from '@/components/ToastProvider';
import ConsignmentSold from '@/components/ConsignmentSold';
import Drawing from '@/components/art/Drawing';
import { focusRing } from '@/components/log/WhoView';
import { PUT_ON_CONSIGNMENT_LABEL, isConsignment, soldSoFar, stillOut } from '@/utils/consignment';
import { formatBaht } from '@/utils/format';
import clsx from 'clsx';

export default function ConsignmentRow({ deal, name, onSaved }: { deal: Deal; name: string; onSaved: () => void }) {
  const { logActivity, undoActivity, refresh } = useCrm();
  const { addToast } = useToast();
  const [reporting, setReporting] = useState(false);
  const [saving, setSaving] = useState(false);
  if (deal.stage !== 'closed_won') return null;
  const out = stillOut(deal);
  const sold = soldSoFar(deal);

  const putOut = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const undo = await crm.putOnConsignment(deal);
      const activityId = logActivity({
        type: 'edit', entity: 'deal', entityId: deal.id,
        label: PUT_ON_CONSIGNMENT_LABEL,
        description: `${name}: ${formatBaht(undo.out)} out on consignment`,
        undoPayload: undo,
      });
      addToast(`${name}: ${formatBaht(undo.out)} out on consignment`, 'success', {
        label: 'Undo',
        onClick: () => {
          void undoActivity(activityId).then(done => { addToast(done ? 'Undone' : 'Could not undo it.', done ? 'success' : 'error'); if (done) onSaved(); });
        },
      });
      await refresh();
      onSaved();
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Could not save.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!isConsignment(deal)) {
    return (
      <button
        type="button"
        onClick={() => void putOut()}
        disabled={saving}
        className={clsx('flex min-h-12 w-full items-center gap-2.5 rounded-xl bg-clay-card px-3 text-left text-sm font-semibold text-clay-ink disabled:opacity-60 dark:bg-white/5', focusRing)}
      >
        {saving ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Drawing name="shelf" className="h-9 w-9" />}
        Put on consignment
      </button>
    );
  }

  return (
    <section aria-label="Consignment" className="flex min-h-14 items-center gap-2.5 rounded-xl bg-clay-card px-3 py-2 dark:bg-white/5">
      <Drawing name="shelf" className="h-10 w-10" />
      <p className="min-w-0 flex-1 text-sm">
        <span className="block text-[15px] font-semibold text-clay-ink">{out > 0 ? `${formatBaht(out)} out` : 'All reported'}</span>
        {sold > 0 && <span className="block text-clay-muted">{formatBaht(sold)} sold</span>}
      </p>
      {out > 0 && (
        <button type="button" onClick={() => setReporting(true)} className={clsx('min-h-11 shrink-0 rounded-xl bg-clay-ink px-4 text-sm font-semibold text-clay-canvas hover:opacity-90', focusRing)}>
          Sold
        </button>
      )}
      {reporting && <ConsignmentSold deal={deal} name={name} onClose={() => setReporting(false)} onSaved={onSaved} />}
    </section>
  );
}
