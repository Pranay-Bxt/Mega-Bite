import type { Db } from '../db/open.js';
import { getSettings } from '../db/settings.js';
import { allowance } from '../domain/exercise.js';
import { KCAL_PER_KG } from '../domain/goal.js';
import { planOn } from '../goal/history.js';
import { listMealsForDate } from '../meals/repo.js';
import { weightForDate } from '../weight/repo.js';
import { listWorkoutsForDate } from '../workouts/repo.js';

export type DayStatus = 'hit' | 'miss' | 'none';
export type DayBrief = {
  date: string; calories: number; protein_g: number; allowance: number; exercise_kcal: number;
  status: DayStatus; workouts: number; weight_kg: number | null; ema_kg: number | null;
  /** Maintenance in use + eaten-back exercise − eaten; null when nothing is logged or no maintenance is set. */
  deficit: number | null;
  workout_types: string[];
};

const r1 = (n: number) => Math.round(n * 10) / 10;
/** Spec §5.17: a day with a ready meal is a hit when eaten is within 150 kcal of its allowance; no ready meal is "no data". */
export const HIT_MARGIN_KCAL = 150;

export function dayBrief(db: Db, date: string): DayBrief {
  const s = getSettings(db);
  const ready = listMealsForDate(db, date).filter((m) => m.status === 'ready');
  const workouts = listWorkoutsForDate(db, date);
  const exercise = workouts.reduce((a, w) => a + w.calories_burned, 0);
  const plan = planOn(db, date);
  const allow = allowance(plan.goal, exercise, s.eatBackPct);
  const calories = ready.reduce((a, m) => a + m.calories, 0);
  const w = weightForDate(db, date);
  return {
    date, calories, protein_g: r1(ready.reduce((a, m) => a + m.protein_g, 0)), allowance: allow, exercise_kcal: exercise,
    status: !ready.length ? 'none' : Math.abs(calories - allow) <= HIT_MARGIN_KCAL ? 'hit' : 'miss',
    deficit: ready.length && plan.maintenance !== null ? plan.maintenance + (allow - plan.goal) - calories : null,
    workouts: workouts.length, workout_types: [...new Set(workouts.map((w) => w.activity_type))], weight_kg: w?.weight_kg ?? null, ema_kg: w ? Math.round(w.ema_kg * 100) / 100 : null,
  };
}

export const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

export function monthBriefs(db: Db, year: number, month: number): DayBrief[] {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return Array.from({ length: days }, (_, i) => dayBrief(db, `${year}-${pad(month)}-${pad(i + 1)}`));
}

/** Month view totals: the deficit summed over finished logged days (before `today`), and the fat it stands for. */
export function monthTotals(all: DayBrief[], today?: string) {
  const days = today ? all.filter((d) => d.date < today) : all;
  const withDeficit = days.filter((d) => d.deficit !== null);
  const total = withDeficit.reduce((a, d) => a + d.deficit!, 0);
  return {
    logged_days: days.filter((d) => d.status !== 'none').length,
    total_deficit: withDeficit.length ? total : null,
    fat_kg: withDeficit.length ? Math.round((total / KCAL_PER_KG) * 100) / 100 : null,
  };
}

/** `today`, when given, is still being eaten: it keeps its bar but stays out of the averages. */
export function weekSummary(db: Db, end: string, today?: string) {
  const days = Array.from({ length: 7 }, (_, i) => dayBrief(db, addDays(end, i - 6)));
  const logged = days.filter((d) => d.status !== 'none' && (!today || d.date < today));
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const emas = days.filter((d) => d.ema_kg !== null).map((d) => d.ema_kg!);
  return {
    end, days,
    logged_days: logged.length,
    workout_days: days.filter((d) => d.workouts > 0).length,
    avg_calories: Math.round(avg(logged.map((d) => d.calories))),
    avg_protein_g: r1(avg(logged.map((d) => d.protein_g))),
    avg_under_allowance: Math.round(avg(logged.map((d) => d.allowance - d.calories))),
    weight_change_kg: emas.length >= 2 ? Math.round((emas[emas.length - 1] - emas[0]) * 100) / 100 : null,
  };
}
