import type { Db } from '../db/open.js';
import { normalizeFoodName, stem } from './match.js';

export type Portion = { label: string; grams: number };

const SIZES = new Set(['thin', 'thick', 'extra', 'small', 'medium', 'large', 'jumbo', 'big']);
const ALIASES: Record<string, string> = { tablespoon: 'tbsp', teaspoon: 'tsp', big: 'large' };
/** Units that say nothing about weight, or are weights already: never converted. */
const VAGUE = new Set(['serving', 'portion', 'bowl', 'plate', 'handful', 'helping', 'g', 'gram', 'kg', 'ml', 'l', 'liter', 'litre', 'oz', 'lb']);
/** Words that mean "one of the food itself" ('2 eggs', '1 banana', '3 pieces'). */
const GENERIC = new Set(['piece', 'whole', 'item', 'unit', 'each', 'one']);

const tokens = (s: string) =>
  normalizeFoodName(s.replace(/\(.*?\)/g, ' ')).split(' ').filter(Boolean).map(stem).map((t) => ALIASES[t] ?? t);

export function portionsFor(db: Db, foodRef: string): Portion[] {
  const m = /^fdc:(\d+)$/.exec(foodRef);
  if (!m) return [];
  return db.sqlite.prepare('SELECT label, grams FROM food_portions WHERE fdc_id = ? ORDER BY rowid').all(Number(m[1])) as Portion[];
}

/**
 * The USDA portion a counted unit refers to: 'slice' → "slice", 'thin slice' → "slice, thin",
 * 'large' / 'egg' → the "large" / "medium" size of a food that is counted whole. Null when unsure.
 */
export function choosePortion(portions: Portion[], unit: string): Portion | null {
  const want = tokens(unit);
  if (!want.length || want.some((t) => VAGUE.has(t))) return null;
  const sizes = want.filter((t) => SIZES.has(t));
  const head = want.find((t) => !SIZES.has(t) && !GENERIC.has(t));
  const parsed = portions.map((p) => {
    const t = tokens(p.label);
    return { p, head: t.find((w) => !SIZES.has(w)), sizes: t.filter((w) => SIZES.has(w)) };
  });

  const sameSizes = (a: string[]) => a.length === sizes.length && a.every((s) => sizes.includes(s));
  // A named unit ('slice', 'cup', 'tbsp') must match the portion's own unit word.
  let pool = head ? parsed.filter((x) => x.head === head) : [];
  // Otherwise the unit is the food itself ('egg', 'banana', 'piece'): use its whole-item sizes.
  if (!pool.length) pool = parsed.filter((x) => !x.head && x.sizes.length);
  if (!pool.length) return null;
  const pick = pool.find((x) => sameSizes(x.sizes))
    ?? (sizes.length ? undefined : pool.find((x) => !x.sizes.length) ?? pool.find((x) => x.sizes.join() === 'medium') ?? pool.find((x) => x.sizes.join() === 'large'))
    ?? (sizes.length ? pool.find((x) => sizes.some((s) => x.sizes.includes(s))) ?? pool.find((x) => !x.sizes.length) : undefined);
  return pick?.p ?? null;
}
