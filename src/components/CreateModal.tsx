'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Company, Contact, Deal, COMPANY_STATUS_LABELS, CONTACT_STATUS_LABELS, MEETING_TYPE_LABELS } from '@/types/crm';
import { X, Save, Loader2, Building2, Users, Calendar, Mail, MessageCircle, Phone } from 'lucide-react';
import { ChannelEntry } from '@/components/channel/MainChannel';
import LinkFill from '@/components/LinkFill';
import type { ChannelKey } from '@/utils/contact-channels';
import { existingAccount, leadNotes, leadRoute, routeWith, type LeadRoute } from '@/utils/lead-apply';
import type { PageLead } from '@/utils/page-extract';
import ContactPicker from '@/components/ContactPicker';
import ContactFields, { EMPTY_CONTACT_FIELDS, contactFieldsForSave, contactFieldsProblem, type ContactFieldValues } from '@/components/ContactFields';
import ModalShell from '@/components/motion/ModalShell';
import { businessDateKey } from '@/utils/business-time';
import { ACQUISITION_SOURCE_OPTIONS, normalizeAcquisition } from '@/utils/acquisition-source';

type ModalType = 'company' | 'contact' | 'meeting';

interface CreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: any) => void | Promise<void>;
  type: ModalType;
  companies?: Company[];
  contacts?: Contact[];
  deals?: Deal[];
  /** Pre-filled fields merged over the blank form each time it opens, e.g. { company_id }. */
  initialValues?: Record<string, unknown>;
  /** New account only: a link to read the details from as the form opens. */
  initialLink?: string | null;
}

