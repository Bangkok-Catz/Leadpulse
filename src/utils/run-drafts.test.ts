import { describe, expect, it } from 'vitest';
import type { Company, Contact, Deal, Meeting } from '@/types/crm';
import { buildDailyDigest } from './daily-digest';
import type { GameDigest } from './game-digest';
import type { QuestSeed } from './quests';
import { draftForStep, type RunDraft } from './run-drafts';

const TODAY = '2026-12-28';
const company = (over: Partial<Company> = {}) => ({ id: 'co-1', name: 'Test Kitchen', status: 'prospect', what_they_make: 'brownies', ...over }) as Company;
const deal = (over: Partial<Deal> = {}) => ({
  id: 'd-1', title: 'Test Kitchen · Butter', stage: 'contacted', product: 'Butter', client: 'Test Kitchen', company_id: 'co-1', contact_ids: [],
  workflow_action: 'reply', buyer_reply: null, sample_status: null, updated_at: '2026-12-01T00:00:00Z', ...over,
}) as Deal;
const sent = (over: Partial<Meeting> = {}) => ({ id: 'm-1', type: 'dm', date: '2026-12-20', deal_id: 'd-1', company_id: 'co-1', direction: 'outbound', outcome: null, ...over }) as Meeting;
const step = (source: unknown, over: Partial<QuestSeed> = {}) => ({
  key: 'deal:d-1', kind: 'late', name: 'Test Kitchen', action: 'Follow up', full: '', dealId: 'd-1', companyId: 'co-1', late: 2, points: 10, bonus: 0,
  weight: 10, held: false, tag: null, channel: null, href: null, quick: { primary: 'dm', others: [] }, source, ...over,
}) as QuestSeed;
const lead = (touches: number, lastTouch: string | null, d = deal()) => step({ type: 'lead', lead: { deal: d, company: company(), touches, lastTouch } });
const followup = (d = deal()) => step({ type: 'followup', deal: d });

const run = (seed: QuestSeed, over: { deals?: Deal[]; company?: Company; contacts?: Contact[]; meetings?: Meeting[] } = {}) => draftForStep(seed, {
  deals: over.deals ?? [deal()], companies: new Map([['co-1', over.company ?? company()]]), contacts: over.contacts ?? [], meetings: over.meetings ?? [], today: TODAY,
});
const body = (draft: RunDraft | null) => (draft && 'body' in draft ? draft.body : null);

describe('the draft under a run step', () => {
  it('writes a new lead the first message, filled in', () => {
    const draft = run(lead(0, null));
    expect(body(draft)).toContain('Hi Test Kitchen team, Pat from VG Saveur. We make dairy-free butter in Thailand. I saw your brownies');
    expect(draft).toMatchObject({ blanks: [] });
  });

  it('names what is still to fill in', () => {
    expect(run(lead(0, null), { company: company({ what_they_make: null }) })).toMatchObject({ blanks: ['[menu item]'] });
    expect(run(lead(2, '2026-12-20'))).toMatchObject({ blanks: ['[new relevant information]'] });
  });

  it('starts afresh after a month of silence', () => {
    expect(body(run(lead(2, '2026-11-01')))).toContain('I got in touch a while ago');
  });

  it('picks the nudge from the sends logged on the deal', () => {
    expect(body(run(followup(), { meetings: [sent(), sent({ id: 'm-2' }), sent({ id: 'm-3' })] }))).toContain('is it timing, price, or just not something you need?');
  });

  it('writes to the person on the deal, in their language', () => {
    const contacts = [{ id: 'c-1', name: 'Khun May', company_id: 'co-1', outreach_language: 'thai' } as Contact];
    expect(body(run(followup(deal({ contact_ids: ['c-1'] })), { contacts, meetings: [sent()] }))).toMatch(/^สวัสดีครับคุณ May/);
  });

  it('asks a customer about the next order, whatever their last deal was doing', () => {
    const seed = step({ type: 'checkin', row: { companyId: 'co-1' }, tier: 'at_risk' }, { key: 'company:co-1', dealId: null });
    expect(body(run(seed, { deals: [deal({ stage: 'closed_won', workflow_action: 'success' })] }))).toContain('Are you planning another');
  });

  it('never writes a ready message to someone who wrote back', () => {
    expect(run(step({ type: 'waiting', deal: deal() }))).toEqual({ note: 'They wrote back: answer what they said' });
    expect(run(followup(deal({ buyer_reply: 'Too expensive' })), { meetings: [sent()] })).toHaveProperty('note');
    expect(run(followup(), { meetings: [sent(), sent({ id: 'm-2', direction: 'inbound' })] })).toHaveProperty('note');
  });

  it('does not introduce Pat again on a deal already under way', () => {
    expect(run(followup())).toHaveProperty('note');
  });

  it('leaves calls, visits, samples, held steps and funding alone', () => {
    for (const primary of ['call', 'visit', 'sample'] as const) expect(run({ ...followup(), quick: { primary, others: [] } })).toBeNull();
    expect(run({ ...followup(), held: true })).toBeNull();
    expect(run({ ...followup(), quick: null })).toBeNull();
    expect(run(step({ type: 'funding' }))).toBeNull();
  });
});

