// ─── Where is an account on the map? ───
// Pure. Two answers, never mixed up on screen:
//   exact: the account's own pin (companies.lat/lng), matched to OpenStreetMap or tapped by Pat.
//   area:  its address only names a district, town or country, so it belongs to a shared
//          "about here" pin for that area.
// Anything else has no place yet. The app never invents an exact spot from an address.
//
// Bangkok-area centres are the middle of the food places OpenStreetMap lists in each district
// (1,899 places, 2026-12-21), so "about here" lands where the shops are, not in a canal.
// © OpenStreetMap contributors, ODbL.

import type { Company } from '@/types/crm';

export interface LngLat { lng: number; lat: number }
export interface PlaceArea extends LngLat { id: string; label: string }
export type AccountPlace =
  | ({ precision: 'exact' } & LngLat)
  | { precision: 'area'; area: PlaceArea };

export type PlaceCompany = Pick<Company, 'address' | 'lat' | 'lng'>;

interface AreaRule { label: string; at: [lat: number, lng: number]; words: RegExp }

/** Most specific first: the first rule whose words appear in the address wins. */
const AREAS: AreaRule[] = [
  // A province with a district named like a Bangkok one (Suan Luang) goes first
  { label: 'Samut Sakhon', at: [13.5645, 100.3771], words: /samut ?sakhon|สมุทรสาคร/i },
  // Greater Bangkok districts
  { label: 'Phra Nakhon', at: [13.755, 100.4988], words: /phra ?nakhon|pranakhon|bowon ?niwet|khao ?san|wang burapha|พระนคร/i },
  { label: 'Pom Prap', at: [13.7494, 100.5111], words: /pom ?prap|sommanat|ป้อมปราบ/i },
  { label: 'Samphanthawong', at: [13.7374, 100.512], words: /samphanthawong|talat noi|yaowarat|สัมพันธวงศ์/i },
  { label: 'Bang Rak', at: [13.7261, 100.5272], words: /bang ?rak\b|silom|mahesak|บางรัก|สีลม/i },
  { label: 'Sathon', at: [13.7189, 100.5391], words: /sath?orn?\b|maha ?mek|สาทร/i },
  { label: 'Pathum Wan', at: [13.7402, 100.5304], words: /pathum ?wan|lumph?ini|ปทุมวัน/i },
  { label: 'Ratchathewi', at: [13.7554, 100.5348], words: /ratchathewi|makkasan|ราชเทวี/i },
  { label: 'Huai Khwang', at: [13.7764, 100.575], words: /hua[iy] ?kh?wang|ห้วยขวาง/i },
  { label: 'Din Daeng', at: [13.7774, 100.563], words: /din ?daeng|ดินแดง/i },
  { label: 'Vadhana', at: [13.733, 100.5765], words: /vadhana|wat+h?ana|thong ?lor?\b|ekk?amai|khlong tan n[eu]+a|klongton n[eu]+a|sukhumvit soi 23|sukhumvit 31|วัฒนา|ทองหล่อ|เอกมัย/i },
  { label: 'Khlong Toei', at: [13.726, 100.5669], words: /kh?long ?toe?[iy]|sukhumvit 2[46]|soi 26 sukhumvit|คลองเตย/i },
  { label: 'Yan Nawa', at: [13.6999, 100.5433], words: /yan+ ?nawa|chong ?nonsi|ยานนาวา/i },
  { label: 'Chatuchak', at: [13.8211, 100.5684], words: /chatuchak|จตุจักร/i },
  { label: 'Suan Luang', at: [13.7283, 100.6207], words: /suan ?luang|สวนหลวง/i },
  { label: 'Prawet', at: [13.6947, 100.6689], words: /pra[wv]et|ประเวศ/i },
  { label: 'Bang Na', at: [13.6651, 100.6134], words: /bang ?na\b(?!-?trad)|บางนา/i },
  { label: 'Lak Si', at: [13.8791, 100.5631], words: /lak ?si\b|หลักสี่/i },
  { label: 'Bangkok Noi', at: [13.7555, 100.4817], words: /bangkok noi|arun ?am+arin|บางกอกน้อย/i },
  { label: 'Pak Kret', at: [13.9119, 100.5381], words: /pak ?kret|ปากเกร็ด/i },
  { label: 'Bang Phli', at: [13.6572, 100.7455], words: /bang ?ph?li\b|บางพลี/i },
  { label: 'Nonthaburi', at: [13.8683, 100.4888], words: /nonthaburi|นนทบุรี/i },
  { label: 'Samut Prakan', at: [13.6053, 100.6191], words: /samut ?prakan|สมุทรปราการ/i },
  { label: 'Nakhon Pathom', at: [13.8199, 100.0622], words: /nakhon ?pathom|นครปฐม/i },
  { label: 'Chachoengsao', at: [13.6904, 101.0779], words: /chachoengsao|bang ?pakong|ฉะเชิงเทรา/i },
  // The rest of Thailand
  { label: 'Koh Samui', at: [9.5357, 100.0357], words: /samui|สมุย/i },
  { label: 'Phuket', at: [7.8804, 98.3923], words: /phuket|ภูเก็ต/i },
  { label: 'Chiang Mai', at: [18.7883, 98.9853], words: /chiang ?mai|เชียงใหม่/i },
  { label: 'Hua Hin', at: [12.5684, 99.9577], words: /hua ?hin|หัวหิน/i },
  { label: 'Pattaya', at: [12.9236, 100.8825], words: /pattaya|พัทยา/i },
  { label: 'Bangkok, district not known', at: [13.7563, 100.5018], words: /bangkok|\bbkk\b|กรุงเทพ|กทม/i },
  // Abroad: the city when the address names it, otherwise the country's main city
  { label: 'Penang', at: [5.4141, 100.3288], words: /penang|george ?town/i },
  { label: 'Kuala Lumpur', at: [3.139, 101.6869], words: /kuala lumpur|petaling|selangor|klang|malaysia/i },
  { label: 'Singapore', at: [1.3521, 103.8198], words: /singapore/i },
  { label: 'Jakarta', at: [-6.2088, 106.8456], words: /jakarta|tangerang|indonesia/i },
  { label: 'Manila', at: [14.5995, 120.9842], words: /manila|makati|quezon|philippines/i },
  { label: 'Hanoi', at: [21.0285, 105.8542], words: /hanoi|hà nội/i },
  { label: 'Ho Chi Minh City', at: [10.7769, 106.7009], words: /ho chi minh|saigon|vietnam|việt nam/i },
  { label: 'Hong Kong', at: [22.3193, 114.1694], words: /hong ?kong|kowloon|mong ?kok/i },
  { label: 'Kaohsiung', at: [22.6273, 120.3014], words: /kaohsiung|高雄/i },
  { label: 'Miaoli', at: [24.5602, 120.8214], words: /miaoli|苗栗/i },
  { label: 'Taipei', at: [25.033, 121.5654], words: /taipei|台北|臺北|新北|taiwan/i },
];

