import type { Hono } from 'hono';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/open.js';
import { getSettings } from '../db/settings.js';
import { addDays } from '../day/summary.js';
import { DateStr, IsoWithOffset } from '../validation.js';

export const PACE_DAYS = 14;
const r1 = (n: number) => Math.round(n * 10) / 10;

export type GoalView = { id: number; name: string; target_hours: number; hours: number; pct: number; hours_left: number; eta: string | null; done: boolean };

/** Every goal with its hours, % (capped at 100), hours to go and a finish date at the last 14 days' pace. */
export function goalViews(db: Db, today: string): GoalView[] {
  const since = addDays(today, -(PACE_DAYS - 1));
  const rows = db.sqlite.prepare(`
    SELECT g.id, g.name, g.target_hours,
      COALESCE(SUM(s.minutes), 0) AS minutes,
      COALESCE(SUM(CASE WHEN s.date_str BETWEEN ? AND ? THEN s.minutes END), 0) AS recent
    FROM growth_goals g LEFT JOIN growth_sessions s ON s.goal_id = g.id
    GROUP BY g.id ORDER BY g.id`).all(since, today) as any[];
  return rows.map((r) => {
    const hours = r1(r.minutes / 60);
    const left = Math.max(0, r1(r.target_hours - r.minutes / 60));
    const perDay = r.recent / 60 / PACE_DAYS;
    const done = left <= 0;
    return {
      id: r.id, name: r.name, target_hours: r.target_hours, hours,
      pct: Math.min(100, Math.floor((r.minutes / 60 / r.target_hours) * 100)),
      hours_left: left, done,
      eta: done || perDay <= 0 ? null : addDays(today, Math.ceil(left / perDay)),
    };
  });
}

export function minutesOn(db: Db, date: string): number {
  return (db.sqlite.prepare('SELECT COALESCE(SUM(minutes), 0) m FROM growth_sessions WHERE date_str = ?').get(date) as any).m;
}

const GoalBody = z.object({ name: z.string().trim().min(1).max(60), target_hours: z.number().positive().max(10000) }).strict();
const SessionBody = z.object({
  goal_id: z.number().int(), date_str: DateStr, minutes: z.number().int().min(1).max(1440),
  note: z.string().max(300).optional(), logged_at: IsoWithOffset,
}).strict();

export function registerGrowthRoutes(app: Hono, { db }: AppDeps) {
  app.get('/api/growth', (c) => {
    const today = c.req.query('today');
    if (!today || !DateStr.safeParse(today).success) return c.json({ error: 'today=YYYY-MM-DD required' }, 400);
    return c.json({
      goals: goalViews(db, today),
      today_minutes: minutesOn(db, today),
      daily_target_minutes: getSettings(db).growthDailyMinutes,
      sessions_today: db.sqlite.prepare(`SELECT s.id, s.goal_id, g.name AS goal_name, s.minutes, s.note, s.logged_at
        FROM growth_sessions s JOIN growth_goals g ON g.id = s.goal_id WHERE s.date_str = ? ORDER BY s.logged_at`).all(today),
      // The last 7 days, so time logged on the wrong day or with a typo can still be found and deleted.
      sessions_recent: db.sqlite.prepare(`SELECT s.id, s.goal_id, g.name AS goal_name, s.date_str, s.minutes, s.note, s.logged_at
        FROM growth_sessions s JOIN growth_goals g ON g.id = s.goal_id WHERE s.date_str BETWEEN ? AND ?
        ORDER BY s.date_str DESC, s.logged_at DESC`).all(addDays(today, -6), today),
    });
  });

  app.post('/api/growth/goals', async (c) => {
    const b = GoalBody.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ error: 'Give the goal a name and a target in hours.' }, 400);
    const id = db.sqlite.prepare('INSERT INTO growth_goals (name, target_hours, created_at) VALUES (?, ?, ?)')
      .run(b.data.name, b.data.target_hours, new Date().toISOString()).lastInsertRowid;
    return c.json({ goal: { id: Number(id), ...b.data } }, 201);
  });

  app.patch('/api/growth/goals/:id', async (c) => {
    const b = GoalBody.partial().safeParse(await c.req.json().catch(() => null));
    if (!b.success || !Object.keys(b.data).length) return c.json({ error: 'Nothing to change.' }, 400);
    const cur = db.sqlite.prepare('SELECT * FROM growth_goals WHERE id = ?').get(Number(c.req.param('id'))) as any;
    if (!cur) return c.json({ error: 'not found' }, 404);
    const next = { name: b.data.name ?? cur.name, target_hours: b.data.target_hours ?? cur.target_hours };
    db.sqlite.prepare('UPDATE growth_goals SET name = ?, target_hours = ? WHERE id = ?').run(next.name, next.target_hours, cur.id);
    return c.json({ goal: { id: cur.id, ...next } });
  });

  app.delete('/api/growth/goals/:id', (c) => {
    const id = Number(c.req.param('id'));
    const n = db.sqlite.transaction(() => {
      db.sqlite.prepare('DELETE FROM growth_sessions WHERE goal_id = ?').run(id);
      return db.sqlite.prepare('DELETE FROM growth_goals WHERE id = ?').run(id).changes;
    })();
    return n ? c.body(null, 204) : c.json({ error: 'not found' }, 404);
  });

  app.post('/api/growth/sessions', async (c) => {
    const b = SessionBody.safeParse(await c.req.json().catch(() => null));
    if (!b.success) return c.json({ error: 'Pick a goal and how long you spent.' }, 400);
    if (!db.sqlite.prepare('SELECT 1 FROM growth_goals WHERE id = ?').get(b.data.goal_id)) return c.json({ error: 'That goal no longer exists.' }, 404);
    const { goal_id, date_str, minutes, note, logged_at } = b.data;
    const id = db.sqlite.prepare('INSERT INTO growth_sessions (goal_id, date_str, minutes, note, logged_at) VALUES (?, ?, ?, ?, ?)')
      .run(goal_id, date_str, minutes, note?.trim() || null, logged_at).lastInsertRowid;
    return c.json({ session: { id: Number(id), goal_id, date_str, minutes, note: note?.trim() || null, logged_at } }, 201);
  });

  app.delete('/api/growth/sessions/:id', (c) => {
    const n = db.sqlite.prepare('DELETE FROM growth_sessions WHERE id = ?').run(Number(c.req.param('id'))).changes;
    return n ? c.body(null, 204) : c.json({ error: 'not found' }, 404);
  });
}
