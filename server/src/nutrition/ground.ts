import type { Db } from '../db/open.js';
import type { OllamaClient } from '../ai/ollama.js';
import { atwaterFix, type MealItem } from '../domain/nutrition.js';
import { resolveDirect, shortlist, type FoodRef } from './match.js';
import { pickFoods } from './pick.js';
import { choosePortion, portionsFor } from './portions.js';

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Deterministic macros from per-100g values at the item's grams. */
export function applyFood(item: MealItem, food: FoodRef): MealItem {
  const f = item.grams / 100;
  return {
    ...item,
    source: 'db',
    food_ref: food.food_ref,
    match_name: food.name,
    calories: Math.round(food.kcal * f),
    protein_g: r1(food.protein * f),
    carbs_g: r1(food.carbs * f),
    fat_g: r1(food.fat * f),
  };
}

export function hasNutritionData(db: Db): boolean {
  return !!db.sqlite.prepare('SELECT 1 FROM nutrition_fts LIMIT 1').get()
    || !!db.sqlite.prepare('SELECT 1 FROM saved_foods LIMIT 1').get()
    || !!db.sqlite.prepare('SELECT 1 FROM food_aliases LIMIT 1').get();
}

/** A pick whose calorie density is more than 3x off the model's own estimate is almost surely the wrong food. */
export function plausible(item: MealItem, food: FoodRef): boolean {
  if (item.grams <= 0) return true;
  const fromMacros = 4 * item.protein_g + 4 * item.carbs_g + 9 * item.fat_g;
  // The model's kcal and its macros often disagree; a match close to either one is the same food.
  const estimates = [item.calories, fromMacros].map((k) => (k / item.grams) * 100).filter((d) => d >= 5);
  if (!estimates.length) return true; // model gave no usable estimate (e.g. water, black coffee)
  return estimates.some((d) => food.kcal / d <= 3 && food.kcal / d >= 1 / 3);
}

/** A counted item ('2' × 'slice') takes its grams from the food's USDA portion instead of the model's guess. */
export function weighCount(db: Db, item: MealItem, food: FoodRef): MealItem {
  if (!item.count || !item.unit) return item;
  // A weight the user wrote ('2 slices, 70g') beats any standard portion.
  if (/\d\s*(g|gram|grams|kg|oz|ml)\b/i.test(item.display_label)) return item;
  // The model sometimes drops the size from the unit ('slice' for "2 thin slices"): take it from the label.
  const sizes = (item.display_label.toLowerCase().match(/\b(thin|thick|small|medium|large|jumbo)\b/g) ?? []).filter((w) => !item.unit!.toLowerCase().includes(w));
  const portion = choosePortion(portionsFor(db, food.food_ref), [...sizes, item.unit].join(' '));
  return portion ? { ...item, grams: Math.round(item.count * portion.grams * 10) / 10 } : item;
}

type Deps = { db: Db; ollama: OllamaClient; model: string; log?: (m: string) => void };

/**
 * Spec §5.4 approach B: alias → saved food → rule-filtered shortlist → one model pick call.
 * Never throws: anything that can't be grounded keeps the model's macros as 'ai_fallback'.
 */
export async function groundItems(deps: Deps, items: MealItem[]): Promise<MealItem[]> {
  const { db } = deps;
  if (!hasNutritionData(db)) return items.map(atwaterFix);

  const out = [...items];
  const pending: { index: number; candidates: FoodRef[] }[] = [];
  items.forEach((item, index) => {
    // Over ~950 kcal/100 g is denser than pure fat: the model put a count in 'grams'. Don't ground it.
    if (item.grams > 0 && (item.calories / item.grams) * 100 > 950) return void (out[index] = { ...item, source: 'ai_fallback' });
    const direct = resolveDirect(db, item.name, item.state);
    if (direct) return void (out[index] = applyFood(weighCount(db, item, direct), direct));
    const candidates = shortlist(db, item.name, item.state);
    if (candidates.length) pending.push({ index, candidates });
    else out[index] = { ...item, source: 'ai_fallback' };
  });

  if (pending.length) {
    let picks: (number | null)[] = pending.map(() => null);
    try {
      picks = await pickFoods(deps.ollama, deps.model, pending.map((p) => ({ ...items[p.index], candidates: p.candidates })));
      // Small models sometimes answer null for later items in a batch; ask those once on their own.
      if (pending.length > 1) {
        for (let k = 0; k < pending.length; k++) {
          if (picks[k] !== null) continue;
          const p = pending[k];
          [picks[k]] = await pickFoods(deps.ollama, deps.model, [{ ...items[p.index], candidates: p.candidates }]);
        }
      }
    } catch (e: any) {
      deps.log?.(`food matching failed, keeping model estimates: ${e?.message ?? e}`);
    }
    pending.forEach((p, k) => {
      const pick = picks[k];
      const food = pick === null ? null : p.candidates[pick];
      out[p.index] = food && plausible(items[p.index], food) ? applyFood(weighCount(db, items[p.index], food), food) : { ...items[p.index], source: 'ai_fallback' };
    });
  }
  return out.map(atwaterFix);
}
