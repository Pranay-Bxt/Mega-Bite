export type MealType = 'breakfast' | 'lunch' | 'snack' | 'dinner';
export const MEAL_TYPES: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner'];

/** 05:00–10:29 breakfast · 10:30–14:59 lunch · 15:00–17:29 snack · 17:30–21:59 dinner · otherwise snack */
export function defaultMealType(d: Date): MealType {
  const m = d.getHours() * 60 + d.getMinutes();
  if (m >= 5 * 60 && m < 10 * 60 + 30) return 'breakfast';
  if (m >= 10 * 60 + 30 && m < 15 * 60) return 'lunch';
  if (m >= 17 * 60 + 30 && m < 22 * 60) return 'dinner';
  return 'snack';
}
