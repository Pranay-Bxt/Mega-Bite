import type { Hono } from 'hono';
import type { AppDeps } from '../app.js';
import { getSettings } from '../db/settings.js';
import { allowance } from '../domain/exercise.js';
import { listMealsForDate } from '../meals/repo.js';
import { DateStr } from '../validation.js';
import { weightForDate } from '../weight/repo.js';
import { listWorkoutsForDate } from '../workouts/repo.js';
import { monthBriefs, monthTotals, weekSummary } from './summary.js';

const r1 = (n: number) => Math.round(n * 10) / 10;

export function registerDayRoutes(app: Hono, { db }: AppDeps) {
  app.get('/api/day/:date', (c) => {
    const date = c.req.param('date');
    if (!DateStr.safeParse(date).success) return c.json({ error: 'bad date' }, 400);
    const settings = getSettings(db);
    const meals = listMealsForDate(db, date);
    const ready = meals.filter((m) => m.status === 'ready');
    const totals = {
      calories: ready.reduce((a, m) => a + m.calories, 0),
      protein_g: r1(ready.reduce((a, m) => a + m.protein_g, 0)),
      carbs_g: r1(ready.reduce((a, m) => a + m.carbs_g, 0)),
      fat_g: r1(ready.reduce((a, m) => a + m.fat_g, 0)),
    };
    const workouts = listWorkoutsForDate(db, date);
    const exerciseKcal = workouts.reduce((a, w) => a + w.calories_burned, 0);
    const allow = allowance(settings.dailyCalorieGoal, exerciseKcal, settings.eatBackPct);
    return c.json({
      date, settings, totals, exerciseKcal, allowance: allow, remaining: allow - totals.calories,
      meals, workouts, weight: weightForDate(db, date),
    });
  });

  app.get('/api/calendar/:year/:month', (c) => {
    const year = Number(c.req.param('year')), month = Number(c.req.param('month'));
    if (!/^\d{4}$/.test(c.req.param('year')) || !Number.isInteger(month) || month < 1 || month > 12) return c.json({ error: 'bad month' }, 400);
    const days = monthBriefs(db, year, month);
    const today = c.req.query('today');
    return c.json({ year, month, days, ...monthTotals(days, today && DateStr.safeParse(today).success ? today : undefined) });
  });

  app.get('/api/week/:date', (c) => {
    const date = c.req.param('date');
    if (!DateStr.safeParse(date).success) return c.json({ error: 'bad date' }, 400);
    const today = c.req.query('today');
    return c.json(weekSummary(db, date, today && DateStr.safeParse(today).success ? today : undefined));
  });
}
