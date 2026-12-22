-- Where an account is on the map (Accounts → Map).
--
-- ADDITIVE. Three nullable columns; no row changes. lat/lng is the account's own pin. An
-- account without one still shows as "about here" when its address names an area
-- (utils/account-place.ts), so the map works before anything is filled in.
--
-- place_source: 'osm' = matched to its OpenStreetMap entry and checked by eye,
--               'pat' = Pat tapped the map.

alter table public.companies add column if not exists lat double precision;
alter table public.companies add column if not exists lng double precision;
alter table public.companies add column if not exists place_source text;

alter table public.companies drop constraint if exists companies_place_valid;
alter table public.companies add constraint companies_place_valid check (
  (lat is null and lng is null)
  or (lat is not null and lng is not null and lat between -90 and 90 and lng between -180 and 180)
);

comment on column public.companies.lat is 'Latitude of the account''s own pin on the Accounts map; null = not placed';
comment on column public.companies.lng is 'Longitude of the account''s own pin on the Accounts map; null = not placed';
comment on column public.companies.place_source is 'osm = matched to OpenStreetMap, pat = placed by hand';
