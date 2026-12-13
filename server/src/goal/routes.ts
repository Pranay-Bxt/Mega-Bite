import type { Hono } from 'hono';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/open.js';
import { getSettings, updateSettings } from '../db/settings.js';
import { addDays, dayBrief } from '../day/summary.js';
import { bmr, formulaMaintenance, goalFor, measuredMaintenance, pace, type Profile } from '../domain/goal.js';
import { DateStr } from '../validation.js';
import { allWeighIns, trendOnOrBefore } from '../weight/repo.js';

export const WINDOW_DAYS = 21;
export const CHECK_IN_DAYS = 21;
const r2 = (n: number) => Math.round(n * 100) / 100;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

function measured(db: Db, today: string) {
  const end = addDays(today, -1); // today is still being eaten
  const start = addDays(end, -(WINDOW_DAYS - 1));
  const days = Array.from({ length: WINDOW_DAYS }, (_, i) => dayBrief(db, addDays(start, i)))
    .map((d) => ({ calories: d.status === 'none' ? null : d.calories, exercise: d.exercise_kcal }));
  // Start from the trend at the window's first day; if weigh-ins began later in the window, from the first one.
  let from = trendOnOrBefore(db, start);
  if (!from) {
    const first = allWeighIns(db).find((w) => w.date_str > start && w.date_str <= end);
    from = first ? trendOnOrBefore(db, first.date_str) : null;
  }
  const to = trendOnOrBefore(db, end);
  const fromDate = from ? (from.date_str < start ? start : from.date_str) : null;
  // Needs a weigh-in inside the window after the starting point, at least 2 weeks apart.
  const span = fromDate ? daysBetween(fromDate, end) : 0;
  const ok = !!(from && to && fromDate && to.date_str > fromDate && span >= 14);
  return measuredMaintenance(days, ok ? from!.ema_kg : null, ok ? to!.ema_kg : null, span);
}

export function goalStatus(db: Db, today: string) {
  const s = getSettings(db);
  const trend = trendOnOrBefore(db, today);
  const weight = r2(trend?.ema_kg ?? s.weightKg);
  const profile: Profile = { sex: s.sex, age: s.age, heightCm: s.heightCm, activity: s.activity };
  const formula = formulaMaintenance(profile, weight);
  const m = measured(db, today);
  const daysSince = s.goalSetOn ? daysBetween(s.goalSetOn, today) : null;
  const base = 'kcal' in m ? { maintenance: m.kcal, source: 'measured' as const } : formula !== null ? { maintenance: formula, source: 'formula' as const } : null;
  return {
    today, weight_kg: weight,
    profile_complete: formula !== null,
    bmr: bmr(profile, weight), formula, measured: m,
    current: {
      mode: s.goalMode, amount: s.targetDeficitKcal, goal: s.dailyCalorieGoal, maintenance: s.maintenanceKcal,
      set_on: s.goalSetOn, start_kg: s.goalStartKg, days_since: daysSince,
      change_kg: s.goalStartKg !== null && trend ? r2(trend.ema_kg - s.goalStartKg) : null,
      pace: pace(s.goalMode, s.targetDeficitKcal),
    },
    check_in_due: daysSince !== null && daysSince >= CHECK_IN_DAYS,
    suggestion: base && { ...base, goal: goalFor(base.maintenance, s.goalMode, s.targetDeficitKcal) },
  };
}

const ApplyBody = z.object({
  maintenance: z.number().int().min(1000).max(6000),
  mode: z.enum(['cut', 'maintain', 'gain']),
  amount: z.number().int().min(0).max(1500),
  today: DateStr,
}).strict();

export function registerGoalRoutes(app: Hono, { db }: AppDeps) {
  app.get('/api/goal', (c) => {
    const today = c.req.query('today');
    if (!today || !DateStr.safeParse(today).success) return c.json({ error: 'today=YYYY-MM-DD required' }, 400);
    return c.json(goalStatus(db, today));
  });

  app.post('/api/goal/apply', async (c) => {
    const body = ApplyBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'Check the maintenance, plan and amount.' }, 400);
    const { maintenance, mode, amount, today } = body.data;
    const goal = goalFor(maintenance, mode, amount);
    if (goal < 800 || goal > 6000) return c.json({ error: `A daily goal of ${goal} kcal is out of range.` }, 400);
    updateSettings(db, {
      dailyCalorieGoal: goal, maintenanceKcal: maintenance, goalMode: mode, targetDeficitKcal: amount,
      goalSetOn: today, goalStartKg: trendOnOrBefore(db, today)?.ema_kg ?? getSettings(db).weightKg,
    });
    return c.json(goalStatus(db, today));
  });
}
