import type { Hono } from 'hono';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { updateSettings } from '../db/settings.js';
import { emaSeries } from '../domain/weight.js';
import { DateStr } from '../validation.js';
import { allWeighIns, latestWeighInDate, upsertWeight } from './repo.js';

const Body = z.object({ date_str: DateStr, weight_kg: z.number().finite().min(20).max(300) }).strict();

const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

export function registerWeightRoutes(app: Hono, { db }: AppDeps) {
  app.post('/api/weight', async (c) => {
    const p = Body.safeParse(await c.req.json().catch(() => null));
    if (!p.success) return c.json({ error: 'invalid weight', issues: p.error.issues }, 400);
    const { date_str, weight_kg } = p.data;
    db.sqlite.transaction(() => {
      upsertWeight(db, date_str, weight_kg);
      if (latestWeighInDate(db) === date_str) updateSettings(db, { weightKg: weight_kg });
    })();
    return c.json({ ok: true }, 201);
  });

  app.get('/api/weight', (c) => {
    const days = Math.min(3650, Math.max(1, Number(c.req.query('days') ?? 90) || 90));
    const series = emaSeries(allWeighIns(db));
    const last = series[series.length - 1];
    const from = last ? addDays(last.date_str, -(days - 1)) : '';
    return c.json({ series: series.filter((s) => s.date_str >= from) });
  });
}