const areaId = (label: string) => label.toLowerCase().replace(/[^a-z]+/g, '-');

/** The area an address names, or null when it names none we know. */
export function areaFromAddress(address: string | null | undefined): PlaceArea | null {
  const text = (address ?? '').trim();
  if (!text) return null;
  const rule = AREAS.find((area) => area.words.test(text));
  return rule ? { id: areaId(rule.label), label: rule.label, lat: rule.at[0], lng: rule.at[1] } : null;
}

export function accountPlace(company: PlaceCompany): AccountPlace | null {
  const { lat, lng } = company;
  if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
    return { precision: 'exact', lat, lng };
  }
  const area = areaFromAddress(company.address);
  return area ? { precision: 'area', area } : null;
}

export interface MapGroups<T extends PlaceCompany> {
  exact: { company: T; at: LngLat }[];
  /** one shared pin per area, most accounts first */
  areas: { area: PlaceArea; companies: T[] }[];
  unplaced: T[];
}

export function groupByPlace<T extends PlaceCompany>(companies: readonly T[]): MapGroups<T> {
  const groups: MapGroups<T> = { exact: [], areas: [], unplaced: [] };
  const areas = new Map<string, { area: PlaceArea; companies: T[] }>();
  for (const company of companies) {
    const place = accountPlace(company);
    if (!place) groups.unplaced.push(company);
    else if (place.precision === 'exact') groups.exact.push({ company, at: { lat: place.lat, lng: place.lng } });
    else {
      const entry = areas.get(place.area.id) ?? { area: place.area, companies: [] };
      entry.companies.push(company);
      areas.set(place.area.id, entry);
    }
  }
  groups.areas = [...areas.values()].sort((a, b) => b.companies.length - a.companies.length);
  return groups;
}

/** Straight-line metres between two points. */
export function metresBetween(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

export const NEARBY_METRES = 1000;

/** Other exactly placed accounts within a walk of this one, nearest first. */
export function nearby<T extends PlaceCompany & { id: string }>(
  company: T,
  exact: MapGroups<T>['exact'],
  within = NEARBY_METRES,
): { company: T; metres: number }[] {
  const here = exact.find((entry) => entry.company.id === company.id);
  if (!here) return [];
  return exact
    .filter((entry) => entry.company.id !== company.id)
    .map((entry) => ({ company: entry.company, metres: metresBetween(here.at, entry.at) }))
    .filter((entry) => entry.metres <= within)
    .sort((a, b) => a.metres - b.metres);
}

/** "350 m", "1.2 km": straight line, rounded so it doesn't look like a walking route. */
export function distanceLabel(metres: number): string {
  return metres < 950 ? `${Math.max(50, Math.round(metres / 50) * 50)} m` : `${(metres / 1000).toFixed(1)} km`;
}

/** The opening view: where most of the pins are, so one shop in Taipei doesn't zoom out to Asia. */
export function homeView(groups: MapGroups<PlaceCompany>): [LngLat, LngLat] | null {
  const points = groups.exact.length ? groups.exact.map((e) => e.at) : groups.areas.map((a) => a.area as LngLat);
  if (!points.length) return null;
  const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const centre = { lat: middle(points.map((p) => p.lat)), lng: middle(points.map((p) => p.lng)) };
  const near = points.filter((p) => metresBetween(centre, p) <= 25_000);
  const lats = near.map((p) => p.lat);
  const lngs = near.map((p) => p.lng);
  return [{ lat: Math.min(...lats), lng: Math.min(...lngs) }, { lat: Math.max(...lats), lng: Math.max(...lngs) }];
}
