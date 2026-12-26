'use client';

import type { ReactNode } from 'react';
import type { Found } from '@/utils/find-account';
import { WORKFLOW_BY_ID, getWorkflowAction } from '@/utils/deal-workflow';
import CompanyLogo from '@/components/CompanyLogo';
import { ChannelMark } from '@/components/channel/MainChannel';
import EntityAvatar from '@/components/EntityAvatar';
import { mainChannel } from '@/utils/main-channel';

export const foundKey = (row: Found) => row.company?.id ?? row.person?.id ?? '';
export const foundName = (row: Found) => row.company?.name ?? row.person?.name ?? '';

/** One account in a search: its logo, its name, where you talk, and who or where it stands. */
export default function FindRow({ row, onPick, label, children }: {
  row: Found;
  onPick: () => void;
  /** what tapping the name does, for screen readers */
  label: string;
  children?: ReactNode;
}) {
  const sub = [
    row.company ? row.person?.name : 'No account',
    row.deal ? WORKFLOW_BY_ID[getWorkflowAction(row.deal)].shortLabel : null,
  ].filter(Boolean).join(' · ');
  const channel = mainChannel(row.company);
  return (
    <li className="flex items-center gap-2 border-t border-clay-hairline first:border-0">
      <button type="button" onClick={onPick} aria-label={label} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg py-2 text-left">
        {row.company
          ? <CompanyLogo src={row.company.logo_url} name={row.company.name} id={row.company.id} size={34} />
          : <EntityAvatar kind="person" name={foundName(row)} id={foundKey(row)} size={34} interactive={false} />}
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold text-clay-ink">{foundName(row)}</span>
          {(channel || sub) && (
            <span className="flex min-w-0 items-center gap-2 text-[13px] text-clay-muted">
              {channel && <ChannelMark channel={channel} />}
              {sub && <span className="truncate">{sub}</span>}
            </span>
          )}
        </span>
      </button>
      {children}
    </li>
  );
}
