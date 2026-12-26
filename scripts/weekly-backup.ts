#!/usr/bin/env node
// The Sunday copy: every LeadPulse table, saved in a folder on this Mac.
//
//   leadpulse-2026-12-27.json   everything, exactly as stored (for putting it back)
//   leadpulse-2026-12-27.xlsx   the same for reading (accounts, people, deals, touches, orders, invoices)
//
// It needs the private key (~/.config/leadpulse/supabase-secret-key, chmod 600): with the app's
// public key the invoice tables come back empty without an error. It only reads those tables;
// the one thing it writes is a line in activity_events, so the app can show "Last backup".
// Prints table names and row counts only, never contents or keys.
//
// The database's own list of tables decides what is copied, so a new table is never forgotten.
//
//   node --no-warnings scripts/weekly-backup.ts                 copy now
//   node --no-warnings scripts/weekly-backup.ts --if-due        only if this week has no copy yet
//   node --no-warnings scripts/weekly-backup.ts --folder DIR    a test copy: not counted as the last backup

import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { businessDateKey } from '../src/utils/business-time.ts';
import { toXlsx } from '../src/utils/spreadsheet.ts';
import {
  APP_TABLES, BACKUP_DONE, BACKUP_SMALL, BACKUP_TYPE, backupDue, buildCopy, copyDates, copyFile, muchSmaller,
  outdatedCopies, PRIVATE_TABLES, readTables, totalRows, toSheets, type Copy, type TableRef,
} from '../src/utils/your-copy.ts';

const SUPABASE_URL = 'https://mkyhikarlxuwvprjabbi.supabase.co';
const KEY_FILE = join(homedir(), '.config/leadpulse/supabase-secret-key');
/** In the home folder, not Documents: macOS keeps background jobs out of Documents. */
const HOME_FOLDER = join(homedir(), 'LeadPulse backups');
/** Worked out by the database from the tables, so there is nothing to keep. */
const VIEWS = new Set(['laya_judgments_latest', 'real_revenue', 'reorder_signals', 'unified_sales']);

const log = (text: string) => console.log(`${new Date().toISOString()} ${text}`);

function secretKey(): string {
  if (!existsSync(KEY_FILE)) throw new Error(`No private key at ${KEY_FILE}.`);
  if (statSync(KEY_FILE).mode & 0o077) throw new Error(`${KEY_FILE} is readable by others; run chmod 600 on it.`);
  const key = readFileSync(KEY_FILE, 'utf8').trim();
  if (!key) throw new Error(`${KEY_FILE} is empty.`);
  return key;
}

/** Every table the database has, with its key columns. */
async function allTables(key: string): Promise<TableRef[]> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/`, { headers: { apikey: key, authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Could not list the tables (${response.status}).`);
  const { definitions } = await response.json() as { definitions?: Record<string, { properties?: Record<string, { description?: string }> }> };
  const known = new Map([...APP_TABLES, ...PRIVATE_TABLES].map(t => [t.name, t]));
  const names = Object.keys(definitions ?? {}).filter(name => !VIEWS.has(name));
  const missing = [...known.keys()].filter(name => !names.includes(name));
  if (missing.length) throw new Error(`The database no longer lists: ${missing.join(', ')}.`);
  return names.map(name => {
    const found = known.get(name);
    if (found) return found;
    const columns = Object.entries(definitions?.[name].properties ?? {});
    const primary = columns.filter(([, column]) => column.description?.includes('<pk/>')).map(([column]) => column);
    log(`new table: ${name}`);
    return { name, key: primary.length ? primary : columns.slice(0, 1).map(([column]) => column) };
  });
}

/** Written beside its final name first, so a copy that stops halfway never looks finished. */
function save(path: string, content: string | Uint8Array) {
  writeFileSync(`${path}.part`, content, { mode: 0o600 });
  renameSync(`${path}.part`, path);
}

const readCopy = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Copy;

async function main() {
  const folderAt = process.argv.indexOf('--folder');
  const testFolder = folderAt === -1 ? null : process.argv[folderAt + 1];
  if (folderAt !== -1 && (!testFolder || testFolder.startsWith('--'))) throw new Error('--folder needs a folder.');
  const folder = testFolder ? resolve(testFolder) : HOME_FOLDER;
  const today = businessDateKey();
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  if (!testFolder) chmodSync(folder, 0o700);

  const before = copyDates(readdirSync(folder)).filter(date => date !== today)[0];
  if (process.argv.includes('--if-due') && !backupDue(copyDates(readdirSync(folder))[0], today)) return;

  const key = secretKey();
  const client = createClient(SUPABASE_URL, key, { auth: { persistSession: false } });
  const copy = buildCopy(await readTables(client, await allTables(key)));

  const file = join(folder, copyFile(today, 'json'));
  save(file, JSON.stringify(copy));
  const saved = readCopy(file);
  for (const [name, rows] of Object.entries(copy.rows)) {
    if (saved.tables[name]?.length !== rows) throw new Error(`The saved file is wrong for ${name}.`);
  }
  save(join(folder, copyFile(today, 'xlsx')), toXlsx(toSheets(copy.tables)));
  log(`saved ${Object.keys(copy.rows).length} tables, ${totalRows(copy)} rows: ${Object.entries(copy.rows).map(([name, rows]) => `${name} ${rows}`).join(', ')}`);

  const small = before !== undefined && muchSmaller(totalRows(copy), totalRows(readCopy(join(folder, copyFile(before, 'json')))));
  if (small) log(`much smaller than the copy of ${before}: no older copy removed`);
  else for (const old of outdatedCopies(readdirSync(folder))) { rmSync(join(folder, old)); log(`removed ${old}`); }

  if (testFolder) return;
  const { error } = await client.from('activity_events').insert({
    type: BACKUP_TYPE, entity: BACKUP_TYPE, label: small ? BACKUP_SMALL : BACKUP_DONE,
    description: `${Object.keys(copy.rows).length} tables, ${totalRows(copy)} rows`, applied: true, timestamp: new Date().toISOString(),
  });
  if (error) throw new Error(`The copy is safe, but the app was not told: ${error.message}`);
}

main().catch(error => {
  log(`failed: ${error instanceof Error ? error.message : 'unknown error'}`);
  process.exitCode = 1;
});
