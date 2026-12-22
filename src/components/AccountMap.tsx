'use client';

// Accounts on a street map. MapLibre draws it; the tiles are OpenFreeMap's (free, no key,
// OpenStreetMap data). Only map tiles are requested: no account name, address or pin leaves the app.
// Loaded on demand from the Accounts page, so the list view never downloads the map library.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Map as MapLibre, NavigationControl, setWorkerUrl, type GeoJSONSource, type LngLatBoundsLike } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Loader2, MapPin, X } from 'lucide-react';
import type { Company } from '@/types/crm';
import { useTheme } from '@/components/ThemeProvider';
import CompanyLogo from '@/components/CompanyLogo';
import { distanceLabel, groupByPlace, homeView, nearby, type LngLat } from '@/utils/account-place';

setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href);

const STYLE = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};
const INK = {
  light: { customer: '#1f6f5c', prospect: '#7b5cd6', other: '#8a8378', ring: '#ffffff', cluster: '#2b211a', clusterText: '#fdf6e9', area: '#92400e', areaFill: '#fdf6e9' },
  dark: { customer: '#7fc9a8', prospect: '#b8a4ed', other: '#9c9688', ring: '#1b1512', cluster: '#f6f3ea', clusterText: '#2b211a', area: '#eec35a', areaFill: '#2b211a' },
};
const FONT = ['Noto Sans Bold'];
const EMPTY = { type: 'FeatureCollection' as const, features: [] };

type Selection = { kind: 'account'; id: string } | { kind: 'area'; id: string } | null;

const kindOf = (company: Company) =>
  company.status === 'active_customer' ? 'customer' : company.status === 'prospect' ? 'prospect' : 'other';

const point = (at: LngLat, properties: Record<string, string | number>) => ({
  type: 'Feature' as const,
  geometry: { type: 'Point' as const, coordinates: [at.lng, at.lat] },
  properties,
});

function PlaceRow({ company, note, onOpen, onSetPin }: { company: Company; note: string; onOpen: (id: string) => void; onSetPin: () => void }) {
  return (
    <li className="flex min-w-0 items-center gap-2.5 py-1.5">
      <CompanyLogo src={company.logo_url} name={company.name} id={company.id} size={28} />
      <button type="button" onClick={() => onOpen(company.id)} className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-medium text-clay-ink">{company.name}</span>
        {note && <span className="block truncate text-xs text-clay-muted">{note}</span>}
      </button>
      <button type="button" onClick={onSetPin} aria-label={`Set pin for ${company.name}`} className="shrink-0 rounded-lg border border-clay-hairline px-2.5 py-1.5 text-xs font-medium text-clay-ink hover:border-clay-lavender">
        Set pin
      </button>
    </li>
  );
}