describe('a message to the shop\'s own chat', () => {
  const shop = (over: Partial<Contact> = {}) => ({ id: 's-1', name: 'Test Kitchen', company_id: 'co-1', identity_quality: 'company_route', instagram: 'testkitchen', ...over }) as Contact;
  const owner = (over: Partial<Contact> = {}) => ({ id: 'c-1', name: 'Khun May', company_id: 'co-1', job_title: 'Owner', ...over }) as Contact;
  const end = "\n\nIt's used at St. Regis and Le Cordon Bleu Dusit Thani.\nhttps://vgsaveur.com/pages/wholesale";
  const thaiEnd = '\n\nตอนนี้มีใช้ที่ St. Regis และ Le Cordon Bleu Dusit Thani ครับ\nhttps://vgsaveur.com/pages/wholesale';
  const thai = company({ address: 'Bangkok' });

  it('asks who to talk to, as its only question', () => {
    expect(body(run(lead(0, null), { contacts: [shop()] }))).toBe(`Hi Test Kitchen team, Pat from VG Saveur. We make dairy-free butter in Thailand. I saw your brownies and I'd like to send you 2 free 500 g blocks to try. Can I talk to you here about ingredients, or should I speak to the chef or owner?${end}`);
    expect(body(run(lead(0, null), { contacts: [shop()], company: thai }))).toBe(`สวัสดีครับ ผมแพทจาก VG Saveur ครับ เราทำเนย dairy-free ในไทย เห็น brownies ของทางร้านแล้วอยากส่งเนยให้ลองฟรี 2 ก้อน ก้อนละ 500 กรัมครับ เรื่องวัตถุดิบ คุยในแชตนี้ได้เลยไหมครับ หรือควรคุยกับเชฟหรือเจ้าของร้านครับ${thaiEnd}`);
  });

  it('asks who looks after ingredients when nobody answered', () => {
    for (const seed of [lead(1, '2026-12-20'), lead(2, '2026-11-01')]) {
      expect(body(run(seed, { contacts: [shop()] }))).toBe(`Hi Test Kitchen team, Pat from VG Saveur. I messaged before about our dairy-free butter, but I may be asking the wrong person. Who looks after ingredients? If it's easier, just forward this to them. I'll send 2 free 500 g blocks to try.${end}`);
      expect(body(run(seed, { contacts: [shop()], company: thai }))).toBe(`สวัสดีครับ ผมแพทจาก VG Saveur ครับ ก่อนหน้านี้เคยทักมาเรื่องเนย dairy-free ครับ ผมอาจจะทักไม่ถูกคน เรื่องวัตถุดิบ ใครเป็นคนดูแลครับ ถ้าสะดวก ฝากส่งต่อข้อความนี้ได้เลยครับ ผมส่งเนยให้ลองฟรี 2 ก้อน ก้อนละ 500 กรัมครับ${thaiEnd}`);
    }
  });

  it('asks for a known owner by name instead of greeting them', () => {
    const contacts = [shop(), owner()];
    expect(body(run(lead(0, null), { contacts }))).toBe(`Hi Test Kitchen team, Pat from VG Saveur. Could you pass this on to Khun May? We make dairy-free butter in Thailand, and I'd like to send 2 free 500 g blocks to try in your brownies. If there's a better way to reach Khun May directly, please let me know.${end}`);
    expect(body(run(lead(0, null), { contacts: [shop(), owner({ name: 'คุณเมย์' })], company: thai }))).toBe(`สวัสดีครับ ผมแพทจาก VG Saveur ครับ รบกวนฝากข้อความนี้ถึงคุณเมย์ได้ไหมครับ เราทำเนย dairy-free ในไทย อยากส่งให้ลองกับ brownies ของทางร้านฟรี 2 ก้อน ก้อนละ 500 กรัมครับ ถ้ามีช่องทางติดต่อคุณเมย์โดยตรง บอกผมได้เลยครับ${thaiEnd}`);
    // The follow-up is not the first message sent twice.
    expect(body(run(lead(1, '2026-12-20'), { contacts }))).toBe(`Hi Test Kitchen team, Pat from VG Saveur. I messaged before about our dairy-free butter. Could you pass this on to Khun May? I'd like to send 2 free 500 g blocks to try. If there's a better way to reach Khun May directly, please let me know.${end}`);
    expect(body(run(lead(1, '2026-12-20'), { contacts, company: thai }))).toBe(`สวัสดีครับ ผมแพทจาก VG Saveur ครับ ก่อนหน้านี้เคยทักมาเรื่องเนย dairy-free ครับ รบกวนฝากข้อความนี้ถึงคุณ May ได้ไหมครับ อยากส่งให้ลองฟรี 2 ก้อน ก้อนละ 500 กรัมครับ ถ้ามีช่องทางติดต่อคุณ May โดยตรง บอกผมได้เลยครับ${thaiEnd}`);
  });

  it('keeps the other wording for an owner, an inbox, a reseller, condensed milk and later nudges', () => {
    const asks = /pass this on|Who looks after ingredients|talk to you here/;
    expect(body(run(lead(0, null), { contacts: [shop(), owner({ line: 'may.line' })] }))).toMatch(/^Hi May, Pat from/);
    expect(body(run(lead(0, null), { contacts: [shop({ instagram: null, email: 'info@test.example' })] }))).not.toMatch(asks);
    expect(body(run(lead(0, null), { contacts: [shop()], company: company({ industry: 'Importer and distributor' }) }))).not.toMatch(asks);
    expect(body(run(lead(0, null, deal({ product: 'Condensed Milk' })), { contacts: [shop()] }))).not.toMatch(asks);
    expect(body(run(lead(3, '2026-12-20'), { contacts: [shop()] }))).toContain('is it timing, price');
    expect(body(run(lead(4, '2026-12-20'), { contacts: [shop()] }))).toContain("I'll leave the");
  });
});

