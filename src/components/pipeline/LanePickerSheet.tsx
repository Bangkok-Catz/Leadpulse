'use client';

import { X } from 'lucide-react';
import Drawing from '@/components/art/Drawing';
import { Tile } from '@/components/art/Tile';
import LaneIcon from '@/components/LaneIcon';
import type { Deal, DealWorkflowAction } from '@/types/crm';
import { WORKFLOW_LANES } from '@/utils/deal-workflow';
import { LANE_CRITERIA } from './board-view';

const tile = 'content-start gap-1 px-1.5 py-3 text-center';

/* ─── Mobile lane picker: tap Move, choose the lane, then the gate opens ─── */
export default function LanePickerSheet({
  deal, currentLane, onPick, onExit, onClose,
}: {
  deal: Deal;
  currentLane: DealWorkflowAction;
  onPick: (target: DealWorkflowAction) => void;
  onExit: (kind: 'won' | 'lost' | 'park') => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[65] md:hidden flex items-end">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white dark:bg-clay-card w-full rounded-t-2xl animate-slide-up max-h-[80vh] overflow-y-auto">
        <div className="sticky top-0 bg-white dark:bg-clay-card border-b border-clay-hairline px-5 py-4 z-10 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-clay-muted">Move to</p>
            <h2 className="truncate text-base font-semibold text-clay-ink">{deal.client}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 text-clay-muted active:bg-clay-surface rounded-lg shrink-0">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2 p-4">
          {WORKFLOW_LANES.map(lane => (
            <Tile key={lane.id} on={currentLane === lane.id} onClick={() => onPick(lane.id)} className={tile}>
              <LaneIcon lane={lane.id} className="h-11 w-11 text-clay-ink" />
              {lane.shortLabel}
              {currentLane !== lane.id && LANE_CRITERIA[lane.id] && <span className="text-[11px] leading-tight text-clay-muted">{LANE_CRITERIA[lane.id]}</span>}
            </Tile>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2 border-t border-clay-hairline p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {([
            ['won', 'Won', 'won'],
            ['lost', 'Lost', 'none'],
            ['park', 'Park', 'park'],
          ] as const).map(([kind, label, art]) => (
            <Tile key={kind} onClick={() => onExit(kind)} className={tile}>
              <Drawing name={art} bold className="h-11 w-11 text-clay-ink" />
              {label}
            </Tile>
          ))}
        </div>
      </div>
    </div>
  );
}
