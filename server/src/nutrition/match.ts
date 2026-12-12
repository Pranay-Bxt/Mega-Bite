import type { Db } from '../db/open.js';

export type FoodRef = { food_ref: string; name: string; kcal: number; protein: number; carbs: number; fat: number };

export const PREP_WORDS = ['fried', 'breaded', 'battered', 'batter', 'crispy', 'glazed', 'candied', 'sweetened', 'creamed', 'patty', 'nugget', 'nuggets'];
const STOP = new Set(['and', 'or', 'not', 'near', 'with', 'of', 'the', 'a', 'an', 'in', 'on']);

export function normalizeFoodName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const words = (s: string) => new Set(normalizeFoodName(s).split(' ').filter(Boolean));

const FTS_COLS = 'name, fdc_id, state, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g';
const fromFts = (r: any): FoodRef => ({
  food_ref: `fdc:${r.fdc_id}`, name: r.name, kcal: r.kcal_per_100g, protein: r.protein_per_100g, carbs: r.carbs_per_100g, fat: r.fat_per_100g,
});
const fromSaved = (r: any): FoodRef => ({
  food_ref: `saved:${r.id}`, name: r.name, kcal: r.kcal_per_100g, protein: r.protein_per_100g, carbs: r.carbs_per_100g, fat: r.fat_per_100g,
});

export function lookupFood(db: Db, foodRef: string): FoodRef | null {
  const m = /^(fdc|saved):(\d+)$/.exec(foodRef);
  if (!m) return null;
  if (m[1] === 'fdc') {
    const r = db.sqlite.prepare(`SELECT ${FTS_COLS} FROM nutrition_fts WHERE fdc_id = ?`).get(Number(m[2]));
    return r ? fromFts(r) : null;
  }
  const r = db.sqlite.prepare('SELECT * FROM saved_foods WHERE id = ?').get(Number(m[2]));
  return r ? fromSaved(r) : null;
}

/** Deterministic matches that need no model: a remembered correction, then the user's own saved foods. */
export function resolveDirect(db: Db, name: string, state: string): FoodRef | null {
  const alias = db.sqlite.prepare('SELECT food_ref FROM food_aliases WHERE alias = ? AND state = ?').get(normalizeFoodName(name), state) as any;
  if (alias) {
    const f = lookupFood(db, alias.food_ref);
    if (f) return f;
  }
  const target = normalizeFoodName(name);
  for (const r of db.sqlite.prepare('SELECT * FROM saved_foods').all() as any[]) {
    if (normalizeFoodName(r.name) === target) return fromSaved(r);
  }
  return null;
}

/** FTS query from free text: every token quoted and prefix-matched, so user/model text can't inject FTS syntax. */
export function ftsQuery(name: string): string | null {
  const toks = [...words(name)].filter((t) => !STOP.has(t));
  return toks.length ? toks.map((t) => `"${t}"*`).join(' ') : null;
}

export function searchFoods(db: Db, q: string, limit = 20): (FoodRef & { state: string })[] {
  const query = ftsQuery(q);
  if (!query) return [];
  return (db.sqlite
    .prepare(`SELECT ${FTS_COLS} FROM nutrition_fts WHERE nutrition_fts MATCH ? ORDER BY bm25(nutrition_fts) LIMIT ?`)
    .all(query, limit) as any[]).map((r) => ({ ...fromFts(r), state: r.state }));
}

/** Rule-filtered candidates for the model to choose from (spec §5.4 step 3). */
export function shortlist(db: Db, name: string, state: string, limit = 6): FoodRef[] {
  const itemWords = words(name);
  // 'fried' items are commonly coated, so they may match batter/breaded/crispy entries too
  const allowed = new Set([...itemWords, ...(itemWords.has('fried') ? ['batter', 'battered', 'breaded', 'crispy'] : [])]);
  const banned = PREP_WORDS.filter((w) => !allowed.has(w));
  const itemState = state === 'raw' || state === 'cooked' ? state : '';
  return searchFoods(db, name, 20)
    .filter((f) => !(itemState && f.state && f.state !== itemState))
    .filter((f) => {
      const fw = words(f.name);
      return !banned.some((w) => fw.has(w));
    })
    .slice(0, limit)
    .map(({ state: _s, ...f }) => f);
}
