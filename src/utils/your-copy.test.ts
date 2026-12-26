import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { toXlsx } from './spreadsheet';
import {
  APP_TABLES, BACKUP_DONE, BACKUP_SMALL, backupDue, buildCopy, copyDates, lastBackup, muchSmaller, outdatedCopies, PRIVATE_TABLES,
  readTable, readTables, SPREADSHEET_TABLES, toSheets, totalRows, type Row,
} from './your-copy';

/** A database that hands out at most 1,000 rows at a time, like the real one. */
function client(tables: Record<string, Row[]>, { count, fail }: { count?: number; fail?: string } = {}) {
  const orders: string[] = [];
  const from = (name: string) => {
    const query = {
      select: () => query,
      order: (column: string) => { orders.push(column); return query; },
      range: async (a: number, b: number) => (name === fail
        ? { data: null, error: { message: 'down' }, count: null }
        : { data: tables[name].slice(a, Math.min(b + 1, a + 1000)), error: null, count: count ?? tables[name].length }),
    };
    return query;
  };
  return { orders, db: { from } as unknown as SupabaseClient };
}

describe('reading a table', () => {
  const rows = Array.from({ length: 2300 }, (_, i) => ({ id: i }));

  it('reads past the first thousand rows, in a fixed order', async () => {
    const { db, orders } = client({ deals: rows });
    expect(await readTable(db, { name: 'deals', key: ['id'] })).toEqual(rows);
    expect(orders).toEqual(['id', 'id', 'id']);
    expect(await readTable(client({ deals: rows.slice(0, 1000) }).db, { name: 'deals', key: ['id'] })).toHaveLength(1000);
  });

  it('gives an error, never a part', async () => {
    await expect(readTable(client({ deals: rows.slice(0, 40) }, { count: 41 }).db, { name: 'deals', key: ['id'] })).rejects.toThrow('deals: got 40 of 41 rows');
    await expect(readTables(client({ deals: rows, companies: [] }, { fail: 'companies' }).db, [{ name: 'deals', key: ['id'] }, { name: 'companies', key: ['id'] }])).rejects.toThrow('companies: down');
  });

  it('never asks for the invoice tables with the public key', () => {
    const app = APP_TABLES.map(t => t.name);
    expect(PRIVATE_TABLES.filter(t => app.includes(t.name))).toEqual([]);
    expect(SPREADSHEET_TABLES.map(t => t.name)).toEqual(['companies', 'contacts', 'deals', 'meetings', 'account_events']);
  });
});

it('counts its own rows, so a copy can be checked', () => {
  const copy = buildCopy({ companies: [{ id: 1 }, { id: 2 }], sales_goals: [] }, new Date('2026-12-27T02:00:00Z'));
  expect([copy.saved_at, copy.rows, totalRows(copy)]).toEqual(['2026-12-27T02:00:00.000Z', { companies: 2, sales_goals: 0 }, 2]);
});

