import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Company, Contact } from '@/types/crm';

const updateCompany = vi.hoisted(() => vi.fn());
vi.mock('@/lib/crm', () => ({ updateCompany }));
const addToast = vi.hoisted(() => vi.fn());
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ addToast }) }));
const crm = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/components/CrmProvider', () => ({ useCrm: () => crm.value }));

import { ChannelEntry, ChannelSelect } from './MainChannel';
import MainChannelChip from './MainChannelChip';

const company = (main: Company['main_channel']) => ({ id: 'c1', name: 'Test Cafe', main_channel: main } as Company);
beforeEach(() => {
  vi.clearAllMocks();
  updateCompany.mockResolvedValue(undefined);
  crm.value = {
    contacts: [{ id: 'p1', name: 'Nok Example', company_id: 'c1', identity_quality: 'named', phone: '0812345678' }] as Contact[],
    refresh: vi.fn(async () => {}), logActivity: vi.fn(() => 'a1'), undoActivity: vi.fn(async () => true),
  };
});
afterEach(cleanup);
const chip = () => screen.getByLabelText('Main channel for Test Cafe') as HTMLSelectElement;

describe('the main channel chip', () => {
  it('asks when nothing is set, saves in one tap and can be undone', async () => {
    render(<MainChannelChip company={company(null)} />);
    expect(screen.getByText('Channel?')).toBeTruthy();
    fireEvent.change(chip(), { target: { value: 'line' } });
    await waitFor(() => expect(addToast).toHaveBeenCalled());
    expect(updateCompany).toHaveBeenCalledWith('c1', { main_channel: 'line' });
    expect(crm.value.logActivity).toHaveBeenCalledWith(expect.objectContaining({ entity: 'company', entityId: 'c1', undoPayload: { main_channel: null } }));
    expect(addToast.mock.calls[0][0]).toBe('Test Cafe: LINE');
    addToast.mock.calls[0][2].onClick();
    expect(crm.value.undoActivity).toHaveBeenCalledWith('a1');
  });

  it('opens the chat only when there is something saved to open', () => {
    render(<MainChannelChip company={company('phone')} />);
    expect(screen.getByRole('link', { name: 'Open Phone: 0812345678' }).getAttribute('href')).toMatch(/^tel:/);
    cleanup();
    render(<MainChannelChip company={company('instagram')} />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says so when it could not save', async () => {
    updateCompany.mockRejectedValue(new Error('no connection'));
    render(<MainChannelChip company={company('line')} />);
    fireEvent.change(chip(), { target: { value: '' } });
    await waitFor(() => expect(addToast).toHaveBeenCalledWith('Could not save: no connection', 'error'));
    expect(crm.value.logActivity).not.toHaveBeenCalled();
  });
});

describe('asking for it', () => {
  it('clears a second tap, and asks for the handle only once an app is picked', () => {
    const onChannel = vi.fn();
    const { rerender } = render(<ChannelEntry channel={null} value="" onChannel={onChannel} onValue={vi.fn()} className="" />);
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'LINE' }));
    expect(onChannel).toHaveBeenLastCalledWith('line');
    rerender(<ChannelEntry channel="email" value="nok@" onChannel={onChannel} onValue={vi.fn()} className="" />);
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.blur(screen.getByLabelText('Email address'));
    expect(screen.getByRole('status').textContent).toBe('That is not a full email address.');
    fireEvent.click(screen.getByRole('button', { name: 'Email' }));
    expect(onChannel).toHaveBeenLastCalledWith(null);
  });

  it('filters by any app, or by none set', () => {
    const onChange = vi.fn();
    render(<ChannelSelect value="all" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Filter by main channel'), { target: { value: 'unset' } });
    expect(onChange).toHaveBeenCalledWith('unset');
  });
});
