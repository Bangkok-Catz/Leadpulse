// ─── SEO tab: which pages Google has, and what people search ───
// Pure. Rows come from seo_snapshots (supabase/migrations/20261223120000_seo_snapshots.sql),
// written every Monday by a Claude task that reads Google Search Console through OpenSEO;
// loading is in lib/seo.ts. Payloads are outside data, so everything is checked here.

export interface SeoSnapshot {
  property: string;
  kind: 'index' | 'search';
  period_start: string;
  period_end: string;
  payload: unknown;
  fetched_at: string;
}

/** Page kinds in the order they matter for sales: what to fix first. */
const KIND_ORDER = ['home', 'product', 'recipe', 'article', 'collection', 'page'] as const;
type PageKind = (typeof KIND_ORDER)[number];

export interface SeoPage {
  url: string;
  label: string;
  kind: PageKind;
  inGoogle: boolean;
  /** why it isn't in Google, in plain words; null when it is */
  reason: string | null;
  /** the page's own Search Console screen, or the site's when there is none */
  link: string;
}

export interface IndexReport {
  site: string;
  checkedOn: string;
  inGoogle: number;
  total: number;
  /** home, products and recipes Google doesn't have, most important first */
  fixFirst: SeoPage[];
  /** the other pages Google doesn't have */
  others: SeoPage[];
  /** pages in Google now minus at the check before; null without an earlier check */
  change: { by: number; since: string } | null;
}

export interface SearchRow {
  label: string;
  clicks: number;
  impressions: number;
  position: number | null;
}

