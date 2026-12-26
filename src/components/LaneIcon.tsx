import Drawing, { LANE_ART } from '@/components/art/Drawing';
import type { DealWorkflowAction } from '@/types/crm';

/** The icon for a journey lane. The emoji on each lane (deal-workflow.ts) stay for the
 *  journal and activity log, which are stored text; anything on screen uses this. */
export default function LaneIcon({ lane, className = 'h-5 w-5' }: { lane: DealWorkflowAction; className?: string }) {
  return <Drawing name={LANE_ART[lane]} className={className} />;
}
