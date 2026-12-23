import { describe, expect, it } from 'vitest';
import { buildIndexReport, buildSearchReport, coverageReason, describePage, isStale, type SeoSnapshot } from './seo';

// Made-up site and pages.
const SITE = 'https://shop.example';
const PASS = { verdict: 'PASS', coverage: 'Submitted and indexed' };
const UNKNOWN = { verdict: 'NEUTRAL', coverage: 'URL is unknown to Google' };
const page = (path: string, state: { verdict: string; coverage: string }, over = {}) => ({ url: `${SITE}${path}`, ...state, ...over });

const snapshot = (kind: SeoSnapshot['kind'], day: string, payload: unknown, start = day): SeoSnapshot => ({
  property: 'sc-domain:shop.example', kind, period_start: start, period_end: day, payload, fetched_at: `${day}T02:30:00Z`,
});

describe('describePage', () => {
  it.each([
    ['/', 'home', 'Home page'],
    ['/th', 'home', 'Home page'],
    ['/products/salted-dairy-free-butter', 'product', 'Salted dairy-free butter'],
    ['/th/products/plant-based-milk-240g', 'product', 'Plant-based milk 240g'],
    ['/blogs/wtb-episodes/wtb-episode-3-nori-toast-%E2%9C%A8', 'recipe', 'Recipe: nori toast'],
    ['/blogs/news/we-moved', 'article', 'We moved'],
    ['/blogs/news', 'page', 'News blog'],
    ['/collections/unsalted-butter', 'collection', 'Unsalted butter collection'],
    ['/pages/homepage', 'page', 'Old home page'],
    ['/pages/store-locator', 'page', 'Store locator'],
  ])('names %s', (path, kind, label) => {
    expect(describePage(new URL(SITE + path))).toEqual({ kind, label });
  });
});

describe('buildIndexReport', () => {
  it('counts pages in Google and puts products and recipes first', () => {
    const report = buildIndexReport([
      snapshot('index', '2026-12-23', {
        pages: [
          page('/', PASS),
          page('/pages/cafe-one', UNKNOWN),
          page('/blogs/wtb-episodes/wtb-episode-3-nori-toast', UNKNOWN),
          page('/products/salted-butter', UNKNOWN, { link: 'https://search.google.com/search-console/inspect?resource_id=x&id=abc' }),
          page('/th/products/salted-butter', PASS),
        ],
      }),
    ])!;
    expect(report).toMatchObject({ site: 'shop.example', checkedOn: '2026-12-23', inGoogle: 2, total: 5, change: null });
    expect(report.fixFirst.map(p => [p.label, p.reason])).toEqual([
      ['Salted butter, English', 'Google hasn’t found this page. The Thai page is in.'],
      ['Recipe: nori toast', 'Google hasn’t found this page.'],
    ]);
    expect(report.fixFirst[0].link).toBe('https://search.google.com/search-console/inspect?resource_id=x&id=abc');
    expect(report.others.map(p => p.label)).toEqual(['Cafe one']);
  });

  it('compares with the check before', () => {
    const report = buildIndexReport([
      snapshot('index', '2026-12-21', { pages: [page('/', PASS), page('/pages/a', UNKNOWN), page('/pages/b', UNKNOWN)] }),
      snapshot('index', '2026-12-28', { pages: [page('/', PASS), page('/pages/a', PASS), page('/pages/b', PASS)] }),
    ])!;
    expect(report.change).toEqual({ by: 2, since: '2026-12-21' });
  });

  it('links only to Google Search Console, and skips rows it cannot read', () => {
    const report = buildIndexReport([
      snapshot('index', '2026-12-23', {
        pages: [
          page('/products/a', UNKNOWN, { link: 'https://evil.example/search-console/inspect' }),
          page('/products/a/', UNKNOWN),
          { url: 'javascript:alert(1)', ...PASS },
          { url: `${SITE}/pages/no-verdict` },
          null,
          'text',
        ],
      }),
    ])!;
    expect(report.total).toBe(1);
    expect(report.fixFirst[0].link).toBe('https://search.google.com/search-console?resource_id=sc-domain%3Ashop.example');
  });

  it('has nothing to show without a readable check', () => {
    expect(buildIndexReport([])).toBeNull();
    expect(buildIndexReport([snapshot('index', '2026-12-23', null)])).toBeNull();
    expect(buildIndexReport([snapshot('index', '2026-12-23', { pages: 'soon' })])).toBeNull();
  });
});

describe('coverageReason', () => {
  it.each([
    ['Discovered - currently not indexed', 'Google knows the address but hasn’t read the page yet.'],
    ['Crawled - currently not indexed', 'Google read this page and left it out.'],
    ['Page with redirect', 'This address sends visitors to another page.'],
    ['Excluded by ‘noindex’ tag', 'The page tells Google to leave it out.'],
    ['Duplicate without user-selected canonical', 'Google shows a matching page instead.'],
    ['Something new', 'Google says: Something new.'],
    ['', 'Google gave no reason.'],
  ])('%s', (coverage, reason) => expect(coverageReason(coverage)).toBe(reason));
});

describe('buildSearchReport', () => {
  it('waits when Google gave no days, which is not zero visitors', () => {
    const report = buildSearchReport([snapshot('search', '2026-12-20', { days: [], queries: [], pages: [] }, '2026-11-23')])!;
    expect(report).toEqual({ from: '2026-11-23', to: '2026-12-20', totals: null, queries: [], pages: [] });
    expect(buildSearchReport([])).toBeNull();
  });

  it('adds up the days, weighing the place by how often the site was shown', () => {
    const report = buildSearchReport([
      snapshot('search', '2026-12-20', {
        days: [
          { date: '2026-12-19', clicks: 1, impressions: 10, position: 20 },
          { date: '2026-12-20', clicks: 3, impressions: 30, position: 4 },
          { date: '2026-12-18', clicks: 0, impressions: 0, position: 0 },
        ],
        queries: [
          { query: 'vegan butter', clicks: 1, impressions: 25, position: 8.2 },
          { query: 'dairy free butter', clicks: 3, impressions: 12, position: 3 },
          { query: '', clicks: 9, impressions: 9, position: 1 },
          { query: 'broken', clicks: 'many', impressions: 9, position: 1 },
        ],
        pages: [{ url: `${SITE}/th/products/salted-butter`, clicks: 2, impressions: 20, position: 5 }],
      }, '2026-11-23'),
    ])!;
    expect(report.totals).toEqual({ clicks: 4, impressions: 40, position: 8 });
    expect(report.queries.map(q => q.label)).toEqual(['dairy free butter', 'vegan butter']);
    expect(report.pages).toEqual([{ label: 'Salted butter, Thai', clicks: 2, impressions: 20, position: 5 }]);
  });
});

it('calls a check stale once a Monday has been missed', () => {
  expect(isStale('2026-12-21', '2026-12-28')).toBe(false);
  expect(isStale('2026-12-21', '2027-01-01')).toBe(true);
});
