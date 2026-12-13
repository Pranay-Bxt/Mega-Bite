import type { Db } from '../db/open.js';

export type FoodRef = { food_ref: string; name: string; kcal: number; protein: number; carbs: number; fat: number };

export const PREP_WORDS = ['fried', 'breaded', 'battered', 'batter', 'crispy', 'glazed', 'candied', 'sweetened', 'creamed', 'patty', 'nugget'].map(stem);
/** Processed or derived forms: ranked down unless the item names them. */
export const PROCESSED_WORDS = ['sliced', 'deli', 'luncheon', 'fat', 'free', 'canned', 'frozen', 'dehydrated', 'dried', 'powder', 'flour', 'noodles', 'bran', 'snacks', 'crackers', 'cracker', 'cake', 'cakes', 'mix', 'prepared', 'babyfood', 'restaurant', 'fast', 'soup', 'sauce', 'cereal', 'bar', 'roll', 'loaf', 'sausage', 'tender', 'strip', 'sandwich', 'salad', 'ham', 'frankfurter', 'bologna', 'jerky', 'spread'].map(stem);
/** Counts and measures the model sometimes puts in a food name ('2 slices of bread'). */
const MEASURES = new Set(['slice', 'slices', 'piece', 'pieces', 'cup', 'cups', 'tbsp', 'tsp', 'tablespoon', 'tablespoons', 'teaspoon', 'teaspoons', 'g', 'gram', 'grams', 'kg', 'ml', 'l', 'oz', 'serving', 'servings', 'portion', 'portions', 'bowl', 'plate', 'handful', 'scoop', 'scoops', 'large', 'medium', 'small', 'half', 'whole']);
const STOP = new Set(['and', 'or', 'not', 'near', 'with', 'of', 'the', 'a', 'an', 'in', 'on']);

export function normalizeFoodName(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Crude singular stem so 'Bananas'/'banana', 'Eggs'/'egg', 'berries'/'berry' compare equal. */
export function stem(t: string): string {
  if (t.length > 4 && t.endsWith('ies')) return t.slice(0, -3) + 'y';
  if (t.length > 4 && t.endsWith('oes')) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith('s') && !/(ss|us|is)$/.test(t)) return t.slice(0, -1);
  return t;
}

const words = (s: string) => new Set(normalizeFoodName(s).split(' ').filter(Boolean).map(stem));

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
  // Raw words: the FTS porter tokenizer does its own stemming, and our crude stem would break prefixes.
  const toks = [...new Set(normalizeFoodName(name).split(' ').filter(Boolean))].filter((t) => !STOP.has(t) && !MEASURES.has(t) && !/^\d+[a-z]*$/.test(t));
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
export function shortlist(db: Db, name: string, state: string, limit = 8): FoodRef[] {
  const itemWords = words(name);
  // 'fried' items are commonly coated, so they may match batter/breaded/crispy entries too
  const allowed = new Set([...itemWords, ...(itemWords.has('fried') || itemWords.has('fry') ? ['fried'] : []), ...(itemWords.has('fried') ? ['batter', 'battered', 'breaded', 'crispy'].map(stem) : [])]);
  const banned = PREP_WORDS.filter((w) => !allowed.has(w));
  const itemState = state === 'raw' || state === 'cooked' ? state : '';
  // Rank (spec §5.4): same cooking state, then USDA names whose leading term is exactly the food
  // ("Rice, white, …" over "Wild rice, …"), minus processed forms the item doesn't mention; then bm25.
  const lead = (n: string) => [...words(n.split(',')[0])];
  const processed = PROCESSED_WORDS.filter((w) => !itemWords.has(w));
  const score = (f: { name: string; state: string }) => {
    const l = lead(f.name);
    const fw = words(f.name);
    return (itemState && f.state === itemState ? 2 : 0)
      + (l.every((w) => itemWords.has(w)) ? 2 : l.some((w) => itemWords.has(w)) ? 1 : 0)
      - (processed.some((w) => fw.has(w)) ? 2 : 0);
  };
  // The user's own foods (scanned labels) go first when one name contains the other ('skyr' / 'Skyr natural').
  const sig = (s: Set<string>) => [...s].filter((w) => !STOP.has(w) && !MEASURES.has(w));
  const item = sig(itemWords);
  const mine: FoodRef[] = (db.sqlite.prepare('SELECT * FROM saved_foods ORDER BY id DESC').all() as any[])
    .filter((r) => {
      const saved = sig(words(r.name));
      if (!saved.length || !item.length || saved.some((w) => banned.includes(w))) return false;
      return item.every((w) => saved.includes(w)) || saved.every((w) => item.includes(w));
    })
    .slice(0, 3)
    .map(fromSaved);
  return [...mine, ...searchFoods(db, name, 400)
    .map((f, rank) => ({ f, rank, s: score(f) }))
    .sort((a, b) => b.s - a.s || a.rank - b.rank)
    .map((x) => x.f)
    .filter((f) => !(itemState && f.state && f.state !== itemState))
    .filter((f) => {
      const fw = words(f.name);
      return !banned.some((w) => fw.has(w));
    })
    .map(({ state: _s, ...f }) => f as FoodRef)]
    .slice(0, limit);
}

/** A user correction: the same food name + state resolves to this food from now on. */
export function rememberAlias(db: Db, name: string, state: string, foodRef: string) {
  const alias = normalizeFoodName(name);
  if (!alias) return;
  db.sqlite
    .prepare('INSERT INTO food_aliases (alias, state, food_ref) VALUES (?, ?, ?) ON CONFLICT(alias, state) DO UPDATE SET food_ref = excluded.food_ref')
    .run(alias, state, foodRef);
}
