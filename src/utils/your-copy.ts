// Pat's own copy of everything in LeadPulse. The database plan makes no backups, so two things do:
//   · the Mac, every Sunday: every table, with the private key (scripts/weekly-backup.ts)
//   · the app, on the spot: every table the app itself can read (components/YourData.tsx)
// Relative `.ts` imports on purpose: the Mac job runs this file directly with Node.

import type { SupabaseClient } from '@supabase/supabase-js';
import { COMPANY_STATUS_LABELS, MEETING_TYPE_LABELS } from '../types/crm.ts';
import { businessDateKey, businessDaysBetween } from './business-time.ts';
import { WORKFLOW_BY_ID } from './deal-workflow.ts';
import type { Sheet } from './spreadsheet.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw database rows, any column
export type Row = Record<string, any>;
export type Tables = Record<string, Row[]>;
export interface TableRef {
  name: string;
  /** the columns that name one row; reading in this order keeps the pages from overlapping */
  key: readonly string[];
}

const table = (name: string, ...key: string[]): TableRef => ({ name, key: key.length ? key : ['id'] });

/** The tables the app can read with its own public key. */
export const APP_TABLES: readonly TableRef[] = [
  table('companies'), table('contacts'), table('deals'), table('meetings'), table('interactions'),
  table('account_events'), table('activity_events'), table('company_aliases'),
  table('company_duplicate_dismissals', 'company_a', 'company_b'),
  table('enrichment_evidence'), table('enrichment_proposals'), table('growth_items'), table('growth_updates'),
  table('laya_judgments'), table('laya_review_decisions'), table('prospect_reviews'),
  table('sales_goals', 'month'), table('seo_snapshots'), table('social_snapshots'),
];

/**
 * The public key gets an empty answer for these, not an error, so a copy made with it would
 * look complete and hold no invoices. Only the Mac job can read them.
 */
export const PRIVATE_TABLES: readonly TableRef[] = [
  table('customers', 'customer_id'), table('customer_link', 'historical_customer_id'),
  table('sales', 'document_no'), table('company_merges'),
];

const SHEET_TABLES = ['companies', 'contacts', 'deals', 'meetings', 'account_events'];
/** What the spreadsheet needs. */
export const SPREADSHEET_TABLES = APP_TABLES.filter(t => SHEET_TABLES.includes(t.name));

/** The database hands out at most this many rows at a time. */
const PAGE = 1000;

/** Every row of one table, or an error: never a part of it. */
export async function readTable(client: SupabaseClient, { name, key }: TableRef): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    let query = client.from(name).select('*', { count: 'exact' });
    for (const column of key) query = query.order(column);
    const { data, error, count } = await query.range(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(`${name}: ${error.message}`);
    rows.push(...(data ?? []));
    if ((data ?? []).length === PAGE) continue;
    if (count !== null && rows.length < count) throw new Error(`${name}: got ${rows.length} of ${count} rows`);
    return rows;
  }
}

export async function readTables(client: SupabaseClient, tables: readonly TableRef[]): Promise<Tables> {
  return Object.fromEntries(await Promise.all(tables.map(async t => [t.name, await readTable(client, t)] as const)));
}

export interface Copy {
  app: 'LeadPulse';
  saved_at: string;
  /** rows per table, to check the copy against */
  rows: Record<string, number>;
  tables: Tables;
}

export function buildCopy(tables: Tables, now = new Date()): Copy {
  return {
    app: 'LeadPulse', saved_at: now.toISOString(),
    rows: Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.length])),
    tables,
  };
}

export const totalRows = (copy: Pick<Copy, 'rows'>) => Object.values(copy.rows).reduce((sum, n) => sum + n, 0);

// ─── The spreadsheet ───

const day = (value: unknown) => (typeof value === 'string' ? value.slice(0, 10) : null);
const DIRECTION: Record<string, string> = { outbound: 'You wrote', inbound: 'They replied', internal: 'Note' };

