import type { Hono } from 'hono';
import type { AppDeps } from '../app.js';
import { getSettings } from '../db/settings.js';
import { allowance, } from '../domain/exercise.js';
import { sumItems } from '../domain/nutrition.js';
import { listMealsForDate } from '../meals/repo.js';
import { DateStr } from '../validation.js';

export function registerDayRoutes(app: Hono, deps: AppDeps) {
  app.get('/api/day/:date', (c) => {
    const date = c.req.param('date');
    if (!DateStr.safeParse(date).success) return c.json({ error: 'bad date' }, 400);
    const settings = getSettings(deps.db);
    const meals = listMealsForDate(deps.db, date);
    const totals = sumItems(
      meals.filter((m) => m.status === 'ready').map((m) => ({
        name: '', display_label: '', state: 'cooked', grams: 1, source: 'manual',
        calories: m.calories, protein_g: m.protein_g, carbs_g: m.carbs_g, fat_g: m.fat_g,
      })),
    );
    const exerciseKcal = 0;
    const allow = allowance(settings.dailyCalorieGoal, exerciseKcal, settings.eatBackPct);
    return c.json({
      date, settings, totals, exerciseKcal, allowance: allow, remaining: allow - totals.calories,
      meals, workouts: [], weight: null,
    });
  });
}
