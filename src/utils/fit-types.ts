// ─── Business types Laya can tell apart, and which of them buy ───
//
// Laya answers one yes/no question per type (the "fit" set in laya-questions.json) from an
// account's name, industry and tags. This module turns those answers into one type and says
// whether that type is a likely buyer. The rule lives in laya-cutoffs.json (fit), because
// Hermes's Monday lead job reads the same file: one rule, two programs.
//
// A business type is NOT a published archetype. campaignArchetypes.ts publishes a sales pitch
// only when wins and logged outcomes back it; hotels are still withheld there. Here "Hotel"
// only says what the account is.
//
// Evidence: scripts/eval_results/2026-12-24-fit-business-types.md

import LAYA_CUTOFFS from './laya-cutoffs.json' with { type: 'json' };
import { LAYA_FIT_TYPES, LAYA_PUBLISHED_ARCHETYPES, type LayaFitType } from './laya-buyer-response.ts';

/** A fit Noul at or above this counts as the account being that type. */
export const FIT_THRESHOLD: number = LAYA_CUTOFFS.fit.cutoff;

const TYPE_CUTOFFS = LAYA_CUTOFFS.fit.type_cutoffs as Partial<Record<LayaFitType, number>>;
const BUYER_TYPES = new Set<string>(LAYA_CUTOFFS.fit.buyer_types);
const FIT_IF_ALSO = LAYA_CUTOFFS.fit.fit_if_also as Partial<Record<LayaFitType, LayaFitType>>;

/** The cut-off for one type. Fine dining and school need more: Laya half-hears both in any kitchen. */
export const cutoffFor = (type: LayaFitType): number => TYPE_CUTOFFS[type] ?? FIT_THRESHOLD;

/** Long label for the grade bars, short label for chips. */
export const FIT_LABELS: Record<LayaFitType, { long: string; short: string }> = {
  bakery_patisserie_brands: { long: 'Bakery, patisserie', short: 'Bakery' },
  modern_trade_specialty_retail: { long: 'Grocery', short: 'Grocery' },
  plant_based_restaurant_cafe: { long: 'Plant-based café', short: 'Plant-based café' },
  hotel_resort: { long: 'Hotel, resort', short: 'Hotel' },
  fine_dining_restaurant: { long: 'Fine dining', short: 'Fine dining' },
  importer_distributor: { long: 'Importer, distributor', short: 'Importer' },
  cooking_school: { long: 'Cooking school', short: 'Cooking school' },
};

export const isBuyerType = (type: LayaFitType) => BUYER_TYPES.has(type);

export interface FitGrade {
  type: LayaFitType;
  noul: number;
}

export interface FitPick {
  /** every type that was asked about, highest first */
  grades: FitGrade[];
  /** the type Laya settles on; when `known` is false it is only the closest guess */
  best: FitGrade;
  /** true when `best` reaches its cut-off, so the type can be named */
  known: boolean;
  /** a known type that buys, by itself or through its other side (a school that also bakes) */
  fits: boolean;
}

/** The grade that makes an account of a known type a buyer: its own, or the bakery side of a school. */
const buyingGrade = (grades: FitGrade[], known: FitGrade): FitGrade | undefined =>
  isBuyerType(known.type)
    ? known
    : grades.find((g) => g.type === FIT_IF_ALSO[known.type] && g.noul >= cutoffFor(g.type));

/**
 * One type from the answers: the highest that reaches its own cut-off. Null when a published
 * type has no valid answer; the other types are optional, so rows saved before 2026-12-24,
 * which asked about three types only, still read.
 */
export function pickFit(support: Partial<Record<LayaFitType, unknown>>): FitPick | null {
  const grades: FitGrade[] = [];
  for (const type of LAYA_FIT_TYPES) {
    const noul = support[type];
    if (noul === undefined && !(LAYA_PUBLISHED_ARCHETYPES as readonly string[]).includes(type)) continue;
    if (typeof noul !== 'number' || !Number.isFinite(noul) || noul < 0 || noul > 1) return null;
    grades.push({ type, noul });
  }
  grades.sort((a, b) => b.noul - a.noul);
  const winner = grades.find((g) => g.noul >= cutoffFor(g.type));
  // With no winner, guess among the types on the ordinary cut-off, so "best 28%" reads as a miss.
  const best = winner ?? grades.find((g) => cutoffFor(g.type) === FIT_THRESHOLD)!;
  return { grades, best, known: !!winner, fits: !!winner && !!buyingGrade(grades, winner) };
}

/**
 * The number leads are ordered by. A likely buyer keeps its own score; a school that also bakes
 * goes by its bakery score, the part that buys. Everyone else, a plain school included, is
 * ordered by its best buyer score, held below the cut-off, so no non-buyer is ever placed above
 * a buyer.
 */
export function fitOrder(pick: Pick<FitPick, 'grades' | 'best' | 'fits'>): number {
  if (pick.fits) return (buyingGrade(pick.grades, pick.best) ?? pick.best).noul;
  const buyer = pick.grades.find((g) => isBuyerType(g.type))?.noul ?? 0;
  return Math.min(buyer, FIT_THRESHOLD - 0.01);
}