describe('the morning message with drafts', () => {
  const message = (drafts: Map<string, RunDraft>, run: QuestSeed[]) => buildDailyDigest({
    queue: { needsReview: [], overdue: [], dueThisWeek: [], checkIns: [], needsDate: [] }, waiting: [], today: TODAY, appUrl: 'https://lp.example',
    game: { streak: { current: 1, best: 6 }, touchesToday: 0, run, drafts, lastWeek: null } as unknown as GameDigest,
  }).text;

  it('puts each draft in a copy box under its step, escaped, with its blanks named', () => {
    const text = message(new Map([['deal:d-1', { body: 'Hi <May> & team, your [menu item]', blanks: ['[menu item]'] }]]), [followup()]);
    expect(text).toContain('• <b>Test Kitchen</b> · Follow up · 2d late\n<i>Fill in [menu item] before you send</i>\n<pre>Hi &lt;May&gt; &amp; team, your [menu item]</pre>');
  });

  it('stays within what Telegram takes, and keeps every step', () => {
    const seeds = [1, 2, 3, 4, 5].map(n => ({ ...followup(), key: `deal:${n}`, name: `Kitchen ${n}` }));
    const text = message(new Map(seeds.map(s => [s.key, { body: 'x'.repeat(1200), blanks: [] }])), seeds);
    expect(text.length).toBeLessThanOrEqual(4096);
    expect(text.match(/<pre>/g)).toHaveLength(2);
    expect(text.match(/Draft is in LeadPulse/g)).toHaveLength(3);
    for (const s of seeds) expect(text).toContain(s.name);
  });
});