describe('the spreadsheet', () => {
  const tables = {
    companies: [
      { id: 'b', name: 'Rice & Rye', status: 'active_customer', industry: 'Restaurant', tags: ['vegan', 'cafe'], created_at: '2026-08-01T03:00:00Z' },
      { id: 'a', name: 'Little Oven', status: 'prospect', tags: null, notes: '=1+1', created_at: '2026-09-01T03:00:00Z' },
      { id: 'x', name: 'Old Test', status: 'prospect', deleted_at: '2026-10-01', created_at: '2026-09-01' },
    ],
    contacts: [{ id: 'p', name: 'สมชาย', company_id: 'b', phone: '0800000000' }],
    deals: [
      { id: 'd', company_id: 'b', title: 'Butter', stage: 'closed_lost', workflow_action: 'parked', value: 1200, created_at: '2026-09-02' },
      { id: 'e', company_id: 'a', title: 'Milk', stage: 'contacted', workflow_action: 'reply', value: null, created_at: '2026-09-02' },
    ],
    meetings: [
      { id: 'm', company_id: 'a', date: '2026-09-03', type: 'dm', direction: 'outbound', description: 'Hello' },
      { id: 'n', company_id: 'a', date: '2026-09-05', type: 'call', direction: 'inbound', description: 'Yes' },
    ],
    account_events: [{ id: 'o', company_id: 'b', event_date: '2026-09-10', amount: 950, order_id: 'IV-1' }],
  };
  const sheet = (name: string, from = tables as Record<string, Row[]>) => toSheets(from).find(s => s.name === name);

  it('shows names instead of ids and leaves archived accounts out', () => {
    expect(sheet('Accounts')?.rows.map(r => r.slice(0, 2))).toEqual([['Little Oven', 'Prospect'], ['Rice & Rye', 'Active Customer']]);
    expect(sheet('People')?.rows[0].slice(0, 2)).toEqual(['สมชาย', 'Rice & Rye']);
    expect(sheet('Deals')?.rows.map(r => [r[0], r[2], r[4]])).toEqual([['Little Oven', 'Waiting on reply', null], ['Rice & Rye', 'Lost', 1200]]);
    expect(sheet('Touches')?.rows.map(r => r.slice(0, 5))).toEqual([['2026-09-05', 'Little Oven', 'Call', 'They replied', 'Yes'], ['2026-09-03', 'Little Oven', 'DM', 'You wrote', 'Hello']]);
    for (const s of toSheets(tables)) for (const row of s.rows) expect(row).toHaveLength(s.columns.length);
  });

  it('has invoices only when it was given them', () => {
    expect(sheet('Invoices')).toBeUndefined();
    const full = { ...tables, customers: [{ customer_id: 7, name_en: null, name_th: 'ร้าน' }], sales: [{ document_no: 'IV-1', date: '2026-09-10', document_type: 'invoice', customer_id: 7, signed_amount: 950 }] };
    expect(sheet('Invoices', full)?.rows).toEqual([['2026-09-10', 'IV-1', 'invoice', 'ร้าน', 950]]);
  });

  it('writes a zip with text kept as text', () => {
    const bytes = toXlsx(toSheets(tables));
    const text = new TextDecoder().decode(bytes);
    expect(text.slice(0, 2)).toBe('PK');
    expect(text).toContain('<sheet name="Touches" sheetId="4"');
    expect(text).toContain('<t xml:space="preserve">=1+1</t>');
    expect(text).toContain('Rice &amp; Rye');
    expect(text).toContain('สมชาย');
    expect(text).toContain('<v>1200</v>');
    expect(new TextDecoder().decode(toXlsx([{ name: 'A', columns: [['H', 9]], rows: [['a\u0000b\u000bc \n\n d', Number.NaN]] }]))).toContain('>abc · d</t></is></c><c/>');
    // The end record: number of files, and where the index starts.
    const end = new DataView(bytes.buffer, bytes.length - 22);
    expect([end.getUint32(0, true), end.getUint16(10, true)]).toEqual([0x06054b50, 10]);
    expect(new DataView(bytes.buffer).getUint32(end.getUint32(16, true), true)).toBe(0x02014b50);
  });
});

describe('the Sunday copies', () => {
  const sundays = ['2026-10-25', '2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20'];
  const files = (dates: string[]) => dates.flatMap(d => [`leadpulse-${d}.json`, `leadpulse-${d}.xlsx`]);

  it('is due from Sunday until a copy is made', () => {
    expect(backupDue(undefined, '2026-12-26')).toBe(true);
    expect(backupDue('2026-12-20', '2026-12-26')).toBe(false); // Saturday
    expect(backupDue('2026-12-20', '2026-12-27')).toBe(true); // Sunday
    expect(backupDue('2026-12-20', '2026-12-29')).toBe(true); // off on Sunday: Tuesday
    expect(backupDue('2026-12-29', '2027-01-02')).toBe(false);
  });

  it('keeps the newest eight and touches nothing else in the folder', () => {
    expect(outdatedCopies([...files(sundays), 'my notes.txt', 'leadpulse-old.json', '.DS_Store'])).toEqual(files(['2026-10-25']));
    expect(outdatedCopies(files(sundays.slice(1)))).toEqual([]);
    expect(copyDates(['leadpulse-2026-12-20.json.part', 'leadpulse-2026-12-13.xlsx', 'leadpulse-2026-12-06.json'])).toEqual(['2026-12-06']);
  });

  it('notices when much has gone', () => {
    expect([muchSmaller(2949, 2900), muchSmaller(2400, 2900), muchSmaller(300, 2900)]).toEqual([false, false, true]);
  });

  it('tells the app when the last one was made', () => {
    const at = (day: string, label = BACKUP_DONE, type = 'backup') => ({ type, label, timestamp: Date.parse(`${day}T02:00:00Z`) });
    expect(lastBackup([at('2026-12-26', 'x', 'edit')], '2026-12-26')).toBeNull();
    expect(lastBackup([at('2026-12-13'), at('2026-12-20')], '2026-12-29')).toEqual({ date: '2026-12-20', late: false, small: false });
    expect(lastBackup([at('2026-12-20')], '2026-12-30')).toEqual({ date: '2026-12-20', late: true, small: false });
    expect(lastBackup([at('2026-12-20', BACKUP_SMALL)], '2026-12-21')?.small).toBe(true);
  });
});
