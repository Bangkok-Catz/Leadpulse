import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const crm = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const db = vi.hoisted(() => ({ asked: [] as string[], fail: '' }));
vi.mock('@/components/CrmProvider', () => ({ useCrm: () => crm.value }));
vi.mock('@/utils/useBusinessDateKey', () => ({ useBusinessDateKey: () => '2026-12-26' }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (name: string) => {
      const query = {
        select: () => query,
        order: () => query,
        range: async () => { db.asked.push(name); return name === db.fail ? { data: null, error: { message: 'down' }, count: null } : { data: [], error: null, count: 0 }; },
      };
      return query;
    },
  },
}));

import YourData from './YourData';

const files: string[] = [];
beforeEach(() => {
  files.length = 0; db.asked = []; db.fail = '';
  crm.value = { companies: [{}, {}], deals: [{}], activities: [] };
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) { files.push(this.download); });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const backup = (day: string, label = 'Backup saved') => ({ type: 'backup', label, timestamp: Date.parse(`${day}T02:00:00Z`) });
const open = () => { render(<YourData />); fireEvent.click(screen.getByRole('button', { name: /^Your data/ })); return screen.getByTestId('your-data'); };

describe('Your data', () => {
  it('says when the last backup was made, with a dot only when something is wrong', () => {
    crm.value = { ...crm.value, activities: [backup('2026-12-20')] };
    expect(open().textContent).toContain('Last backupSun 20 Dec');
    expect(screen.queryByTestId('backup-dot')).toBeNull();
    cleanup();
    crm.value = { ...crm.value, activities: [backup('2026-12-13')] };
    expect(open().textContent).toContain('Sun 13 Dec · late');
    expect(screen.getByTestId('backup-dot')).toBeTruthy();
    cleanup();
    crm.value = { ...crm.value, activities: [backup('2026-12-20', 'Much smaller than the last one')] };
    expect(open().textContent).toContain('Sun 20 Dec · much smaller');
    cleanup();
    crm.value = { ...crm.value, activities: [] };
    expect(open().textContent).toContain('Not yet');
  });

  it('downloads a backup and a spreadsheet', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));
    expect(await screen.findByRole('button', { name: 'Backup downloaded' })).toBeTruthy();
    expect(db.asked).toHaveLength(19);
    fireEvent.click(screen.getByRole('button', { name: 'Download a spreadsheet' }));
    expect(await screen.findByRole('button', { name: 'Spreadsheet downloaded' })).toBeTruthy();
    expect(files).toEqual(['leadpulse-backup-2026-12-26.json', 'leadpulse-2026-12-26.xlsx']);
  });

  it('saves no file when a part could not be read', async () => {
    db.fail = 'deals';
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Back up now' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Could not read everything, so no file was saved. Try again.'));
    expect(files).toEqual([]);
  });
});
