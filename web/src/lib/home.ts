import type { Meal } from '../api';
import type { MealType } from './mealType';
import { addDays } from './dates';

/** The Sunday that ends the Monday-first week containing the date. */
export function weekEnd(date: string): string {
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, (7 - dow) % 7);
}

export function kcalShort(n: number): string {
  if (n <= 0) return '–';
  if (n < 1000) return String(Math.round(n));
  const k = Math.round(n / 100) / 10;
  return `${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
}

const ORDER: { type: MealType; label: string }[] = [
  { type: 'breakfast', label: 'Breakfast' }, { type: 'lunch', label: 'Lunch' },
  { type: 'snack', label: 'Snacks' }, { type: 'dinner', label: 'Dinner' },
];

/** Meals under Breakfast, Lunch, Snacks, Dinner, oldest first; subtotals count finished meals only. */
export function groupMeals(meals: Meal[], showEmpty: boolean) {
  return ORDER.map(({ type, label }) => {
    const ms = meals.filter((m) => m.meal_type === type).sort((a, b) => Date.parse(a.logged_at) - Date.parse(b.logged_at));
    return { type, label, meals: ms, calories: ms.filter((m) => m.status === 'ready').reduce((a, m) => a + m.calories, 0) };
  }).filter((g) => showEmpty || g.meals.length > 0);
}
