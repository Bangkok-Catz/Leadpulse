import { describe, expect, it } from 'vitest';
import { accountPlace, areaFromAddress, distanceLabel, groupByPlace, homeView, metresBetween, nearby } from './account-place';

const c = (id: string, extra: { address?: string | null; lat?: number | null; lng?: number | null } = {}) =>
  ({ id, address: null, lat: null, lng: null, ...extra });

describe('areaFromAddress', () => {
  it.each([
    ['1 Example Rd, Bowon Niwet, Phra Nakhon 10200', 'Phra Nakhon'],
    ['Example Rd, Silom, Bang Rak, Bangkok 10500', 'Bang Rak'],
    ['1 ถนนตัวอย่าง แขวงสวนหลวง เขตสวนหลวง กรุงเทพมหานคร 10250', 'Suan Luang'],
    ['1 Moo 1, Bangna-Trad Rd, Bang Phli, Samut Prakan 10540, Thailand', 'Bang Phli'],
    ['1 Moo 1, Suanluang, Kratumbaen, Samut Sakhon 74110, Thailand', 'Samut Sakhon'],
    ['Koh Samui, Surat Thani, Thailand', 'Koh Samui'],
    ['Chiangmai', 'Chiang Mai'],
    ['Bangkok, Thailand', 'Bangkok, district not known'],
    ['1 Jalan Siam, George Town, Penang, Malaysia', 'Penang'],
    ['高雄市範例路1號', 'Kaohsiung'],
    ['1 Phố Ví Dụ, Hà Nội', 'Hanoi'],
    ['1 Moo 1, Pakkret, Nonthaburi 11120', 'Pak Kret'],
  ])('%s → %s', (address, label) => expect(areaFromAddress(address)?.label).toBe(label));

  it('says nothing when the address names no area it knows', () => {
    expect(areaFromAddress('Second floor, next to the lift')).toBeNull();
    expect(areaFromAddress('  ')).toBeNull();
    expect(areaFromAddress(null)).toBeNull();
  });
});

describe('accountPlace', () => {
  it("uses the account's own pin over its address", () => {
    expect(accountPlace(c('a', { lat: 13.72, lng: 100.58, address: 'Koh Samui' }))).toEqual({ precision: 'exact', lat: 13.72, lng: 100.58 });
  });
  it('is never exact from an address, or from half a pin', () => {
    expect(accountPlace(c('a', { address: 'Koh Samui' }))?.precision).toBe('area');
    expect(accountPlace(c('a', { lat: 13.72 }))).toBeNull();
  });
});

describe('groups, distances and the opening view', () => {
  const list = [
    c('north', { lat: 13.75, lng: 100.55 }),
    c('south', { lat: 13.745, lng: 100.545 }),
    c('far', { lat: 18.8, lng: 99 }),
    c('s1', { address: 'Koh Samui' }),
    c('s2', { address: 'Koh Samui, Thailand' }),
    c('p1', { address: 'Karon, Phuket' }),
    c('none'),
  ];
  const groups = groupByPlace(list);

  it('shares one pin per area and lists what has no place', () => {
    expect(groups.exact.map((e) => e.company.id)).toEqual(['north', 'south', 'far']);
    expect(groups.areas.map((a) => [a.area.label, a.companies.length])).toEqual([['Koh Samui', 2], ['Phuket', 1]]);
    expect(groups.unplaced.map((x) => x.id)).toEqual(['none']);
  });
  it('finds accounts within a kilometre, nearest first, never an area pin', () => {
    expect(nearby(list[0], groups.exact).map((n) => n.company.id)).toEqual(['south']);
    expect(nearby(list[3], groups.exact)).toEqual([]);
  });
  it('opens where most pins are', () => {
    const [sw, ne] = homeView(groups)!;
    expect([sw.lat, ne.lat]).toEqual([13.745, 13.75]);
    expect(homeView(groupByPlace([c('none')]))).toBeNull();
  });
  it('measures and labels distance', () => {
    expect(Math.round(metresBetween({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) / 1000)).toBe(111);
    expect([12, 340, 940, 1240].map(distanceLabel)).toEqual(['50 m', '350 m', '950 m', '1.2 km']);
  });
});
