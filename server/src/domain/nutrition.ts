export type ItemState = 'cooked' | 'raw' | 'packaged';
export type ItemSource = 'user_note' | 'ai_visual_estimate' | 'db' | 'ai_fallback' | 'manual';

export type MealItem = {
  name: string;
  display_label: string;
  state: ItemState;
  grams: number;
  source: ItemSource;
  food_ref?: string;
  match_name?: string;
  /** A counted amount from the note or photo ('2' × 'slice'); grams come from the USDA portion when one fits. */
  count?: number;
  unit?: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
};

export type Totals = { calories: number; protein_g: number; carbs_g: number; fat_g: number };

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Model-estimated items only: if kcal disagrees with 4P+4C+9F by >15%, trust the macros. */
export function atwaterFix(item: MealItem): MealItem {
  if (item.source === 'db' || item.source === 'manual') return item;
  const fromMacros = 4 * item.protein_g + 4 * item.carbs_g + 9 * item.fat_g;
  if (item.calories > 0 && Math.abs(item.calories - fromMacros) / item.calories <= 0.15) return item;
  if (item.calories === 0 && fromMacros === 0) return item;
  return { ...item, calories: Math.round(fromMacros) };
}

export function scaleItem(item: MealItem, newGrams: number): MealItem {
  const f = item.grams > 0 ? newGrams / item.grams : 0;
  return {
    ...item,
    grams: newGrams,
    calories: Math.round(item.calories * f),
    protein_g: r1(item.protein_g * f),
    carbs_g: r1(item.carbs_g * f),
    fat_g: r1(item.fat_g * f),
  };
}

export function sumItems(items: MealItem[]): Totals {
  const t = items.reduce(
    (a, i) => ({ calories: a.calories + i.calories, protein_g: a.protein_g + i.protein_g, carbs_g: a.carbs_g + i.carbs_g, fat_g: a.fat_g + i.fat_g }),
    { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  );
  return { calories: Math.round(t.calories), protein_g: r1(t.protein_g), carbs_g: r1(t.carbs_g), fat_g: r1(t.fat_g) };
}

export function isRuleOf10(protein_g: number, calories: number): boolean {
  return calories > 0 && protein_g * 10 >= calories;
}
