import Drawing, { LANE_ART } from '@/components/art/Drawing';
import type { DealWorkflowAction } from '@/types/crm';

/** The drawing for a journey lane. The emoji on each lane (deal-workflow.ts) stay for the
 *  journal and activity log, which are stored text; anything drawn on screen uses this. */
export default function LaneIcon({ lane, className = 'h-6 w-6' }: { lane: DealWorkflowAction; className?: string }) {
  return <Drawing name={LANE_ART[lane]} bold className={className} />;
}
