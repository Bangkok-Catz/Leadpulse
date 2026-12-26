import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import CreateModal from './CreateModal';

describe('CreateModal', () => {
  afterEach(cleanup);

  it('asks who the contact is before saving, then saves that answer', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CreateModal isOpen type="contact" onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText('Name or contact label *'), { target: { value: 'Head Chef' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/Say who this is/);

    fireEvent.click(screen.getByRole('radio', { name: 'A role' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Head Chef', identity_quality: 'role_only', status: 'uncontacted' }));
  });

  it('adapts the name field to who the contact is', () => {
    render(<CreateModal isOpen type="contact" onClose={vi.fn()} onSave={vi.fn()} />);
    const name = screen.getByLabelText('Name or contact label *') as HTMLInputElement;
    expect(name.placeholder).toBe('e.g., John, Head Chef, or company LINE');
    fireEvent.click(screen.getByRole('radio', { name: 'A role' }));
    expect((screen.getByLabelText('Role or contact label *') as HTMLInputElement).placeholder).toBe('e.g., Head Chef, name unknown');
    fireEvent.click(screen.getByRole('radio', { name: "The shop's channel" }));
    expect(screen.getByLabelText('Company route label *')).toBeTruthy();
    expect(screen.queryByLabelText('Role')).toBeNull();
  });

  it('has a box per app and saves an Instagram handle without the @ or link', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CreateModal isOpen type="contact" onClose={vi.fn()} onSave={onSave} />);
    expect(screen.getByLabelText('Alternate phone')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'A person' }));
    fireEvent.change(screen.getByLabelText('Full name *'), { target: { value: 'Julia' } });
    fireEvent.change(screen.getByLabelText('Instagram'), { target: { value: 'https://www.instagram.com/juliapanchkowry/' } });
    fireEvent.change(screen.getByLabelText('WhatsApp'), { target: { value: '+65 9766 9860' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ identity_quality: 'named', instagram: 'juliapanchkowry', whatsapp: '+65 9766 9860' }));
  });

  it('offers the one-tap fixes for a phone or LINE box holding the wrong thing', () => {
    render(<CreateModal isOpen type="contact" onClose={vi.fn()} onSave={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '+66 80 135 0032 / +66 2 658 0932' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move the second to Alternate phone' }));
    expect((screen.getByLabelText('Phone') as HTMLInputElement).value).toBe('+66 80 135 0032');
    expect((screen.getByLabelText('Alternate phone') as HTMLInputElement).value).toBe('+66 2 658 0932');

    fireEvent.change(screen.getByLabelText('LINE'), { target: { value: 'Line @loaves / IG @loaves_glutenfreevegan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move to Instagram' }));
    expect((screen.getByLabelText('LINE') as HTMLInputElement).value).toBe('@loaves');
    expect((screen.getByLabelText('Instagram') as HTMLInputElement).value).toBe('loaves_glutenfreevegan');

    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '0000' } });
    expect(screen.getByText('Too short to be a phone number')).toBeTruthy();
  });

  it('saves a company acquisition source with its campaign', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CreateModal isOpen type="company" onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(document.querySelector('input[name="name"]') as HTMLInputElement, { target: { value: 'Ad Bakery' } });
    expect(document.querySelector('input[name="acquisition_campaign"]')).toBeNull();
    fireEvent.change(document.querySelector('select[name="acquisition_source"]') as HTMLSelectElement, { target: { value: 'meta_ad' } });
    fireEvent.change(document.querySelector('input[name="acquisition_campaign"]') as HTMLInputElement, { target: { value: ' Croissant Oct ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Ad Bakery',
      acquisition_source: 'meta_ad',
      acquisition_campaign: 'Croissant Oct',
    }));
  });

  it('saves a company with no source as null, not an empty string', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CreateModal isOpen type="company" onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(document.querySelector('input[name="name"]') as HTMLInputElement, { target: { value: 'Quiet Bakery' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ acquisition_source: null, acquisition_campaign: null }));
  });
});

describe('CreateModal saving', () => {
  afterEach(cleanup);

  const type = (name: string, value: string) =>
    fireEvent.change(document.querySelector(`input[name="${name}"]`) as HTMLInputElement, { target: { value } });

  it('adds one account when Save is tapped twice', async () => {
    let finish!: () => void;
    const onSave = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const onClose = vi.fn();
    render(<CreateModal isOpen type="company" onClose={onClose} onSave={onSave} />);
    const form = document.querySelector('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect((screen.getByRole('button', { name: 'Saving…' }) as HTMLButtonElement).disabled).toBe(true);
    finish();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it('lets Save be tried again after a failure', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);
    render(<CreateModal isOpen type="company" onClose={vi.fn()} onSave={onSave} />);
    type('name', 'Test Bakery');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Could not save: offline')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
  });
});
