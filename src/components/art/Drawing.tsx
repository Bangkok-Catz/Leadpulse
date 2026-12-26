// ─── LeadPulse's icons ───
// One clean ink line, no colour patches (Pat, 2026-12-26: the hand-drawn set was "too cartoony",
// wants it professional and a little smaller). Most come from Lucide, the set the app's other
// buttons use; butter, the condensed milk tin, goods on a shelf and the three chat apps are drawn
// here to match.
// The line stays the same thickness at every size (.lp-icon in globals.css).
//
// An icon never stands alone: it carries one word beside it, or an aria-label on its button.

import clsx from 'clsx';
import {
  ArrowRight, Bell, CalendarCheck, CalendarOff, CalendarPlus, ChefHat, CirclePause, CircleX, Crown, Ellipsis, Flame, Gift, Hourglass, Landmark,
  Mail, MessageCircleReply, Package, PackageCheck, PencilLine, Phone, PhoneMissed, ReceiptText, Send, SquareKanban, Star, Store, TrendingUp, Trophy,
  UserRound, createLucideIcon, type LucideIcon,
} from 'lucide-react';
import type { DealWorkflowAction, MeetingType } from '@/types/crm';
import type { ChannelKey } from '@/utils/contact-channels';

/** A butter block with one slice cut. */
const Butter = createLucideIcon('butter', [
  ['path', { d: 'M2 10.5 7.5 5.5H22l-5.5 5z', key: 'top' }],
  ['path', { d: 'M2 10.5v8h14.5v-8', key: 'front' }],
  ['path', { d: 'm16.5 18.5 5.5-5v-8', key: 'side' }],
  ['path', { d: 'M7 18.5v-8l5.5-5', key: 'slice' }],
]);

/** A tin with a drop on its label: condensed milk. */
const Tin = createLucideIcon('tin', [
  ['ellipse', { cx: '12', cy: '5', rx: '7.5', ry: '2.5', key: 'lid' }],
  ['path', { d: 'M4.5 5v14c0 1.38 3.36 2.5 7.5 2.5s7.5-1.12 7.5-2.5V5', key: 'body' }],
  ['path', { d: 'M12 10.75c1.4 1.6 2.25 2.8 2.25 3.9a2.25 2.25 0 0 1-4.5 0c0-1.1.85-2.3 2.25-3.9z', key: 'drop' }],
]);

/** The butter block and the tin side by side. */
const Both = createLucideIcon('butter-and-tin', [
  ['ellipse', { cx: '17.5', cy: '5', rx: '4.5', ry: '1.75', key: 'lid' }],
  ['path', { d: 'M13 5v13.75c0 .97 2.01 1.75 4.5 1.75s4.5-.78 4.5-1.75V5', key: 'body' }],
  ['path', { d: 'M10 10.5H5.5l-3.5 3v7h8', key: 'block' }],
  ['path', { d: 'M2 13.5h8', key: 'edge' }],
]);

/** Boxes standing on a shop's shelf. */
const Shelf = createLucideIcon('shelf', [
  ['path', { d: 'M2 17.5h20', key: 'board' }],
  ['path', { d: 'M5 17.5v4M19 17.5v4', key: 'legs' }],
  ['rect', { x: '4', y: '9.5', width: '7', height: '8', rx: '1', key: 'small' }],
  ['rect', { x: '13', y: '3.5', width: '7', height: '14', rx: '1', key: 'tall' }],
  ['path', { d: 'M7.5 9.5v3M16.5 3.5v3.5', key: 'tape' }],
]);

/** LINE: a wide speech bubble with an L. */
const Line = createLucideIcon('line-app', [
  ['path', { d: 'M12 3c5.25 0 9.5 3.35 9.5 7.5 0 1.75-.75 3.3-2 4.7-1.95 2.2-5.4 4.5-7 5.3-.6.3-.8.05-.7-.5l.25-1.35c.05-.4-.1-.65-.55-.7C6.2 17.4 2.5 14.3 2.5 10.5 2.5 6.35 6.75 3 12 3z', key: 'bubble' }],
  ['path', { d: 'M10.25 7.75v5.5h3.75', key: 'l' }],
]);

/** Instagram: its camera. */
const Instagram = createLucideIcon('instagram-app', [
  ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '5', key: 'body' }],
  ['circle', { cx: '12', cy: '12', r: '4', key: 'lens' }],
  ['path', { d: 'M17 7h.01', key: 'flash' }],
]);

/** WhatsApp: a round speech bubble with a handset. */
const WhatsApp = createLucideIcon('whatsapp-app', [
  ['path', { d: 'M3 21l1.3-4.3A9 9 0 1 1 7.6 19.8z', key: 'bubble' }],
  ['path', { d: 'M9.4 8h1l.9 2.1-1 1.1a5.6 5.6 0 0 0 2.5 2.5l1.1-1 2.1.9v1c0 .6-.5 1.1-1.1 1.1A6.6 6.6 0 0 1 8.3 9.1c0-.6.5-1.1 1.1-1.1z', key: 'handset' }],
]);

const ART = {
  person: UserRound, dm: Send, call: Phone, visit: Store, email: Mail, sample: Package, arrived: PackageCheck, reply: MessageCircleReply,
  line: Line, instagram: Instagram, whatsapp: WhatsApp,
  butter: Butter, milk: Tin, both: Both, shelf: Shelf, sales: ReceiptText,
  none: CalendarOff, pick: CalendarPlus, note: PencilLine, more: Ellipsis, move: ArrowRight,
  missed: PhoneMissed, bell: Bell, gift: Gift, wait: Hourglass, test: ChefHat,
  won: Trophy, lost: CircleX, park: CirclePause,
  week: CalendarCheck, board: SquareKanban, grow: TrendingUp, bank: Landmark,
  flame: Flame, star: Star, crown: Crown,
} satisfies Record<string, LucideIcon>;

export type DrawingName = keyof typeof ART;

/** The icon for each kind of logged touch, wherever a touch is listed. */
export const TOUCH_ART: Record<MeetingType, DrawingName> = {
  dm: 'dm', call: 'call', email: 'email', meeting: 'visit', sample_sent: 'sample', note: 'note', nudge: 'bell', reward: 'gift',
};

/** The icon for each way to reach someone. */
export const APP_ART: Record<ChannelKey, DrawingName> = {
  line: 'line', instagram: 'instagram', whatsapp: 'whatsapp', phone: 'call', email: 'email',
};

/** The icon for each place a deal can be. */
export const LANE_ART: Record<DealWorkflowAction, DrawingName> = {
  outreach: 'dm', reply: 'wait', sample: 'sample', testing: 'test', reschedule: 'bell', parked: 'park', success: 'won',
};

export default function Drawing({ name, className = 'h-6 w-6' }: { name: DrawingName; className?: string }) {
  const Icon = ART[name];
  return <Icon aria-hidden="true" className={clsx('lp-icon shrink-0', className)} />;
}