export default function AccountMap({ companies, onOpen, onPlace }: {
  companies: Company[];
  onOpen: (id: string) => void;
  /** save a pin for an account; rejects with a message when it can't be saved */
  onPlace: (id: string, at: LngLat) => Promise<void>;
}) {
  const { theme } = useTheme();
  const box = useRef<HTMLDivElement | null>(null);
  const map = useRef<MapLibre | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [selection, setSelection] = useState<Selection>(null);
  const [placing, setPlacing] = useState<{ company: Company; at: LngLat | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const groups = useMemo(() => groupByPlace(companies), [companies]);
  const data = useMemo(() => ({
    exact: { type: 'FeatureCollection' as const, features: groups.exact.map(({ company, at }) => point(at, { id: company.id, name: company.name, kind: kindOf(company) })) },
    areas: { type: 'FeatureCollection' as const, features: groups.areas.map(({ area, companies: inside }) => point(area, { id: area.id, label: area.label, count: inside.length })) },
  }), [groups]);

  // The map's own handlers are bound once per style; they read the latest state from here.
  const live = useRef({ data, placing: false });
  useEffect(() => { live.current = { data, placing: Boolean(placing) }; }, [data, placing]);

  const firstView = useRef(groups);
  useEffect(() => {
    if (!box.current) return;
    const ink = INK[theme];
    const previous = map.current ? { center: map.current.getCenter(), zoom: map.current.getZoom() } : null;
    const view = homeView(firstView.current);
    let created: MapLibre;
    try {
      created = new MapLibre({
        container: box.current,
        style: STYLE[theme],
        attributionControl: { compact: true },
        cooperativeGestures: true,
        dragRotate: false,
        pitchWithRotate: false,
        ...(previous ?? (view
          ? { bounds: [[view[0].lng, view[0].lat], [view[1].lng, view[1].lat]] as LngLatBoundsLike, fitBoundsOptions: { padding: 48, maxZoom: 14 } }
          : { center: [100.5018, 13.7563] as [number, number], zoom: 10 })),
      });
    } catch {
      // No WebGL (an old phone, a locked-down browser): say so instead of a blank box.
      queueMicrotask(() => setFailed(true));
      return;
    }
    map.current = created;
    created.touchZoomRotate.disableRotation();
    created.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    created.on('load', () => {
      created.addSource('exact', { type: 'geojson', data: live.current.data.exact, cluster: true, clusterRadius: 36, clusterMaxZoom: 15 });
      // Area circles that would overlap join up; their count is the accounts inside, not the areas.
      created.addSource('areas', { type: 'geojson', data: live.current.data.areas, cluster: true, clusterRadius: 34, clusterMaxZoom: 12, clusterProperties: { count: ['+', ['get', 'count']] } });
      created.addSource('draft', { type: 'geojson', data: EMPTY });
      created.addLayer({ id: 'areas', type: 'circle', source: 'areas', paint: { 'circle-radius': 15, 'circle-color': ink.areaFill, 'circle-opacity': 0.9, 'circle-stroke-color': ink.area, 'circle-stroke-width': 2 } });
      created.addLayer({ id: 'areas-count', type: 'symbol', source: 'areas', layout: { 'text-field': ['get', 'count'], 'text-font': FONT, 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': ink.area } });
      created.addLayer({ id: 'area-names', type: 'symbol', source: 'areas', minzoom: 11, filter: ['!', ['has', 'point_count']], layout: { 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 11, 'text-offset': [0, 1.7], 'text-anchor': 'top' }, paint: { 'text-color': ink.area, 'text-halo-color': ink.areaFill, 'text-halo-width': 1.5 } });
      created.addLayer({ id: 'clusters', type: 'circle', source: 'exact', filter: ['has', 'point_count'], paint: { 'circle-radius': ['step', ['get', 'point_count'], 14, 5, 17, 15, 21], 'circle-color': ink.cluster, 'circle-stroke-color': ink.ring, 'circle-stroke-width': 2 } });
      created.addLayer({ id: 'clusters-count', type: 'symbol', source: 'exact', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count'], 'text-font': FONT, 'text-size': 12, 'text-allow-overlap': true }, paint: { 'text-color': ink.clusterText } });
      created.addLayer({ id: 'pins', type: 'circle', source: 'exact', filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': 8, 'circle-color': ['match', ['get', 'kind'], 'customer', ink.customer, 'prospect', ink.prospect, ink.other], 'circle-stroke-color': ink.ring, 'circle-stroke-width': 2 } });
      created.addLayer({ id: 'pin-names', type: 'symbol', source: 'exact', minzoom: 13, filter: ['!', ['has', 'point_count']], layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': theme === 'dark' ? '#f6f3ea' : '#2b211a', 'text-halo-color': ink.ring, 'text-halo-width': 1.5 } });
      created.addLayer({ id: 'draft', type: 'circle', source: 'draft', paint: { 'circle-radius': 10, 'circle-color': '#e2672b', 'circle-stroke-color': ink.ring, 'circle-stroke-width': 3 } });
      setReady(true);
    });

    created.on('click', (event) => {
      if (live.current.placing) {
        const at = { lng: event.lngLat.lng, lat: event.lngLat.lat };
        setPlacing((current) => (current ? { ...current, at } : current));
        return;
      }
      const [hit] = created.queryRenderedFeatures(event.point, { layers: ['pins', 'clusters', 'areas'] });
      if (!hit) return setSelection(null);
      if (hit.layer.id === 'pins') return setSelection({ kind: 'account', id: String(hit.properties.id) });
      if (hit.layer.id === 'areas' && hit.properties.cluster_id === undefined) return setSelection({ kind: 'area', id: String(hit.properties.id) });
      const center = (hit.geometry as unknown as { coordinates: [number, number] }).coordinates;
      created.getSource<GeoJSONSource>(hit.layer.id === 'areas' ? 'areas' : 'exact')?.getClusterExpansionZoom(Number(hit.properties.cluster_id)).then((zoom) => created.easeTo({ center, zoom })).catch(() => {});
    });
    for (const layer of ['pins', 'clusters', 'areas']) {
      created.on('mouseenter', layer, () => { if (!live.current.placing) created.getCanvas().style.cursor = 'pointer'; });
      created.on('mouseleave', layer, () => { if (!live.current.placing) created.getCanvas().style.cursor = ''; });
    }
    return () => { setReady(false); created.remove(); };
  }, [theme]);

  useEffect(() => {
    if (!ready) return;
    map.current?.getSource<GeoJSONSource>('exact')?.setData(data.exact);
    map.current?.getSource<GeoJSONSource>('areas')?.setData(data.areas);
  }, [ready, data]);

  useEffect(() => {
    if (!ready || !map.current) return;
    map.current.getCanvas().style.cursor = placing ? 'crosshair' : '';
    map.current.getSource<GeoJSONSource>('draft')?.setData(placing?.at ? { type: 'FeatureCollection', features: [point(placing.at, {})] } : EMPTY);
  }, [ready, placing]);

  const goTo = useCallback((at: LngLat, zoom: number) => map.current?.easeTo({ center: [at.lng, at.lat], zoom: Math.max(zoom, map.current.getZoom()) }), []);

  const startPlacing = (company: Company, from?: LngLat) => {
    setSelection(null);
    setSaveError(null);
    setPlacing({ company, at: null });
    if (from) goTo(from, 13);
    box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const savePlace = async () => {
    if (!placing?.at) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onPlace(placing.company.id, placing.at);
      setSelection({ kind: 'account', id: placing.company.id });
      setPlacing(null);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Could not save the place.');
    } finally {
      setSaving(false);
    }
  };

  const account = selection?.kind === 'account' ? groups.exact.find((e) => e.company.id === selection.id) : undefined;
  const area = selection?.kind === 'area' ? groups.areas.find((a) => a.area.id === selection.id) : undefined;
  const close = account ? nearby(account.company, groups.exact) : [];
  const inAreas = groups.areas.reduce((sum, a) => sum + a.companies.length, 0);

  return (
    <section aria-label="Accounts map" data-testid="account-map">
      <div className="relative overflow-hidden rounded-xl border border-clay-hairline bg-clay-card">
        <div ref={box} className="h-[58vh] min-h-[340px] w-full md:h-[62vh]" />
        {!ready && !failed && <Loader2 className="pointer-events-none absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 animate-spin text-clay-muted" aria-label="Loading the map" />}
        {failed && <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-clay-muted">This browser can’t draw the map. The list has every account.</p>}

        {placing && (
          <div role="status" className="absolute inset-x-3 top-3 mr-11 rounded-xl border border-clay-hairline bg-white p-3 shadow-lg dark:bg-clay-card md:mr-0 md:w-80">
            <p className="text-sm font-medium text-clay-ink">{placing.at ? `Is ${placing.company.name} here?` : `Tap the map where ${placing.company.name} is.`}</p>
            {saveError && <p role="alert" className="mt-1 text-xs text-clay-error">{saveError}</p>}
            <div className="mt-2 flex gap-2">
              {placing.at && (
                <button type="button" onClick={savePlace} disabled={saving} className="rounded-lg bg-clay-ink px-3 py-1.5 text-xs font-medium text-clay-canvas disabled:opacity-60">
                  {saving ? 'Saving…' : 'Save this place'}
                </button>
              )}
              <button type="button" onClick={() => setPlacing(null)} className="rounded-lg border border-clay-hairline px-3 py-1.5 text-xs font-medium text-clay-ink">Cancel</button>
            </div>
          </div>
        )}

        {(account || area) && !placing && (
          <div className="absolute inset-x-3 bottom-8 max-h-[55%] overflow-y-auto rounded-xl border border-clay-hairline bg-white p-3 shadow-lg dark:bg-clay-card md:right-auto md:w-80">
            <button type="button" aria-label="Close" onClick={() => setSelection(null)} className="absolute right-2 top-2 rounded-md p-1.5 text-clay-muted hover:text-clay-ink"><X className="h-4 w-4" aria-hidden="true" /></button>
            {account && (
              <>
                <div className="flex items-center gap-2.5 pr-7">
                  <CompanyLogo src={account.company.logo_url} name={account.company.name} id={account.company.id} size={36} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-clay-ink">{account.company.name}</p>
                    <p className="truncate text-xs text-clay-muted">{account.company.what_they_make?.trim() || account.company.industry?.trim() || (kindOf(account.company) === 'customer' ? 'Customer' : 'Prospect')}</p>
                  </div>
                </div>
                <div className="mt-2.5 flex gap-2">
                  <button type="button" onClick={() => onOpen(account.company.id)} className="rounded-lg bg-clay-ink px-3 py-1.5 text-xs font-medium text-clay-canvas">Open account</button>
                  <button type="button" onClick={() => startPlacing(account.company, account.at)} className="rounded-lg border border-clay-hairline px-3 py-1.5 text-xs font-medium text-clay-ink">Move pin</button>
                </div>
                {close.length > 0 && (
                  <div className="mt-3 border-t border-clay-hairline pt-2">
                    <p className="text-xs text-clay-muted">Within 1 km, straight line</p>
                    <ul>
                      {close.slice(0, 6).map(({ company, metres }) => (
                        <li key={company.id}>
                          <button type="button" onClick={() => { setSelection({ kind: 'account', id: company.id }); const next = groups.exact.find((e) => e.company.id === company.id); if (next) goTo(next.at, 15); }} className="flex w-full items-center justify-between gap-3 py-1.5 text-left text-sm text-clay-ink">
                            <span className="truncate">{company.name}</span>
                            <span className="shrink-0 text-xs text-clay-muted">{distanceLabel(metres)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
            {area && (
              <>
                <p className="pr-7 text-sm font-semibold text-clay-ink">{area.area.label}</p>
                <p className="text-xs text-clay-muted">The address names the area, not the door.</p>
                <ul className="mt-1 divide-y divide-clay-hairline">
                  {area.companies.map((company) => <PlaceRow key={company.id} company={company} note={company.address ?? ''} onOpen={onOpen} onSetPin={() => startPlacing(company, area.area)} />)}
                </ul>
              </>
            )}
          </div>
        )}
      </div>

      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-clay-muted" aria-label="What the pins mean">
        <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: INK[theme].customer }} aria-hidden="true" />Customer</li>
        <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: INK[theme].prospect }} aria-hidden="true" />Prospect</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2" style={{ borderColor: INK[theme].area }} aria-hidden="true" />Somewhere in this area</li>
        <li className="ml-auto">{groups.exact.length} pinned · {inAreas} by area</li>
      </ul>

      {groups.unplaced.length > 0 && (
        <details className="mt-3 rounded-xl border border-clay-hairline bg-white px-3 dark:bg-clay-card">
          <summary className="flex cursor-pointer list-none items-center gap-2 py-2.5 text-sm font-medium text-clay-ink">
            <MapPin className="h-4 w-4 text-clay-muted" aria-hidden="true" />
            Not on the map yet ({groups.unplaced.length})
          </summary>
          <ul className="divide-y divide-clay-hairline pb-1">
            {groups.unplaced.map((company) => <PlaceRow key={company.id} company={company} note={company.what_they_make?.trim() || company.industry?.trim() || ''} onOpen={onOpen} onSetPin={() => startPlacing(company)} />)}
          </ul>
        </details>
      )}
    </section>
  );
}
