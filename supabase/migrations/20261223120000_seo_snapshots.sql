-- SEO tab: what Google has for vgsaveur.com, one row per report per refresh, from OpenSEO.
--
-- ADDITIVE. One new table; nothing else changes.
--
-- A weekly Claude task (Monday morning, Bangkok) reads Google Search Console through the
-- OpenSEO connector, free tools only, and upserts here. The app only reads: it never calls
-- OpenSEO and holds no key, and there is no address that could spend research credits.
--
-- kind 'index': which pages Google has. payload {"pages": [{url, verdict, coverage, crawled, link}]},
--   Google's own words kept in verdict and coverage. period_start = period_end = the day checked.
-- kind 'search': 28 days of Google search. payload {"days": [{date, clicks, impressions, position}],
--   "queries": [{query, clicks, impressions, position}], "pages": [{url, clicks, impressions, position}]}.
--   Empty days mean Google gave no numbers yet, which is not zero visitors; the app says so.
--
-- A refresh that fails writes nothing, so the last good row stays and the app shows its date.
-- Readable without a login, like the rest of the app: site numbers only, never customer data.

create table if not exists public.seo_snapshots (
  id uuid primary key default gen_random_uuid(),
  property text not null check (length(btrim(property)) > 0),
  kind text not null check (kind in ('index', 'search')),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  payload jsonb not null,
  source text not null default 'openseo',
  fetched_at timestamptz not null default now(),
  unique (property, kind, period_end),
  constraint seo_snapshots_payload_shape check (
    case kind
      when 'index' then coalesce(jsonb_typeof(payload -> 'pages') = 'array' and jsonb_array_length(payload -> 'pages') > 0, false)
      else coalesce(
        jsonb_typeof(payload -> 'days') = 'array'
        and jsonb_typeof(payload -> 'queries') = 'array'
        and jsonb_typeof(payload -> 'pages') = 'array', false)
    end
  )
);

comment on table public.seo_snapshots is
  'Weekly Google Search Console reports for the website, written by the weekly Claude task; the SEO tab reads them.';

create index if not exists seo_snapshots_kind_period_idx on public.seo_snapshots (kind, period_end desc);

alter table public.seo_snapshots enable row level security;
drop policy if exists "Read for anon" on public.seo_snapshots;
create policy "Read for anon" on public.seo_snapshots for select to public using (true);
