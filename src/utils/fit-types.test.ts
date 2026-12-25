import { describe, expect, it } from 'vitest';
import LAYA_CUTOFFS from './laya-cutoffs.json';
import { FIT_LABELS, FIT_THRESHOLD, fitOrder, isBuyerType, pickFit } from './fit-types';
import { LAYA_FIT_TYPES, LAYA_PUBLISHED_ARCHETYPES, type LayaFitType } from './laya-buyer-response';

const support = (over: Partial<Record<LayaFitType, number>>) =>
  ({ ...Object.fromEntries(LAYA_FIT_TYPES.map((type) => [type, 0.1])), ...over }) as Record<LayaFitType, number>;

describe('the rule Hermes shares', () => {
  it('names only types Laya is asked about, and a label for every one', () => {
    for (const type of LAYA_CUTOFFS.fit.buyer_types) expect(LAYA_FIT_TYPES).toContain(type);
    for (const type of Object.keys(LAYA_CUTOFFS.fit.type_cutoffs)) expect(LAYA_FIT_TYPES).toContain(type);
    for (const [type, also] of Object.entries(LAYA_CUTOFFS.fit.fit_if_also)) {
      expect(isBuyerType(type as LayaFitType)).toBe(false);
      expect(isBuyerType(also as LayaFitType)).toBe(true);
    }
    expect(Object.keys(FIT_LABELS).sort()).toEqual([...LAYA_FIT_TYPES].sort());
  });

  it('counts every published archetype, hotels, fine dining and importers as buyers, and nothing else', () => {
    expect(LAYA_FIT_TYPES.filter(isBuyerType)).toEqual([
      ...LAYA_PUBLISHED_ARCHETYPES, 'hotel_resort', 'fine_dining_restaurant', 'importer_distributor',
    ]);
  });
});

describe('pickFit', () => {
  it('recognises a hotel, which the three-type version called no fit', () => {
    const pick = pickFit(support({ hotel_resort: 0.96 }))!;
    expect(pick).toMatchObject({ best: { type: 'hotel_resort', noul: 0.96 }, known: true, fits: true });
  });

  it('counts an importer as a fit under its own name, even when it also sounds like a grocer', () => {
    const pick = pickFit(support({ importer_distributor: 0.8, modern_trade_specialty_retail: 0.45 }))!;
    expect(pick).toMatchObject({ best: { type: 'importer_distributor', noul: 0.8 }, known: true, fits: true });
  });

  it('does not call a kitchen a school on a weak school answer', () => {
    const bakery = pickFit(support({ cooking_school: 0.46, bakery_patisserie_brands: 0.41 }))!;
    expect(bakery).toMatchObject({ best: { type: 'bakery_patisserie_brands' }, fits: true });
    expect(pickFit(support({ cooking_school: 0.6 }))).toMatchObject({ best: { type: 'cooking_school' }, known: true, fits: false });
  });

  it('counts a school as a fit only when it also reads as a bakery, and keeps its name', () => {
    const pastry = pickFit(support({ cooking_school: 0.63, bakery_patisserie_brands: FIT_THRESHOLD }))!;
    expect(pastry).toMatchObject({ best: { type: 'cooking_school', noul: 0.63 }, known: true, fits: true });
    const almost = pickFit(support({ cooking_school: 0.63, bakery_patisserie_brands: FIT_THRESHOLD - 0.01 }))!;
    expect(almost).toMatchObject({ best: { type: 'cooking_school' }, known: true, fits: false });
    const vegan = pickFit(support({ cooking_school: 0.63, plant_based_restaurant_cafe: 0.6 }))!;
    expect(vegan).toMatchObject({ best: { type: 'cooking_school' }, fits: false });
  });

  it('asks more of fine dining, which Laya half-hears in any restaurant', () => {
    expect(pickFit(support({ fine_dining_restaurant: 0.58 }))).toMatchObject({ best: { type: 'fine_dining_restaurant' }, fits: true });
    const cafe = pickFit(support({ fine_dining_restaurant: 0.46, bakery_patisserie_brands: 0.43 }))!;
    expect(cafe).toMatchObject({ best: { type: 'bakery_patisserie_brands', noul: 0.43 }, fits: true });
    const plain = pickFit(support({ fine_dining_restaurant: 0.47, plant_based_restaurant_cafe: 0.28 }))!;
    expect(plain).toMatchObject({ best: { type: 'plant_based_restaurant_cafe', noul: 0.28 }, known: false, fits: false });
  });

  it('names no type under the cut-off, and accepts one exactly on it', () => {
    expect(pickFit(support({ hotel_resort: FIT_THRESHOLD - 0.01 }))).toMatchObject({ known: false, fits: false });
    expect(pickFit(support({ hotel_resort: FIT_THRESHOLD }))).toMatchObject({ known: true, fits: true });
  });

  it('still reads a row saved when only three types were asked, and refuses a broken one', () => {
    const old = { plant_based_restaurant_cafe: 0.1, modern_trade_specialty_retail: 0.2, bakery_patisserie_brands: 0.65 };
    expect(pickFit(old)).toMatchObject({ best: { type: 'bakery_patisserie_brands' }, fits: true });
    expect(pickFit(old)!.grades).toHaveLength(3);
    expect(pickFit({ ...old, hotel_resort: 1.4 })).toBeNull();
    expect(pickFit({ ...old, bakery_patisserie_brands: undefined })).toBeNull();
  });
});

describe('fitOrder', () => {
  it('never places a non-buyer above a buyer, however sure Laya is of its type', () => {
    const weakBuyer = pickFit(support({ bakery_patisserie_brands: FIT_THRESHOLD }))!;
    const sureSchool = pickFit(support({ cooking_school: 0.97, modern_trade_specialty_retail: 0.9 }))!;
    const unknown = pickFit(support({ modern_trade_specialty_retail: 0.2 }))!;
    expect(fitOrder(weakBuyer)).toBe(FIT_THRESHOLD);
    expect(fitOrder(sureSchool)).toBeLessThan(FIT_THRESHOLD);
    expect(fitOrder(unknown)).toBe(0.2);
  });

  it('orders a school that also bakes by its bakery score, not by how sure Laya is it is a school', () => {
    expect(fitOrder(pickFit(support({ cooking_school: 0.64, bakery_patisserie_brands: 0.34 }))!)).toBe(0.34);
  });
});