export default function CreateModal({ isOpen, onClose, onSave, type, companies = [], contacts = [], deals = [], initialValues, initialLink }: CreateModalProps) {
  const [form, setForm] = useState<Record<string, any>>(() => ({ ...getInitialState(type), ...initialValues }));
  const [error, setError] = useState<string | null>(null);
  // One save at a time: a second tap on Save must not add the same thing twice.
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  // Where you talk with a new account, and what was typed for each app.
  const [channel, setChannel] = useState<ChannelKey | null>(null);
  const [handles, setHandles] = useState<Partial<Record<ChannelKey, string>>>({});
  // After a save was tried, the contact fields say what is missing.
  const [triedSave, setTriedSave] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setForm({ ...getInitialState(type), ...initialValues });
      setChannel(null);
      setHandles({});
      setError(null);
    }
  }, [isOpen, type, initialValues]);

  function getInitialState(t: ModalType) {
    switch (t) {
      case 'company': return { name: '', status: 'prospect', lead_source: '', acquisition_source: '', acquisition_campaign: '', account_owner: 'Pat', tags: '', industry: '', size: 'B', address: '', website: '', notes: '' };
      case 'contact': return { name: '', identity_quality: 'unknown', outreach_language: 'autodetect', email: '', phone: '', phone_second: '', line: '', instagram: '', whatsapp: '', job_title: '', company_id: '', status: 'uncontacted', notes: '' };
      case 'meeting': return { description: '', type: 'call', date: businessDateKey(), company_id: '', contact_ids: [] as string[], deal_id: '', product: 'Butter', summary: '', outcome: '', followup_date: '' };
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setForm((prev: Record<string, any>) => ({ ...prev, [name]: value }));
  };

  // Details read from a link fill only the fields still blank; anything typed stays.
  const applyLead = (lead: PageLead) => {
    setForm(prev => ({
      ...prev,
      name: prev.name?.trim() ? prev.name : lead.name ?? '',
      website: prev.website?.trim() ? prev.website : lead.website ?? '',
      address: prev.address?.trim() ? prev.address : lead.address ?? '',
      notes: prev.notes?.trim() ? prev.notes : leadNotes(lead),
      logo_url: lead.logoUrl,
      contact_route: leadRoute(lead),
    }));
  };
  const route: LeadRoute | null = type === 'company' ? form.contact_route ?? null : null;
  const handle = channel ? handles[channel] ?? route?.[channel] ?? '' : '';
  const duplicate = type === 'company' ? existingAccount(companies, form.name ?? '', form.website ?? '') : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (type === 'contact') {
      const problem = contactFieldsProblem({ identity_quality: form.identity_quality, name: form.name ?? '' });
      if (problem) {
        setTriedSave(true);
        setError(problem);
        return;
      }
    }
    setError(null);
    setTriedSave(false);
    const cleaned: Record<string, any> = type === 'contact' ? contactFieldsForSave({ ...form }) : { ...form };
    if (cleaned.tags) cleaned.tags = cleaned.tags.split(',').map((t: string) => t.trim()).filter(Boolean);
    if (type === 'company') {
      Object.assign(cleaned, normalizeAcquisition(cleaned));
      if (channel) Object.assign(cleaned, { main_channel: channel, contact_route: routeWith(route, channel, handle) });
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave(cleaned);
      setForm(getInitialState(type));
      onClose();
    } catch (err: any) {
      setError('Could not save: ' + (err?.message || 'Unknown error'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const titles: Record<ModalType, string> = { company: 'New Company', contact: 'New Contact', meeting: 'Log Interaction' };
  const icons: Record<ModalType, React.ReactNode> = { company: <Building2 className="w-5 h-5" />, contact: <Users className="w-5 h-5" />, meeting: <Calendar className="w-5 h-5" /> };

  return (
    <ModalShell
      open={isOpen}
      onClose={onClose}
      lockDismiss={saving}
      panelClassName="bg-white dark:bg-clay-card md:max-w-lg md:rounded-2xl rounded-t-2xl shadow-2xl max-h-[90vh] overflow-y-auto"
    >
      <>
        {/* Header */}
        <div className="sticky top-0 bg-white dark:bg-clay-card flex items-center justify-between p-4 border-b border-clay-hairline z-10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-clay-ink text-clay-canvas flex items-center justify-center">{icons[type]}</div>
            <h2 className="text-lg font-semibold text-clay-ink">{titles[type]}</h2>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close" className="text-clay-muted hover:text-clay-ink p-2 -mr-2 disabled:opacity-40">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {type === 'company' && (
            <>
              <LinkFill key={String(isOpen)} initialLink={initialLink} onLead={applyLead} />
              <Field label="Company Name *" name="name" value={form.name} onChange={handleChange} required placeholder="e.g., April's Bakery" />
              {duplicate && (
                <p role="status" className="-mt-2 rounded-lg bg-clay-ochre/10 px-3 py-2 text-xs text-clay-ink">
                  You already have an account called {duplicate.name}. Saving adds a second one.
                </p>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Select label="Status" name="status" value={form.status} onChange={handleChange} options={Object.entries(COMPANY_STATUS_LABELS).map(([v, l]) => ({ value: v, label: l }))} />
                <Select label="Source" name="acquisition_source" value={form.acquisition_source} onChange={handleChange} options={[{ value: '', label: '— Not set —' }, ...ACQUISITION_SOURCE_OPTIONS]} />
              </div>
              {form.acquisition_source && (
                <Field label="Campaign or ad (optional)" name="acquisition_campaign" value={form.acquisition_campaign} onChange={handleChange} placeholder="e.g., Croissant butter · Oct" />
              )}
              <ChannelEntry
                channel={channel}
                value={handle}
                onChannel={setChannel}
                onValue={value => channel && setHandles(before => ({ ...before, [channel]: value }))}
                className="w-full rounded-lg border border-clay-hairline bg-white px-3 py-3 text-base text-clay-ink placeholder:text-clay-muted focus:outline-none focus:ring-2 focus:ring-clay-ink dark:bg-clay-card"
              />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Account Owner" name="account_owner" value={form.account_owner} onChange={handleChange} />
                <Select label="Size" name="size" value={form.size} onChange={handleChange} options={[{ value: 'A', label: 'A — Large' }, { value: 'B', label: 'B — Medium' }, { value: 'C', label: 'C — Small' }]} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Industry" name="industry" value={form.industry} onChange={handleChange} placeholder="e.g., Food & Beverage" />
                <Field label="Tags (comma-separated)" name="tags" value={form.tags} onChange={handleChange} placeholder="bakery, chain, export" />
              </div>
              <Field label="Address" name="address" value={form.address} onChange={handleChange} placeholder="Full address" />
              <Field label="Website" name="website" value={form.website} onChange={handleChange} placeholder="https://..." />
              <TextArea label="Notes" name="notes" value={form.notes} onChange={handleChange} rows={3} />
              {route && (
                <div>
                  <p className="mb-1.5 text-sm font-medium text-clay-body">Ways to reach them, saved with the account</p>
                  <div className="flex flex-wrap gap-1.5">
                    {route.email && <RouteChip icon={<Mail className="h-3.5 w-3.5" aria-hidden="true" />} text={route.email} />}
                    {route.phone && <RouteChip icon={<Phone className="h-3.5 w-3.5" aria-hidden="true" />} text={route.phone} />}
                    {route.line && <RouteChip icon={<MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />} text={`LINE ${route.line}`} />}
                  </div>
                </div>
              )}
            </>
          )}

          {type === 'contact' && (
            <>
              <ContactFields
                values={{ ...EMPTY_CONTACT_FIELDS, ...(form as Partial<ContactFieldValues>) }}
                onChange={patch => setForm((prev: Record<string, any>) => ({ ...prev, ...patch }))}
                showProblems={triedSave}
              />
              <Select label="Company" name="company_id" value={form.company_id} onChange={handleChange} options={[{ value: '', label: '— None —' }, ...companies.map(c => ({ value: c.id, label: c.name }))]} />
              <Select label="Status" name="status" value={form.status} onChange={handleChange} options={Object.entries(CONTACT_STATUS_LABELS).map(([v, l]) => ({ value: v, label: l }))} />
              <TextArea label="Notes" name="notes" value={form.notes} onChange={handleChange} rows={3} />
            </>
          )}

          {type === 'meeting' && (
            <>
              <Field label="Description *" name="description" value={form.description} onChange={handleChange} required placeholder="e.g., Follow-up call with K. Oil" />
              <div className="grid grid-cols-2 gap-3">
                <Select label="Type" name="type" value={form.type} onChange={handleChange} options={Object.entries(MEETING_TYPE_LABELS).map(([v, l]) => ({ value: v, label: l }))} />
                <Field label="Date" name="date" type="date" value={form.date} onChange={handleChange} />
              </div>
              <Select label="Company" name="company_id" value={form.company_id} onChange={handleChange} options={[{ value: '', label: '— None —' }, ...companies.map(c => ({ value: c.id, label: c.name }))]} />
              <Select label="Linked Deal" name="deal_id" value={form.deal_id} onChange={handleChange} options={[{ value: '', label: '— None —' }, ...deals.map(d => ({ value: d.id, label: `${d.client} — ${d.title}` }))]} />
              <ContactPicker contacts={contacts} companies={companies} selectedCompanyId={form.company_id} selectedIds={form.contact_ids || []} onChange={ids => setForm(prev => ({ ...prev, contact_ids: ids }))} />
              <TextArea label="Summary / Notes" name="summary" value={form.summary} onChange={handleChange} rows={3} placeholder="What was discussed, decided, or needs follow-up..." />
              <div className="grid grid-cols-2 gap-3">
                <Select label="Outcome" name="outcome" value={form.outcome} onChange={handleChange} options={[{ value: '', label: '— None —' }, { value: 'positive', label: 'Positive' }, { value: 'neutral', label: 'Neutral' }, { value: 'negative', label: 'Negative' }, { value: 'no_response', label: 'No Response' }]} />
                <Field label="Follow-up Date" name="followup_date" type="date" value={form.followup_date} onChange={handleChange} />
              </div>
            </>
          )}

          {/* Actions */}
          {error && <div className="rounded-lg bg-clay-error/10 px-3 py-2 text-sm text-clay-error">{error}</div>}
          <div className="flex items-center gap-3 pt-2 pb-4">
            <button type="submit" disabled={saving} className="disabled:opacity-60 flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-clay-ink text-clay-canvas text-sm font-medium rounded-lg motion-press min-h-[48px]">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" onClick={onClose} disabled={saving} className="disabled:opacity-60 px-4 py-3 bg-clay-card text-clay-ink text-sm font-medium rounded-lg motion-press min-h-[48px]">Cancel</button>
          </div>
        </form>
      </>
    </ModalShell>
  );
}

function RouteChip({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-clay-surface px-2 py-1 text-xs text-clay-body">
      <span className="shrink-0 text-clay-muted-soft">{icon}</span>
      <span className="truncate">{text}</span>
    </span>
  );
}

function Field({ label, name, value, onChange, type = 'text', required, placeholder, inputMode }: { label: string; name: string; value: string; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void; type?: string; required?: boolean; placeholder?: string; inputMode?: 'decimal' }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-clay-body mb-1">{label}</label>
      <input id={id} type={type} inputMode={inputMode} name={name} value={value} onChange={onChange} required={required} placeholder={placeholder} className="w-full px-3 py-3 border border-clay-hairline rounded-lg text-base focus:outline-none focus:ring-2 focus:ring-clay-ink bg-white dark:bg-clay-card text-clay-ink" />
    </div>
  );
}

function TextArea({ label, name, value, onChange, rows = 3, placeholder }: { label: string; name: string; value: string; onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void; rows?: number; placeholder?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-clay-body mb-1">{label}</label>
      <textarea id={id} name={name} value={value} onChange={onChange} rows={rows} placeholder={placeholder} className="w-full px-3 py-3 border border-clay-hairline rounded-lg text-base focus:outline-none focus:ring-2 focus:ring-clay-ink resize-none bg-white dark:bg-clay-card text-clay-ink" />
    </div>
  );
}

function Select({ label, name, value, onChange, options }: { label: string; name: string; value: string; onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void; options: { value: string; label: string }[] }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-clay-body mb-1">{label}</label>
      <select id={id} name={name} value={value} onChange={onChange} className="w-full px-3 py-3 border border-clay-hairline rounded-lg text-base focus:outline-none focus:ring-2 focus:ring-clay-ink bg-white dark:bg-clay-card text-clay-ink">
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}
