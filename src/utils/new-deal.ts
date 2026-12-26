// ─── The new deal form's rules ───
// Pure. Three choices: who, which product, what happens next. Everything else has a default
// and waits behind More: the stage it starts at, the value, the priority and the draft's question.

import type { Company, Deal, DealWorkflowAction, SampleStatus } from '@/types/crm';
import { readBaht } from './baht';
import { deriveDealIdentity } from './dealLabel';
import { stageFromWorkflow } from './deal-workflow';
import { lanePrefill } from './lane-playbook';
import { CHANNEL_WORD, mainChannel } from './main-channel';

export type NewDeal = Omit<Deal, 'id' | 'created_at' | 'updated_at'>;
export type ProductPick = 'Butter' | 'Condensed Milk' | 'Both' | 'other';

/** The next step a new deal starts with, until Pat types one. */
export function firstStep(lane: DealWorkflowAction, company: Pick<Company, 'last_contact_date' | 'main_channel'> | undefined): string {
  if (lane !== 'outreach') return lanePrefill({ followup_date: null }, lane, '2000-01-01').nextAction ?? '';
  const met = Boolean(company?.last_contact_date);
  const channel = mainChannel(company);
  if (channel === 'phone') return 'Call them';
  if (channel === 'email') return met ? 'Send an email' : 'Send the first email';
  return `${met ? 'Send a message' : 'Send the first message'}${channel ? ` on ${CHANNEL_WORD[channel]}` : ''}`;
}

/** The date it starts with: today for a first message, the lane's own default further along. */
export function firstDate(lane: DealWorkflowAction, today: string): string {
  return lane === 'outreach' ? today : lanePrefill({ followup_date: null }, lane, today).followupDate ?? today;
}

/** Testing and Follow-up are entered with a date, so it cannot be left out. */
export const needsDate = (lane: DealWorkflowAction) => lane === 'testing' || lane === 'reschedule';

export function buildNewDeal(input: {
  companyId: string | null;
  companyName: string;
  contactIds: string[];
  contactName: string;
  product: ProductPick;
  /** what Pat typed for Other */
  otherProduct: string;
  nextStep: string;
  date: string | null;
  lane: DealWorkflowAction;
  sampleStatus: SampleStatus | null;
  value: string;
  priority: Deal['priority'];
  ask: string;
}): NewDeal {
  const { lane } = input;
  if (!input.companyId && input.contactIds.length === 0) throw new Error('Pick who it is with.');
  const value = readBaht(input.value);
  if (!value.ok) throw new Error(value.error);
  if (lane === 'sample' && !input.sampleStatus) throw new Error('Was the sample sent, or received?');
  if (needsDate(lane) && !input.date) throw new Error('Pick a date for the next step.');
  const product = input.product === 'other' ? input.otherProduct.trim() || 'Custom' : input.product;
  return {
    ...deriveDealIdentity(product, input.companyName, input.contactName),
    product,
    company_id: input.companyId,
    contact_ids: input.contactIds,
    stage: stageFromWorkflow(lane),
    workflow_action: lane,
    sample_status: lane === 'sample' ? input.sampleStatus : null,
    nudge_stage: null,
    value: value.value || null,
    priority: input.priority,
    next_action: input.nextStep.trim() || null,
    draft_primary_ask: input.ask.trim() || null,
    followup_date: input.date,
  } as NewDeal;
}
