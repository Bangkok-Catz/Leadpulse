-- Main channel: the one app an account actually talks on.
--
-- ADDITIVE. One nullable column; existing accounts stay null (not set).
--
-- A contact can hold a LINE, an Instagram, a phone and an email at once, which says how the
-- account could be reached, not where the conversation is. This is Pat's own answer to that.
-- null = not set: LeadPulse falls back to the first way in it has, and never fills this in itself.

alter table public.companies
  add column if not exists main_channel text
    constraint companies_main_channel_check check (main_channel in ('line', 'instagram', 'whatsapp', 'phone', 'email'));

comment on column public.companies.main_channel is
  'Where Pat and this account talk: line, instagram, whatsapp, phone or email. Set by Pat; null = not set.';
