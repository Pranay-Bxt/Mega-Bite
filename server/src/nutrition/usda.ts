import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '../db/open.js';

export type FoodState = 'raw' | 'cooked' | '';
export type UsdaFood = {
  fdc_id: number; name: string; category: string; state: FoodState;
  kcal: number; protein: number; carbs: number; fat: number;
  /** Household measures, grams per 1 unit ('slice' → 25). */
  portions: { label: string; grams: number }[];
};

const KEEP = new Set(['sr_legacy_food', 'foundation_food']);
// Foundation data sometimes records fat as 1085 (NLEA total fat) and carbs as 1050 (by summation).
const N = { kcal: 1008, kcalSpecific: 2048, kcalGeneral: 2047, protein: 1003, fat: 1004, fatNlea: 1085, carbs: 1005, carbsSum: 1050 };
const COOKED = /\b(cooked|roasted|boiled|baked|grilled|fried|steamed|braised|stewed|broiled|poached|microwaved|sauteed|toasted)\b/i;

/** One CSV record per line (USDA files have no embedded newlines). */
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

function* rows(file: string): Generator<Record<string, string>> {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const head = parseCsvLine(lines[0]);
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const cells = parseCsvLine(lines[i]);
    const r: Record<string, string> = {};
    head.forEach((h, j) => (r[h] = cells[j] ?? ''));
    yield r;
  }
}

function findFoodFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...findFoodFiles(p));
    else if (e.name === 'food.csv') out.push(p);
  }
  return out;
}

export function stateOf(description: string): FoodState {
  if (/\b(raw|uncooked)\b/i.test(description)) return 'raw';
  return COOKED.test(description) ? 'cooked' : '';
}

/** Reads every food.csv under dir (with its sibling food_nutrient.csv / food_category.csv). */
export function loadUsdaFoods(dir: string): UsdaFood[] {
  const foods: UsdaFood[] = [];
  for (const foodFile of findFoodFiles(dir)) {
    const base = path.dirname(foodFile);
    const categories = new Map<string, string>();
    const catFile = path.join(base, 'food_category.csv');
    if (fs.existsSync(catFile)) for (const r of rows(catFile)) categories.set(r.id, r.description);

    const kept = new Map<number, { name: string; category: string }>();
    for (const r of rows(foodFile)) {
      if (KEEP.has(r.data_type)) kept.set(Number(r.fdc_id), { name: r.description, category: categories.get(r.food_category_id) ?? '' });
    }
    const nutrients = new Map<number, Map<number, number>>();
    for (const r of rows(path.join(base, 'food_nutrient.csv'))) {
      const id = Number(r.fdc_id);
      if (!kept.has(id)) continue;
      if (r.amount.trim() === '') continue; // empty cell = not measured, not zero
      const amount = Number(r.amount);
      if (!Number.isFinite(amount)) continue;
      if (!nutrients.has(id)) nutrients.set(id, new Map());
      nutrients.get(id)!.set(Number(r.nutrient_id), amount);
    }
    const portions = loadPortions(base, kept);
    for (const [id, f] of kept) {
      const n = nutrients.get(id) ?? new Map<number, number>();
      const protein = n.get(N.protein) ?? 0;
      const fat = n.get(N.fat) ?? n.get(N.fatNlea) ?? 0;
      const carbs = n.get(N.carbs) ?? n.get(N.carbsSum) ?? 0;
      const kcal = n.get(N.kcal) ?? n.get(N.kcalSpecific) ?? n.get(N.kcalGeneral) ?? Math.round(4 * protein + 4 * carbs + 9 * fat);
      const MACRO_CODES = [N.kcal, N.kcalSpecific, N.kcalGeneral, N.protein, N.fat, N.fatNlea, N.carbs, N.carbsSum];
      if (!MACRO_CODES.some((c) => n.has(c))) continue; // no energy or macro data: useless for grounding
      foods.push({ fdc_id: id, name: f.name, category: f.category, state: stateOf(f.name), kcal, protein, carbs, fat, portions: portions.get(id) ?? [] });
    }
  }
  return foods;
}

/** food_portion.csv: SR Legacy names the measure in 'modifier'; Foundation uses measure_unit.csv. */
function loadPortions(base: string, kept: Map<number, unknown>): Map<number, { label: string; grams: number }[]> {
  const out = new Map<number, { label: string; grams: number }[]>();
  const file = path.join(base, 'food_portion.csv');
  if (!fs.existsSync(file)) return out;
  const units = new Map<string, string>();
  const unitFile = path.join(base, 'measure_unit.csv');
  if (fs.existsSync(unitFile)) for (const r of rows(unitFile)) units.set(r.id, r.name);
  for (const r of rows(file)) {
    const id = Number(r.fdc_id);
    if (!kept.has(id)) continue;
    const grams = Number(r.gram_weight), amount = Number(r.amount) || 1;
    if (r.gram_weight.trim() === '' || !Number.isFinite(grams) || grams <= 0) continue;
    const unit = units.get(r.measure_unit_id);
    const label = [unit && unit !== 'undetermined' ? unit : '', r.portion_description, r.modifier].map((s) => (s ?? '').trim()).filter(Boolean).join(', ');
    if (!label) continue;
    if (!out.has(id)) out.set(id, []);
    out.get(id)!.push({ label, grams: Math.round((grams / amount) * 100) / 100 });
  }
  return out;
}

/** Replaces the whole table in one transaction; returns the number of foods stored. */
export function seedNutrition(db: Db, foods: UsdaFood[]): number {
  const ins = db.sqlite.prepare(
    `INSERT INTO nutrition_fts (name, category, state, fdc_id, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insPortion = db.sqlite.prepare('INSERT INTO food_portions (fdc_id, label, grams) VALUES (?, ?, ?)');
  db.sqlite.transaction(() => {
    db.sqlite.prepare('DELETE FROM nutrition_fts').run();
    db.sqlite.prepare('DELETE FROM food_portions').run();
    for (const f of foods) {
      ins.run(f.name, f.category, f.state, f.fdc_id, f.kcal, f.protein, f.carbs, f.fat);
      for (const p of f.portions ?? []) insPortion.run(f.fdc_id, p.label, p.grams);
    }
  })();
  return foods.length;
}

/** Loads every USDA CSV under dir and replaces the food table. Refuses to wipe it when nothing is found. */
export function seedFromDir(db: Db, dir: string): number {
  if (!fs.existsSync(dir) || !findFoodFiles(dir).length) throw new Error(`No USDA food.csv found under ${dir}. Unzip the downloads there first.`);
  const foods = loadUsdaFoods(dir);
  if (!foods.length) throw new Error(`No SR Legacy or Foundation foods found under ${dir}; the food table was left unchanged.`);
  return seedNutrition(db, foods);
}
