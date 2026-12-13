import { describe, it, expect } from 'vitest';
import { groupMeals, kcalShort, weekEnd } from './home';

const meal = (id: number, meal_type: string, logged_at: string, calories: number, status = 'ready') =>
  ({ id, meal_type, logged_at, calories, status }) as any;

describe('home helpers', () => {
  it('finds the Sunday that ends the week of a date', () => {
    expect(weekEnd('2026-12-13')).toBe('2026-12-13'); // a Sunday
    expect(weekEnd('2026-12-07')).toBe('2026-12-13'); // Monday
    expect(weekEnd('2026-12-31')).toBe('2027-01-03');
  });
  it('shortens kcal for the week strip', () => {
    expect(kcalShort(0)).toBe('–');
    expect(kcalShort(850)).toBe('850');
    expect(kcalShort(1949)).toBe('1.9k');
    expect(kcalShort(2000)).toBe('2k');
  });
  it('groups meals Breakfast, Lunch, Snacks, Dinner in time order with ready-only subtotals', () => {
    const groups = groupMeals([
      meal(1, 'dinner', '2026-12-13T19:00:00+01:00', 700),
      meal(2, 'snack', '2026-12-13T16:00:00+01:00', 200),
      meal(3, 'breakfast', '2026-12-13T08:30:00+01:00', 400),
      meal(4, 'snack', '2026-12-13T11:00:00+01:00', 150, 'analyzing'),
      meal(5, 'breakfast', '2026-12-13T07:30:00+01:00', 100),
    ], false);
    expect(groups.map((g) => [g.label, g.meals.map((m) => m.id), g.calories])).toEqual([
      ['Breakfast', [5, 3], 500], ['Snacks', [4, 2], 200], ['Dinner', [1], 700],
    ]);
  });
  it('shows every heading when asked, for today', () => {
    expect(groupMeals([], true).map((g) => g.label)).toEqual(['Breakfast', 'Lunch', 'Snacks', 'Dinner']);
  });
});
