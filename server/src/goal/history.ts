import type { Db } from '../db/open.js';
import { getSettings } from '../db/settings.js';

/** Remember each applied plan, so past days keep the maintenance and goal they were eaten under. */
export function recordPlan(db: Db, setOn: string, maintenance: number, goal: number) {
  db.sqlite.prepare(`INSERT INTO goal_history (set_on, maintenance_kcal, goal_kcal) VALUES (?, ?, ?)
    ON CONFLICT(set_on) DO UPDATE SET maintenance_kcal = excluded.maintenance_kcal, goal_kcal = excluded.goal_kcal`).run(setOn, maintenance, goal);
}

/**
 * The plan in force on a date. Before any plan: today's goal and no maintenance. In the current (latest) plan:
 * today's settings, so a goal typed into Settings counts. In an earlier plan: the values stored when it was set.
 */
export function planOn(db: Db, date: string): { maintenance: number | null; goal: number } {
  const s = getSettings(db);
  const row = db.sqlite.prepare('SELECT set_on, maintenance_kcal, goal_kcal FROM goal_history WHERE set_on <= ? ORDER BY set_on DESC LIMIT 1').get(date) as any;
  if (!row) return { maintenance: null, goal: s.dailyCalorieGoal };
  const later = db.sqlite.prepare('SELECT 1 FROM goal_history WHERE set_on > ? LIMIT 1').get(row.set_on);
  return later ? { maintenance: row.maintenance_kcal, goal: row.goal_kcal } : { maintenance: s.maintenanceKcal, goal: s.dailyCalorieGoal };
}
