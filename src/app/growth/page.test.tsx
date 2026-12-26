import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import type { Company, Deal } from '@/types/crm';
import type { GrowthItem } from '@/utils/growth';

const crm = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('@/components/CrmProvider', () => ({ useCrm: () => crm.value }));
const toast = vi.hoisted(() => ({ addToast: vi.fn() }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => toast }));
vi.mock('@/components/CompanyLogo', () => ({ default: () => null }));
vi.mock('@/components/blob', () => ({ Blob: () => null }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: ComponentProps<'a'>) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('@/utils/useBusinessDateKey', () => ({ useBusinessDateKey: () => '2026-11-08' }));
vi.mock('@/lib/sales', () => ({
  getSalesByMonth: async () => [
    { month: '2026-08-01', amount: 20000, orders: 9, buyers: 6 },
    { month: '2026-09-01', amount: 24750, orders: 10, buyers: 7 },
    { month: '2026-10-01', amount: 30000, orders: 12, buyers: 8 },
  ],
  getCustomerRhythms: async () => [
    { customer_id: 'hl', name_en: 'Healthy Lux', name_th: null, crm_company_id: null, order_count: 20, first_order: '2025-01-01', last_order: '2026-11-01', median_gap_days: 14, median_value: 2000 },
  ],
  getSalesByCompany: async () => new Map([['meta-co', 5200]]),
}));

const item = (over: Partial<GrowthItem>): GrowthItem => ({
  id: over.name ?? 'x', track: 'funding', name: 'x', kind: 'government', offer: null, stage: 5, status: 'open',
  next_step: null, next_date: null, waiting_since: null, url: null, note: null,
  created_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', deleted_at: null, ...over,
});

const db = vi.hoisted(() => ({
  items: [] as GrowthItem[],
  getGrowthItems: vi.fn(),
  createGrowthItem: vi.fn(async () => ({})),
  updateGrowthItem: vi.fn(async () => ({})),
  addGrowthUpdate: vi.fn(async () => {}),
  archiveGrowthItem: vi.fn(async () => {}),
  restoreGrowthItem: vi.fn(async () => {}),
  getGrowthUpdates: vi.fn(async () => []),
}));
vi.mock('@/lib/growth', () => ({
  getGrowthItems: async () => db.items,
  createGrowthItem: db.createGrowthItem,
  updateGrowthItem: db.updateGrowthItem,
  addGrowthUpdate: db.addGrowthUpdate,
  archiveGrowthItem: db.archiveGrowthItem,
  restoreGrowthItem: db.restoreGrowthItem,
  getGrowthUpdates: db.getGrowthUpdates,
}));

const socialRows = vi.hoisted(() => ({ rows: [] as unknown[] }));
vi.mock('@/lib/social', () => ({ getSocialSnapshots: async () => socialRows.rows }));

const seoRows = vi.hoisted(() => ({ rows: [] as unknown[], fail: false }));
vi.mock('@/lib/seo', () => ({
  getSeoSnapshots: async () => {
    if (seoRows.fail) throw new Error('offline');
    return seoRows.rows;
  },
}));

import GrowthPage from './page';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  socialRows.rows = [];
  seoRows.rows = [];
  seoRows.fail = false;
});

const companies = [
  { id: 'meta-co', name: 'Bakery A', status: 'prospect', created_at: '2026-10-01T00:00:00Z', acquisition_source: 'meta_ad', acquisition_campaign: 'Bangkok bakeries' },
  { id: 'out-co', name: 'Cafe B', status: 'prospect', created_at: '2026-10-02T00:00:00Z', acquisition_source: 'outbound', acquisition_campaign: null },
  { id: 'none-co', name: 'Cafe C', status: 'prospect', created_at: '2026-10-03T00:00:00Z', acquisition_source: null, acquisition_campaign: null },
] as unknown as Company[];
const deals = [{ id: 'd1', company_id: 'meta-co', stage: 'closed_won', contact_ids: [] }] as unknown as Deal[];
crm.value = { companies, deals, contacts: [], meetings: [] };

function seed() {
  db.items = [
    item({ name: 'DIPROM (กสอ.)' }),
    item({ name: 'NIA (สนช.)', next_step: 'Progress report', next_date: '2026-11-14' }),
    item({ name: 'OSMEP (สสว.)' }),
    item({ name: 'Big Idea Ventures', kind: 'accelerator', stage: 1, offer: 'Equity', url: 'https://bigideaventures.com', note: '2026 call was pet food only' }),
    item({ name: 'Better Bite Ventures', kind: 'investor', stage: 3, next_step: 'Nudge', next_date: '2026-11-11', waiting_since: '2026-11-04' }),
  ];
}

