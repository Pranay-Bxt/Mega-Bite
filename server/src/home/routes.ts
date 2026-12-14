import type { Hono } from 'hono';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/open.js';
import { getSettings } from '../db/settings.js';
import { addDays, dayBrief } from '../day/summary.js';
import { minutesOn } from '../growth/routes.js';
import { DateStr } from '../validation.js';

/** Spec §5.18: the three daily checks. */
export function dayChecks(db: Db, date: string) {
  const d = dayBrief(db, date);
  const target = getSettings(db).growthDailyMinutes;
  const minutes = minutesOn(db, date);
  const nutrition = { status: d.status === 'none' ? 'none' : d.status === 'hit' ? 'green' : 'off', kcal: d.calories, allowance: d.allowance } as const;
  const training = { done: d.workouts > 0, types: d.workout_types };
  const upskilling = { minutes, target, done: minutes >= target };
  return { date, nutrition, training, upskilling, greens: (nutrition.status === 'green' ? 1 : 0) + (training.done ? 1 : 0) + (upskilling.done ? 1 : 0) };
}

/** The 7 days ending `today` (so a Monday still shows a full week): each day's deficit, learning by goal and training. */
export function weekDetail(db: Db, today: string) {
  const first = addDays(today, -6);
  const byGoal = db.sqlite.prepare(`SELECT g.name, SUM(s.minutes) AS minutes FROM growth_sessions s JOIN growth_goals g ON g.id = s.goal_id
    WHERE s.date_str = ? GROUP BY g.id ORDER BY minutes DESC, g.name`);
  const trainMins = db.sqlite.prepare('SELECT COALESCE(SUM(duration_mins), 0) AS m FROM workout_logs WHERE date_str = ?');
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(first, i);
    const d = dayBrief(db, date);
    const c = dayChecks(db, date);
    return {
      date,
      future: date > today,
      nutrition: { ...c.nutrition, deficit: d.deficit === null ? null : Math.round(d.deficit) },
      learning: { minutes: c.upskilling.minutes, target: c.upskilling.target, done: c.upskilling.done, goals: byGoal.all(date) as { name: string; minutes: number }[] },
      training: { done: c.training.done, types: c.training.types, sessions: d.workouts, minutes: (trainMins.get(date) as { m: number }).m },
    };
  });
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export function challenge(db: Db, today: string) {
  const s = getSettings(db);
  if (!s.challengeStart) return null;
  const n = s.challengeDays;
  const elapsed = daysBetween(s.challengeStart, today) + 1;
  const status = elapsed < 1 ? 'upcoming' : elapsed > n ? 'done' : 'active';
  const shown = Math.max(0, Math.min(elapsed, n));
  const grid = Array.from({ length: shown }, (_, i) => {
    const c = dayChecks(db, addDays(s.challengeStart!, i));
    return { date: c.date, greens: c.greens };
  });
  return { start: s.challengeStart, days: n, day: shown, status, full_days: grid.filter((g) => g.greens === 3).length, grid };
}

export function registerHomeRoutes(app: Hono, { db }: AppDeps) {
  app.get('/api/home', (c) => {
    const today = c.req.query('today');
    if (!today || !DateStr.safeParse(today).success) return c.json({ error: 'today=YYYY-MM-DD required' }, 400);
    return c.json({ today: dayChecks(db, today), challenge: challenge(db, today), week: weekDetail(db, today) });
  });
}
