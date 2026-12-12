import type { Hono } from 'hono';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { ACTIVITY_TYPES, getSettings } from '../db/settings.js';
import { exerciseKcal } from '../domain/exercise.js';
import { DateStr, IsoWithOffset } from '../validation.js';
import { latestWeightOnOrBefore } from '../weight/repo.js';
import { deleteWorkout, getWorkout, insertWorkout } from './repo.js';

const Body = z
  .object({
    date_str: DateStr,
    logged_at: IsoWithOffset,
    activity_type: z.enum(ACTIVITY_TYPES),
    duration_mins: z.number().int().min(1).max(600),
    met_value: z.number().finite().min(1).max(25).optional(),
    calories_override: z.number().int().min(0).max(5000).optional(),
    notes: z.string().max(500).optional(),
  })
  .strict();

export function registerWorkoutRoutes(app: Hono, { db }: AppDeps) {
  app.post('/api/workouts', async (c) => {
    const p = Body.safeParse(await c.req.json().catch(() => null));
    if (!p.success) return c.json({ error: 'invalid workout', issues: p.error.issues }, 400);
    const w = p.data;
    const settings = getSettings(db);
    const met = w.met_value ?? (w.activity_type === 'custom' ? undefined : settings.metDefaults[w.activity_type]);
    if (met === undefined && w.calories_override === undefined) return c.json({ error: 'custom activities need a MET value' }, 400);
    const weight = latestWeightOnOrBefore(db, w.date_str) ?? settings.weightKg;
    const workout = insertWorkout(db, {
      date_str: w.date_str, logged_at: w.logged_at, activity_type: w.activity_type, duration_mins: w.duration_mins,
      met_value: met ?? null,
      calories_burned: w.calories_override ?? exerciseKcal(met!, weight, w.duration_mins),
      is_manual_override: w.calories_override !== undefined,
      notes: w.notes ?? null,
    });
    return c.json({ workout }, 201);
  });

  app.delete('/api/workouts/:id', (c) => {
    const w = getWorkout(db, Number(c.req.param('id')));
    if (!w) return c.json({ error: 'not found' }, 404);
    deleteWorkout(db, w.id);
    return c.body(null, 204);
  });
}