describe('Growth page', () => {
  it('shows what is coming up, the traction numbers and the text for applications', async () => {
    seed();
    render(<GrowthPage />);

    expect(screen.getByRole('heading', { name: 'Growth' })).toBeTruthy();
    const comingUp = screen.getByRole('region', { name: /Coming up/ });
    await waitFor(() => expect(within(comingUp).getAllByTestId('growth-row')).toHaveLength(2));
    // Soonest first: the nudge (Wed 11) before the NIA report (Sat 14).
    const rows = within(comingUp).getAllByTestId('growth-row').map(r => r.textContent);
    expect(rows[0]).toContain('Better Bite Ventures');
    expect(rows[0]).toContain('Sent Wed 4 Nov · Nudge · Wed 11 Nov');
    expect(rows[1]).toContain('in 6 days');
    expect(rows[1]).toContain('Progress report · Sat 14 Nov');

    const traction = screen.getByRole('region', { name: 'Traction' });
    await waitFor(() => expect(traction.textContent).toContain('฿24,750'));
    expect(traction.textContent).toContain('DIPROM · NIA · OSMEP');
    expect(screen.getByTestId('application-text').textContent).toContain('We are supported by DIPROM, NIA and OSMEP.');
    fireEvent.click(within(traction).getByRole('button', { name: 'TH' }));
    expect(screen.getByTestId('application-text').textContent).toContain('ได้รับการสนับสนุนจาก DIPROM (กสอ.) NIA (สนช.) และ OSMEP (สสว.)');
  });

  it('celebrates a row that reaches a further milestone', async () => {
    seed();
    render(<GrowthPage />);
    await screen.findByRole('img', { name: 'Milestone 1 of 5: watching' });
    // Something else saved meanwhile: Big Idea Ventures moved on to applying. The next reload shows it.
    db.items = db.items.map(i => (i.name === 'Big Idea Ventures' ? { ...i, stage: 2 } : i));
    fireEvent.click(screen.getByRole('button', { name: 'Mark done: Progress report' }));
    await waitFor(() => expect(toast.addToast).toHaveBeenCalledWith('Big Idea Ventures: applying'));
    expect(screen.getAllByRole('img', { name: 'Milestone 2 of 5: applying' }).length).toBeGreaterThan(0);
  });

  it('groups Funding by stage, has no PR tab, and switches to Social', async () => {
    seed();
    render(<GrowthPage />);

    await waitFor(() => expect(screen.getByRole('heading', { name: /In a program · 3/ })).toBeTruthy());
    expect(screen.getByRole('heading', { name: /Watching · 1/ })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Milestone 1 of 5: watching' })).toBeTruthy();
    // The summary counts open funding rows at each milestone; "in program" is the gold one.
    const milestones = screen.getByRole('region', { name: 'Funding milestones' });
    expect(within(milestones).getAllByRole('listitem').map(li => li.getAttribute('aria-label'))).toEqual(['watching: 1', 'applying: 0', 'submitted: 1', 'pitching: 0', 'in program: 3']);
    expect(screen.getByRole('link', { name: 'Open Big Idea Ventures site' }).getAttribute('href')).toBe('https://bigideaventures.com');

    expect(screen.getByRole('heading', { name: /Submitted · 1/ })).toBeTruthy();
    expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual(['Due soon2', 'Waiting on them1', 'Later0', 'Funding5', 'Social', 'SEO', 'What works']);

    fireEvent.click(screen.getByRole('tab', { name: 'Social' }));
    const channels = screen.getByRole('region', { name: 'Where buyers came from' });
    expect(within(channels).getByRole('img', { name: 'Meta ads: 1 lead, 1 won, ฿0' })).toBeTruthy();
    await waitFor(() => expect(within(channels).getByRole('img', { name: 'Meta ads: 1 lead, 1 won, ฿5,200' })).toBeTruthy());
    expect(channels.textContent).toContain('Your outreach');
    expect(channels.textContent).toContain('1 account has no source recorded.');
    expect(screen.getByRole('region', { name: 'Campaigns' }).textContent).toContain('1 lead · 1 won · ฿5,200');
  });

  it("shows each channel's week from Metricool on the Social tab", async () => {
    seed();
    const snap = (network: string, period_start: string, period_end: string, over: Record<string, number | null>) => ({
      network, period_start, period_end, followers: null, followers_change: null, reach: null, views: null,
      interactions: null, posts: null, fetched_at: '2026-11-09T02:00:00Z', ...over,
    });
    socialRows.rows = [
      snap('instagram', '2026-10-26', '2026-11-01', { followers: 2054, followers_change: 20 }),
      snap('instagram', '2026-11-02', '2026-11-08', { followers: 2140, followers_change: 86, reach: 12400, views: 30100, interactions: 820, posts: 6 }),
      snap('googleBusinessProfile', '2026-11-02', '2026-11-08', { views: 420, interactions: 31, posts: 1 }),
      snap('facebook', '2026-11-02', '2026-11-08', { followers: 830, followers_change: 0, views: 2, interactions: 0, posts: 0 }),
    ];
    render(<GrowthPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Social' }));

    const card = screen.getByRole('region', { name: 'Channel growth' });
    await waitFor(() => expect(within(card).getAllByTestId('channel-row')).toHaveLength(3));
    expect(card.textContent).toContain('Week of 2–8 Nov · from Metricool');
    const [ig, fb, gbp] = within(card).getAllByTestId('channel-row');
    expect(ig.textContent).toContain('Instagram2,140 followers+86 this week');
    expect(ig.textContent).toContain('12.4k reached · 30.1k views · 820 interactions · 6 posts');
    expect(within(ig).getByRole('img', { name: 'Instagram followers over the last 2 weeks' })).toBeTruthy();
    expect(gbp.textContent).toContain('Google Business420 views this week');
    // No movement, no chip.
    expect(fb.textContent).toContain('Facebook830 followers2 views · 0 interactions · 0 posts');
    expect(fb.textContent).not.toContain('this week');
  });

  it('asks to link channels in Metricool when none have arrived', async () => {
    seed();
    render(<GrowthPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Social' }));

    const card = screen.getByRole('region', { name: 'Channel growth' });
    const link = await within(card).findByRole('link', { name: /Open Metricool connections/ });
    expect(link.getAttribute('href')).toBe('https://app.metricool.com/brands/connections?blogId=7936170');
    expect(card.textContent).toContain('their numbers arrive here every Monday');
  });

  const openSeo = () => {
    seed();
    render(<GrowthPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'SEO' }));
  };
  const seoRow = (kind: string, period_start: string, period_end: string, payload: unknown) => ({
    property: 'sc-domain:shop.example', kind, period_start, period_end, payload, fetched_at: '2026-11-02T02:30:00Z',
  });
  const noNumbers = seoRow('search', '2026-10-03', '2026-10-30', { days: [], queries: [], pages: [] });

  it('shows which pages Google has and what to fix first on the SEO tab', async () => {
    const google = (path: string, found: boolean) => ({
      url: `https://shop.example${path}`,
      verdict: found ? 'PASS' : 'NEUTRAL',
      coverage: found ? 'Submitted and indexed' : 'URL is unknown to Google',
    });
    seoRows.rows = [
      seoRow('index', '2026-11-02', '2026-11-02', {
        pages: [google('/', true), google('/products/salted-butter', false), google('/th/products/salted-butter', true), google('/pages/cafe-one', false)],
      }),
      noNumbers,
    ];
    openSeo();

    const pages = await screen.findByRole('region', { name: 'Pages in Google' });
    expect(within(pages).getByRole('img', { name: '2 of 4 pages in Google' })).toBeTruthy();
    expect(pages.textContent).toContain('shop.example, checked 2 Nov');
    const rows = within(pages).getAllByTestId('seo-page-row');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('Salted butter, EnglishGoogle hasn’t found this page. The Thai page is in.');
    expect(within(rows[0]).getByRole('link', { name: 'Open Salted butter, English in Google' }).getAttribute('href')).toMatch(/^https:\/\/search\.google\.com\/search-console/);
    expect(pages.textContent).toContain('1 more not in Google: Cafe one.');
    expect(pages.textContent).not.toContain('out of date');

    // No numbers yet is a wait, never a zero.
    const searches = screen.getByRole('region', { name: 'What people search' });
    expect(within(searches).getAllByRole('definition').map(d => d.textContent)).toEqual(['–', '–', '–']);
    expect(searches.textContent).toContain('Waiting for Google’s first numbers.');
    // Funding's own list isn't on this tab.
    expect(screen.queryByRole('region', { name: 'Funding milestones' })).toBeNull();
  });

  it('shows searches once Google has numbers, and says when the check is old', async () => {
    seoRows.rows = [
      seoRow('index', '2026-10-19', '2026-10-19', { pages: [{ url: 'https://shop.example/', verdict: 'PASS', coverage: 'Submitted and indexed' }] }),
      seoRow('search', '2026-10-03', '2026-10-30', {
        days: [{ date: '2026-10-30', clicks: 12, impressions: 480, position: 9.4 }],
        queries: [{ query: 'vegan butter bangkok', clicks: 1, impressions: 40, position: 6 }],
        pages: [],
      }),
    ];
    openSeo();

    const searches = await screen.findByRole('region', { name: 'What people search' });
    expect(within(searches).getAllByRole('definition').map(d => d.textContent)).toEqual(['12', '480', '9.4']);
    expect(searches.textContent).toContain('3–30 Oct · from Google Search Console');
    expect(searches.textContent).toContain('vegan butter bangkok1 click · shown 40 times · place 6.0');
    const pages = screen.getByRole('region', { name: 'Pages in Google' });
    expect(pages.textContent).toContain('Google has every page checked.');
    expect(pages.textContent).toContain('The Monday check hasn’t run since 19 Oct');
  });

  it('says when SEO has no check yet or didn’t load', async () => {
    openSeo();
    expect((await screen.findByRole('region', { name: 'Pages in Google' })).textContent).toContain('No check yet. It runs every Monday morning.');
    cleanup();
    seoRows.fail = true;
    openSeo();
    await waitFor(() => expect(screen.getByRole('region', { name: 'SEO' }).textContent).toBe('SEO numbers didn’t load.'));
  });

  it('marks a due step done by logging it and clearing it', async () => {
    seed();
    render(<GrowthPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Mark done: Progress report' }));
    await waitFor(() => expect(db.updateGrowthItem).toHaveBeenCalledWith('NIA (สนช.)', { next_step: null, next_date: null }));
    expect(db.addGrowthUpdate).toHaveBeenCalledWith({ item_id: 'NIA (สนช.)', happened_on: '2026-11-08', note: 'Done: Progress report' });
    expect(toast.addToast).toHaveBeenCalledWith('Done: Progress report');
  });

  it('adds a row on the open tab', async () => {
    db.items = [];
    render(<GrowthPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add the first one' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Name *'), { target: { value: 'Future Fit Asia Award' } });
    fireEvent.change(within(dialog).getByLabelText('What it is'), { target: { value: 'award' } });
    fireEvent.change(within(dialog).getByLabelText('Website'), { target: { value: 'futurefitasia.com' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(db.createGrowthItem).toHaveBeenCalledWith({
      track: 'funding', name: 'Future Fit Asia Award', kind: 'award', offer: null, stage: 1,
      next_step: null, next_date: null, url: 'https://futurefitasia.com', note: null,
    }));
  });

  it('logs an update with a new next step and a wait on them', async () => {
    seed();
    render(<GrowthPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Log update for Big Idea Ventures' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('What happened'), { target: { value: 'Emailed about a food cohort' } });
    fireEvent.change(within(dialog).getByLabelText('Next step'), { target: { value: 'Nudge' } });
    fireEvent.change(within(dialog).getByLabelText('By'), { target: { value: '2026-11-17' } });
    fireEvent.click(within(dialog).getByLabelText('Sent, waiting on them'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(db.updateGrowthItem).toHaveBeenCalledWith('Big Idea Ventures', {
      stage: 1, next_step: 'Nudge', next_date: '2026-11-17', waiting_since: '2026-11-08',
    }));
    expect(db.addGrowthUpdate).toHaveBeenCalledWith({ item_id: 'Big Idea Ventures', happened_on: '2026-11-08', note: 'Emailed about a food cohort' });
  });

  it('shows what works: who answers, by tries and by kind of buyer', async () => {
    seed();
    const touch = (id: string, company: string, date: string, over = {}) => ({ id, company_id: company, deal_id: null, date, type: 'dm', direction: 'outbound', outcome: null, description: '', summary: null, created_at: date, ...over });
    crm.value = {
      ...crm.value, deals: [], contacts: [], accountEvents: [],
      companies: [{ id: 'oven', name: 'Little Oven', status: 'prospect', industry: 'Bakery', tags: [] }, { id: 'rye', name: 'Rice & Rye', status: 'prospect', industry: 'Restaurant', tags: [] }],
      meetings: [touch('1', 'oven', '2026-09-01'), touch('2', 'oven', '2026-09-03'), touch('3', 'oven', '2026-09-04', { direction: 'inbound' }), touch('4', 'rye', '2026-09-01')],
    };
    render(<GrowthPage />);
    fireEvent.click(screen.getByRole('tab', { name: 'What works' }));
    expect(await screen.findByText('2 leads you wrote to first')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Try again' }).getAttribute('href')).toBe('/deals?again=1');
    const rows = () => screen.getAllByTestId('works-row').map(r => r.getAttribute('aria-label'));
    expect(rows()).toEqual(['1 try: 0 interested, 0 no, 1 quiet', '2 tries: 1 interested, 0 no, 0 quiet']);
    fireEvent.click(screen.getByRole('button', { name: 'By kind of buyer' }));
    expect(rows()).toEqual(['Bakery and dessert: 1 interested, 0 no, 0 quiet', 'Restaurant and cafe: 0 interested, 0 no, 1 quiet']);
  });
});