export interface SearchReport {
  from: string;
  to: string;
  /** null when Google gave no numbers for the period, which is not the same as zero visitors */
  totals: { clicks: number; impressions: number; position: number | null } | null;
  queries: SearchRow[];
  pages: SearchRow[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (payload: unknown, key: string): Record<string, unknown>[] => {
  const value = isRecord(payload) ? payload[key] : null;
  return Array.isArray(value) ? value.filter(isRecord) : [];
};
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

function webAddress(v: unknown): URL | null {
  try {
    const url = new URL(text(v));
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** "salted-dairy-free-butter" → "Salted dairy-free butter" */
function words(slug: string): string {
  let plain = slug;
  try { plain = decodeURIComponent(slug); } catch { /* keep it as it is */ }
  const spaced = plain
    .replace(/[-_]+/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N} ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b(dairy|gluten|sugar) free\b/gi, '$1-free')
    .replace(/\bplant based\b/gi, 'plant-based');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const isThai = (path: string) => path === '/th' || path.startsWith('/th/');
const englishPath = (path: string) => (isThai(path) ? path.slice(3) || '/' : path);
const cleanPath = (url: URL) => url.pathname.replace(/\/+$/, '') || '/';

/** What kind of page an address is, and what to call it. */
export function describePage(url: URL): { kind: PageKind; label: string } {
  const [section, slug, article] = englishPath(cleanPath(url)).split('/').filter(Boolean);
  if (!section) return { kind: 'home', label: 'Home page' };
  if (section === 'products' && slug) return { kind: 'product', label: words(slug) };
  if (section === 'blogs' && article) {
    const episode = article.match(/^wtb-episode-\d+-(.+)$/);
    if (!episode) return { kind: 'article', label: words(article) };
    const name = words(episode[1]);
    return { kind: 'recipe', label: `Recipe: ${name.charAt(0).toLowerCase()}${name.slice(1)}` };
  }
  if (section === 'blogs' && slug) return { kind: 'page', label: `${words(slug)} blog` };
  if (section === 'collections' && slug) return { kind: 'collection', label: `${words(slug)} collection` };
  // The shop's first home page, still in its sitemap; not the page visitors land on.
  if (section === 'pages' && slug === 'homepage') return { kind: 'page', label: 'Old home page' };
  return { kind: 'page', label: words(slug ?? section) };
}

/** Google's coverage wording, in plain words. Unknown wording is shown as Google wrote it. */
export function coverageReason(coverage: string): string {
  const c = coverage.toLowerCase();
  if (c.includes('unknown to google')) return 'Google hasn’t found this page.';
  if (c.startsWith('discovered')) return 'Google knows the address but hasn’t read the page yet.';
  if (c.startsWith('crawled')) return 'Google read this page and left it out.';
  if (c.includes('noindex')) return 'The page tells Google to leave it out.';
  if (c.includes('robots.txt')) return 'The site stops Google from reading this page.';
  if (c.includes('redirect')) return 'This address sends visitors to another page.';
  if (c.includes('404')) return 'Google found no page at this address.';
  if (c.includes('server error')) return 'The page failed when Google tried to read it.';
  if (c.startsWith('duplicate') || c.startsWith('alternate')) return 'Google shows a matching page instead.';
  return coverage ? `Google says: ${coverage}.` : 'Google gave no reason.';
}

const propertyLink = (property: string) => `https://search.google.com/search-console?resource_id=${encodeURIComponent(property)}`;

/** Only Google's own Search Console is linked, whatever the row says. */
function inspectLink(v: unknown, property: string): string {
  const url = webAddress(v);
  return url && url.host === 'search.google.com' && url.pathname.startsWith('/search-console/') ? url.href : propertyLink(property);
}

function indexPages(snapshot: SeoSnapshot): SeoPage[] {
  const rows = new Map<string, { url: URL; path: string; row: Record<string, unknown> }>();
  for (const row of list(snapshot.payload, 'pages')) {
    const url = webAddress(row.url);
    if (url && text(row.verdict)) rows.set(cleanPath(url), { url, path: cleanPath(url), row });
  }
  const inGoogle = (row: Record<string, unknown>) => text(row.verdict).toUpperCase() === 'PASS';
  return [...rows.values()].map(({ url, path, row }) => {
    const thai = isThai(path);
    const english = englishPath(path);
    const twin = rows.get(thai ? english : english === '/' ? '/th' : `/th${english}`);
    const { kind, label } = describePage(url);
    const found = inGoogle(row);
    const twinNote = !found && twin && inGoogle(twin.row) ? ` The ${thai ? 'English' : 'Thai'} page is in.` : '';
    return {
      url: url.href,
      label: thai ? `${label}, Thai` : twin ? `${label}, English` : label,
      kind,
      inGoogle: found,
      reason: found ? null : coverageReason(text(row.coverage)) + twinNote,
      link: inspectLink(row.link, snapshot.property),
    };
  });
}

const newestFirst = (rows: readonly SeoSnapshot[], kind: SeoSnapshot['kind']) =>
  rows.filter(r => r.kind === kind).sort((a, b) => b.period_end.localeCompare(a.period_end));

/** The latest check of which pages are in Google; null when there is none that can be read. */
export function buildIndexReport(rows: readonly SeoSnapshot[]): IndexReport | null {
  const [latest, before] = newestFirst(rows, 'index');
  if (!latest) return null;
  const pages = indexPages(latest);
  if (pages.length === 0) return null;
  const missing = pages
    .filter(p => !p.inGoogle)
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.label.localeCompare(b.label));
  const first = (p: SeoPage) => p.kind === 'home' || p.kind === 'product' || p.kind === 'recipe';
  const inGoogle = pages.length - missing.length;
  const earlier = before && before.property === latest.property ? indexPages(before) : [];
  return {
    site: latest.property.replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').replace(/\/$/, ''),
    checkedOn: latest.period_end,
    inGoogle,
    total: pages.length,
    fixFirst: missing.filter(first),
    others: missing.filter(p => !first(p)),
    change: earlier.length > 0 ? { by: inGoogle - earlier.filter(p => p.inGoogle).length, since: before.period_end } : null,
  };
}

function searchRows(payload: unknown, key: 'queries' | 'pages', max = 5): SearchRow[] {
  return list(payload, key)
    .flatMap((row): SearchRow[] => {
      const url = key === 'pages' ? webAddress(row.url) : null;
      const path = url ? cleanPath(url) : '';
      const label = key === 'queries' ? text(row.query) : url ? `${describePage(url).label}${isThai(path) ? ', Thai' : ''}` : '';
      const clicks = count(row.clicks);
      const impressions = count(row.impressions);
      return label && clicks !== null && impressions !== null ? [{ label, clicks, impressions, position: count(row.position) }] : [];
    })
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions)
    .slice(0, max);
}

/** The latest 28 days of Google search; totals are added up from the days. */
export function buildSearchReport(rows: readonly SeoSnapshot[]): SearchReport | null {
  const [latest] = newestFirst(rows, 'search');
  if (!latest) return null;
  let clicks = 0;
  let impressions = 0;
  let placed = 0;
  let placeSum = 0;
  const days = list(latest.payload, 'days');
  for (const day of days) {
    const shown = count(day.impressions) ?? 0;
    clicks += count(day.clicks) ?? 0;
    impressions += shown;
    // A day's average place counts as often as the site was shown that day.
    const position = count(day.position);
    if (position !== null && shown > 0) { placed += shown; placeSum += position * shown; }
  }
  return {
    from: latest.period_start,
    to: latest.period_end,
    totals: days.length === 0 ? null : { clicks, impressions, position: placed > 0 ? placeSum / placed : null },
    queries: searchRows(latest.payload, 'queries'),
    pages: searchRows(latest.payload, 'pages'),
  };
}

/** More than one Monday missed. */
export const STALE_DAYS = 10;

export function isStale(checkedOn: string, today: string): boolean {
  return (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${checkedOn}T00:00:00Z`)) / 86_400_000 > STALE_DAYS;
}

/** "23 Dec" */
export function dayMonth(key: string): string {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