/** The same data for reading: names instead of ids, archived rows left out. */
export function toSheets(tables: Tables): Sheet[] {
  const live = (name: string) => (tables[name] ?? []).filter(row => !row.deleted_at);
  const accounts = [...live('companies')].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const nameOf = new Map((tables.companies ?? []).map(row => [row.id, row.name as string]));
  const byAccount = (a: Row, b: Row) => (nameOf.get(a.company_id) ?? '').localeCompare(nameOf.get(b.company_id) ?? '');
  const latestFirst = (column: string) => (a: Row, b: Row) => String(b[column] ?? '').localeCompare(String(a[column] ?? ''));

  const sheets: Sheet[] = [
    {
      name: 'Accounts',
      columns: [['Account', 32], ['Status', 16], ['Type', 28], ['Main channel', 14], ['What they make', 32], ['Address', 40], ['Website', 30], ['Tags', 24], ['Added', 12], ['Notes', 60]],
      rows: accounts.map(c => [
        c.name, COMPANY_STATUS_LABELS[c.status as keyof typeof COMPANY_STATUS_LABELS] ?? c.status, c.industry, c.main_channel,
        c.what_they_make, c.address, c.website, (c.tags ?? []).join(', '), day(c.created_at), c.notes,
      ]),
    },
    {
      name: 'People',
      columns: [['Name', 28], ['Account', 32], ['Role', 24], ['Phone', 18], ['Second phone', 18], ['Email', 30], ['LINE', 20], ['Instagram', 20], ['WhatsApp', 18], ['Notes', 60]],
      rows: live('contacts').sort(byAccount).map(p => [
        p.name, nameOf.get(p.company_id), p.job_title, p.phone, p.phone_second, p.email, p.line, p.instagram, p.whatsapp, p.notes,
      ]),
    },
    {
      name: 'Deals',
      columns: [['Account', 32], ['Deal', 32], ['Step', 18], ['Product', 20], ['Value (baht)', 14], ['Next step', 44], ['Follow up', 12], ['Last news', 44], ['Closed', 12], ['Added', 12]],
      rows: live('deals').sort(byAccount).map(d => [
        nameOf.get(d.company_id) ?? d.client, d.title,
        d.stage === 'closed_lost' ? 'Lost' : WORKFLOW_BY_ID[d.workflow_action as keyof typeof WORKFLOW_BY_ID]?.shortLabel ?? d.stage,
        d.product, d.value, d.next_action, day(d.followup_date), d.last_outcome, day(d.close_date), day(d.created_at),
      ]),
    },
    {
      name: 'Touches',
      columns: [['Date', 12], ['Account', 32], ['How', 14], ['Who wrote', 14], ['What was said', 70], ['Summary', 50], ['Product', 18]],
      rows: live('meetings').sort(latestFirst('date')).map(m => [
        day(m.date), nameOf.get(m.company_id), MEETING_TYPE_LABELS[m.type as keyof typeof MEETING_TYPE_LABELS] ?? m.type,
        DIRECTION[m.direction], m.description, m.summary, m.product,
      ]),
    },
    {
      name: 'Orders',
      columns: [['Date', 12], ['Account', 32], ['Amount (baht)', 14], ['Product', 20], ['Order or invoice', 22]],
      rows: [...(tables.account_events ?? [])].sort(latestFirst('event_date')).map(e => [
        day(e.event_date), nameOf.get(e.company_id), e.amount, e.product_line, e.order_id,
      ]),
    },
  ];
  if (tables.sales?.length) {
    const customer = new Map((tables.customers ?? []).map(c => [c.customer_id, (c.name_en || c.name_th) as string]));
    sheets.push({
      name: 'Invoices',
      columns: [['Date', 12], ['Number', 20], ['Kind', 18], ['Customer', 36], ['Amount (baht)', 14]],
      rows: [...tables.sales].sort(latestFirst('date')).map(s => [day(s.date), s.document_no, s.document_type, customer.get(s.customer_id), s.signed_amount]),
    });
  }
  return sheets;
}

// ─── The Sunday copies on the Mac ───

/** What the Mac job writes in the activity list, and the app reads back. */
export const BACKUP_TYPE = 'backup';
export const BACKUP_DONE = 'Backup saved';
export const BACKUP_SMALL = 'Much smaller than the last one';
export const COPIES_KEPT = 8;

const COPY_FILE = /^leadpulse-(\d{4}-\d{2}-\d{2})\.(json|xlsx)$/;
export const copyFile = (date: string, kind: 'json' | 'xlsx') => `leadpulse-${date}.${kind}`;

/** The dates of the copies in a folder, newest first. Anything else in the folder is ignored. */
export function copyDates(files: readonly string[]): string[] {
  return [...new Set(files.flatMap(f => { const m = COPY_FILE.exec(f); return m && m[2] === 'json' ? [m[1]] : []; }))].sort().reverse();
}

/** The files to remove once a new copy is safe: ours only, older than the newest eight. */
export function outdatedCopies(files: readonly string[]): string[] {
  const keep = copyDates(files).slice(0, COPIES_KEPT);
  if (keep.length < COPIES_KEPT) return [];
  return files.filter(f => { const m = COPY_FILE.exec(f); return m !== null && m[1] < keep[keep.length - 1]; });
}

/** Due from Sunday on, until a copy is made: a Mac that was off or offline catches up the next day. */
export function backupDue(lastCopy: string | undefined, today: string): boolean {
  const sunday = new Date(`${today}T00:00:00Z`);
  sunday.setUTCDate(sunday.getUTCDate() - sunday.getUTCDay());
  return !lastCopy || lastCopy < sunday.toISOString().slice(0, 10);
}

/** Someone may have emptied a table: say so, and keep every older copy. */
export const muchSmaller = (rows: number, before: number) => rows < before * 0.8;

export interface LastBackup { date: string; late: boolean; small: boolean }

/** The last Sunday copy, for the app. Late once a Sunday has passed and two days more. */
export function lastBackup(activities: readonly { type: string; label: string; timestamp: number }[], today: string): LastBackup | null {
  const latest = activities.filter(a => a.type === BACKUP_TYPE).reduce<{ label: string; timestamp: number } | null>((best, a) => (!best || a.timestamp > best.timestamp ? a : best), null);
  if (!latest) return null;
  const date = businessDateKey(new Date(latest.timestamp));
  return { date, late: businessDaysBetween(date, today) > 9, small: latest.label === BACKUP_SMALL };
}
