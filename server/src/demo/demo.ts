import { randomUUID } from 'node:crypto';
import type { Db } from '../db/open.js';
import { getSettings, updateSettings } from '../db/settings.js';
import { exerciseKcal } from '../domain/exercise.js';
import { addDays, dayBrief } from '../day/summary.js';
import { insertWorkout } from '../workouts/repo.js';

type I = [name: string, grams: number, kcal: number, p: number, c: number, f: number];
type Tpl = { summary: string; items: I[] };

const B: Tpl[] = [
  { summary: 'Oats with milk and banana', items: [['rolled oats', 60, 233, 8.1, 40.3, 4.2], ['milk', 250, 155, 8, 12, 8.3], ['banana', 118, 105, 1.3, 27, 0.4]] },
  { summary: 'Eggs on toast', items: [['eggs', 100, 143, 12.6, 0.7, 9.5], ['white bread', 50, 133, 3.8, 25.3, 1.6], ['butter', 5, 36, 0, 0, 4.1]] },
  { summary: 'Skyr with blueberries', items: [['skyr', 250, 158, 27.5, 10, 0.5], ['blueberries', 100, 57, 0.7, 14.5, 0.3], ['honey', 15, 46, 0, 12.4, 0]] },
];
const L: Tpl[] = [
  { summary: 'Chicken and rice', items: [['chicken breast', 180, 297, 55.8, 0, 6.5], ['cooked rice', 150, 195, 4, 42.9, 0.4], ['olive oil', 5, 44, 0, 0, 5]] },
  { summary: 'Tuna wrap', items: [['flour tortilla', 70, 218, 5.8, 35.6, 5.6], ['tuna', 120, 139, 30.5, 0, 1], ['mixed salad', 80, 12, 1, 2, 0.2], ['light mayonnaise', 15, 50, 0.1, 1.4, 5]] },
  { summary: 'Beef burrito bowl', items: [['lean beef mince', 150, 375, 39, 0, 23], ['cooked rice', 150, 195, 4, 42.9, 0.4], ['black beans', 100, 132, 8.9, 23.7, 0.5], ['salsa', 50, 18, 0.8, 3.5, 0.1]] },
];
const D: Tpl[] = [
  { summary: 'Salmon, potatoes, broccoli', items: [['salmon', 150, 309, 33, 0, 18.5], ['boiled potatoes', 250, 218, 4.7, 50, 0.3], ['broccoli', 150, 53, 3.6, 10.6, 0.6]] },
  { summary: 'Chicken pesto pasta', items: [['cooked pasta', 250, 393, 14.5, 76.8, 2.3], ['chicken breast', 150, 248, 46.5, 0, 5.4], ['pesto', 30, 140, 1.8, 1.8, 14]] },
  { summary: 'Turkey chili with rice', items: [['turkey mince', 200, 340, 40, 0, 20], ['kidney beans', 150, 198, 13.4, 35.6, 0.8], ['chopped tomatoes', 200, 36, 1.8, 7.8, 0.2], ['cooked rice', 120, 156, 3.2, 34.3, 0.3]] },
];
const PIZZA: Tpl = { summary: 'Pizza night', items: [['pepperoni pizza', 300, 798, 33, 99, 30], ['cola', 330, 139, 0, 35, 0], ['vanilla ice cream', 200, 414, 7, 47.2, 22]] };
const SNACKS: Tpl[] = [
  { summary: 'Protein shake', items: [['whey protein', 30, 120, 24, 3, 1.5], ['milk', 300, 186, 9.6, 14.4, 10]] },
  { summary: 'Apple and peanut butter', items: [['apple', 182, 95, 0.5, 25, 0.3], ['peanut butter', 20, 118, 5, 4, 10]] },
];
/** 22 days, so measured maintenance (21 days before today) and the 3-week re-check both have data. */
const DAYS = 22;
/** Oldest first; today (last) ends at exactly 90.0 kg. */
const WEIGHTS = [92.1, 92.3, 91.9, 92.0, 91.7, 91.8, 91.5, 91.6, 91.2, 91.3, 91.1, 90.9, 91.0, 90.7, 90.8, 90.5, 90.6, 90.3, 90.4, 90.2, 90.1, 90.0];
/** By position in the week, so the training calendar shows a steady pattern. */
const WORKOUTS: Record<number, [type: string, mins: number, met: number]> = { 0: ['gym', 60, 4.5], 2: ['football', 90, 8.5], 3: ['gym', 60, 4.5], 5: ['football', 90, 8.5], 6: ['running', 30, 9.5] };
/** Learning: [goal, minutes] per day by position in the week. */
const LEARN: Record<number, [string, number][]> = {
  0: [['Learn Rust', 60]], 1: [['Learn Rust', 45], ['Portfolio website', 60]], 2: [['Learn Rust', 75]],
  3: [['Portfolio website', 90]], 4: [['Learn Rust', 30]], 5: [], 6: [['Learn Rust', 60], ['Portfolio website', 30]],
};
const GOALS: [name: string, hours: number][] = [['Learn Rust', 100], ['Portfolio website', 80], ['React Native course', 30]];
/** Earlier work, before the demo window: [goal, days before the window, minutes]. */
const EARLIER: [string, number, number][] = [
  ['Portfolio website', 33, 900], ['Portfolio website', 30, 900], ['Portfolio website', 27, 900], ['Portfolio website', 24, 360],
  ['React Native course', 50, 600], ['React Native course', 45, 600], ['React Native course', 40, 600],
];
const FOODS: [name: string, serving: number, kcal: number, p: number, c: number, f: number][] = [
  ['Skyr natural', 150, 63, 11, 4, 0.2], ['Protein bar, chocolate', 60, 360, 33, 35, 10],
];
/** How far from the allowance each topped-up day lands (kcal), so the week looks lived-in, not exact. */
const JITTER = [-60, 40, -20, 80, -100, 30, 10];
const PROFILE = { sex: 'male' as const, age: 21, heightCm: 180, activity: 'desk' as const };
const CUT = 500;

const r1 = (n: number) => Math.round(n * 10) / 10;

function offset(): string {
  const m = -new Date().getTimezoneOffset();
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  return `${m >= 0 ? '+' : '-'}${pad(m / 60)}:${pad(m % 60)}`;
}

function mark(db: Db, kind: string, key: string | number) {
  db.sqlite.prepare('INSERT OR IGNORE INTO demo_marks (kind, key) VALUES (?, ?)').run(kind, String(key));
}

function insertMeal(db: Db, date: string, time: string, type: string, t: Tpl): void {
  const items = t.items.map(([name, grams, calories, protein_g, carbs_g, fat_g]) =>
    ({ name, display_label: `${name} (${grams}g)`, state: 'cooked', grams, source: 'manual', calories, protein_g, carbs_g, fat_g }));
  const sum = (k: 'calories' | 'protein_g' | 'carbs_g' | 'fat_g') => items.reduce((a, i) => a + i[k], 0);
  const r = db.sqlite.prepare(
    `INSERT INTO meal_logs (client_id, date_str, logged_at, meal_type, entry_mode, user_note, food_summary, items_json, calories, protein_g, carbs_g, fat_g, status, ai_confidence)
     VALUES (?, ?, ?, ?, 'text', NULL, ?, ?, ?, ?, ?, ?, 'ready', 'high')`,
  ).run(randomUUID(), date, `${date}T${time}:00${offset()}`, type, t.summary, JSON.stringify(items), sum('calories'), r1(sum('protein_g')), r1(sum('carbs_g')), r1(sum('fat_g')));
  mark(db, 'meal', Number(r.lastInsertRowid));
}

/** Removes exactly the rows an earlier seedDemo added. */
export function clearDemo(db: Db) {
  const marks = db.sqlite.prepare('SELECT kind, key FROM demo_marks').all() as { kind: string; key: string }[];
  const n = { meals: 0, workouts: 0, weights: 0 };
  db.sqlite.transaction(() => {
    for (const m of marks) {
      if (m.kind === 'meal') n.meals += db.sqlite.prepare('DELETE FROM meal_logs WHERE id = ?').run(Number(m.key)).changes;
      if (m.kind === 'workout') n.workouts += db.sqlite.prepare('DELETE FROM workout_logs WHERE id = ?').run(Number(m.key)).changes;
      if (m.kind === 'growth_goal') {
        db.sqlite.prepare('DELETE FROM growth_sessions WHERE goal_id = ?').run(Number(m.key));
        db.sqlite.prepare('DELETE FROM growth_goals WHERE id = ?').run(Number(m.key));
      }
      if (m.kind === 'food') db.sqlite.prepare('DELETE FROM saved_foods WHERE id = ?').run(Number(m.key));
      if (m.kind === 'plan') db.sqlite.prepare('DELETE FROM goal_history WHERE set_on = ?').run(m.key);
      if (m.kind === 'weight') {
        // Only if it is still the demo value: a weigh-in the user logged over it is theirs.
        if (m.key.startsWith('{')) {
          const w = JSON.parse(m.key) as { date: string; kg: number; at: string };
          n.weights += db.sqlite.prepare('DELETE FROM weight_logs WHERE date_str = ? AND weight_kg = ? AND logged_at = ?').run(w.date, w.kg, w.at).changes;
        } else {
          // Marks from the first version hold only the date; demo weigh-ins were always stamped 07:30 local.
          n.weights += db.sqlite.prepare("DELETE FROM weight_logs WHERE date_str = ? AND logged_at LIKE ? || 'T07:30:00%'").run(m.key, m.key).changes;
        }
      }
    }
    // Settings the demo filled in go back to what they were.
    const snap = marks.find((m) => m.kind === 'settings');
    if (snap) updateSettings(db, JSON.parse(snap.key));
    const prev = marks.find((m) => m.kind === 'settings_weight');
    if (prev) {
      const latest = db.sqlite.prepare('SELECT weight_kg FROM weight_logs ORDER BY date_str DESC LIMIT 1').get() as any;
      updateSettings(db, { weightKg: latest ? latest.weight_kg : Number(prev.key) });
    }
    db.sqlite.prepare('DELETE FROM demo_marks').run();
  })();
  return n;
}

/**
 * Three weeks of meals, workouts and weigh-ins ending on `today`, plus growth goals with logged time, a running
 * 30-day challenge, a cut plan, a profile, saved foods and a starred meal. Settings you already set are left alone.
 * Re-running replaces the previous demo rows; clearDemo removes them all.
 */
export function seedDemo(db: Db, today: string) {
  clearDemo(db);
  const n = { meals: 0, workouts: 0, weights: 0 };
  db.sqlite.transaction(() => {
    const start = addDays(today, -(DAYS - 1));
    const goalId: Record<string, number> = {};
    for (const [name, hours] of GOALS) {
      const g = db.sqlite.prepare('INSERT INTO growth_goals (name, target_hours, created_at) VALUES (?, ?, ?)').run(name, hours, `${addDays(start, -60)}T12:00:00${offset()}`);
      goalId[name] = Number(g.lastInsertRowid);
      mark(db, 'growth_goal', goalId[name]);
    }
    const session = (goal: string, date: string, minutes: number) => db.sqlite.prepare(
      'INSERT INTO growth_sessions (goal_id, date_str, minutes, note, logged_at) VALUES (?, ?, ?, NULL, ?)',
    ).run(goalId[goal], date, minutes, `${date}T21:00:00${offset()}`);
    for (const [goal, before, minutes] of EARLIER) session(goal, addDays(start, -before), minutes);
    for (const [name, serving, kcal, p, c, f] of FOODS) {
      const r = db.sqlite.prepare(`INSERT INTO saved_foods (name, brand, default_serving_g, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, created_at)
        VALUES (?, NULL, ?, ?, ?, ?, ?, ?)`).run(name, serving, kcal, p, c, f, `${start}T12:00:00${offset()}`);
      mark(db, 'food', Number(r.lastInsertRowid));
    }

    for (let i = 0; i < DAYS; i++) {
      const date = addDays(today, i - (DAYS - 1));
      const isToday = i === DAYS - 1;
      const wd = i % 7;
      insertMeal(db, date, '08:10', 'breakfast', B[i % 3]); n.meals++;
      insertMeal(db, date, '13:05', 'lunch', L[(i + 1) % 3]); n.meals++;
      if (!isToday) { insertMeal(db, date, '19:40', 'dinner', wd === 4 ? PIZZA : D[(i + 2) % 3]); n.meals++; }
      if (i % 2 === 0 && !isToday) { insertMeal(db, date, '16:30', 'snack', SNACKS[(i / 2) % 2]); n.meals++; }
      for (const [goal, minutes] of LEARN[wd]) session(goal, date, isToday ? Math.round(minutes * 0.75) : minutes);

      const real = db.sqlite.prepare('SELECT 1 FROM weight_logs WHERE date_str = ?').get(date);
      if (!real) {
        const at = `${date}T07:30:00${offset()}`;
        db.sqlite.prepare('INSERT INTO weight_logs (date_str, weight_kg, logged_at) VALUES (?, ?, ?)').run(date, WEIGHTS[i], at);
        mark(db, 'weight', JSON.stringify({ date, kg: WEIGHTS[i], at })); n.weights++;
      }
      const w = WORKOUTS[wd];
      if (w) {
        const kg = WEIGHTS[i];
        const row = insertWorkout(db, {
          date_str: date, logged_at: `${date}T18:00:00${offset()}`, activity_type: w[0], duration_mins: w[1], met_value: w[2],
          calories_burned: exerciseKcal(w[2], kg, w[1]), is_manual_override: false, notes: null,
        });
        mark(db, 'workout', row.id); n.workouts++;
      }
    }
    // Star one usual meal so the one-tap row has a favourite.
    db.sqlite.prepare(`UPDATE meal_logs SET is_favorite = 1 WHERE food_summary = 'Chicken and rice'
      AND id IN (SELECT CAST(key AS INTEGER) FROM demo_marks WHERE kind = 'meal')`).run();

    // Profile, cut plan and challenge: only the ones you haven't set yourself. The old values are kept for clearDemo.
    const s = getSettings(db);
    const patch: Record<string, unknown> = {};
    if (s.sex === null && s.age === null && s.heightCm === null && s.activity === null) Object.assign(patch, PROFILE);
    const hasPlan = s.goalSetOn !== null || db.sqlite.prepare('SELECT 1 FROM goal_history LIMIT 1').get();
    if (!hasPlan) {
      const maintenance = 2650;
      Object.assign(patch, { goalMode: 'cut', targetDeficitKcal: CUT, maintenanceKcal: maintenance, dailyCalorieGoal: maintenance - CUT, goalSetOn: start, goalStartKg: WEIGHTS[0] });
      db.sqlite.prepare('INSERT INTO goal_history (set_on, maintenance_kcal, goal_kcal) VALUES (?, ?, ?)').run(start, maintenance, maintenance - CUT);
      mark(db, 'plan', start);
    }
    if (s.challengeStart === null) Object.assign(patch, { challengeStart: addDays(today, -11), challengeDays: 30 });
    if (Object.keys(patch).length) {
      const old = Object.fromEntries(Object.keys(patch).map((k) => [k, (s as any)[k]]));
      mark(db, 'settings', JSON.stringify(old));
      updateSettings(db, patch as any);
    }

    // Most past days land near their allowance with an evening snack; pizza day stays over on purpose.
    for (let i = 0; i < DAYS - 1; i++) {
      if (i % 7 === 4) continue;
      const date = addDays(today, i - (DAYS - 1));
      const b = dayBrief(db, date);
      const want = b.allowance + JITTER[i % 7] - b.calories;
      if (want < 120) continue;
      const g = Math.round(want / 1.5);
      const kcal = Math.round(g * 1.5);
      insertMeal(db, date, '21:15', 'snack', { summary: 'Greek yogurt and granola', items: [['greek yogurt with granola', g, kcal, r1(g * 0.08), r1(g * 0.16), r1(g * 0.055)]] });
      n.meals++;
    }

    const latest = (db.sqlite.prepare('SELECT date_str, weight_kg FROM weight_logs ORDER BY date_str DESC LIMIT 1').get() as any);
    if (latest && latest.weight_kg !== getSettings(db).weightKg) {
      mark(db, 'settings_weight', getSettings(db).weightKg); // put back by clearDemo
      updateSettings(db, { weightKg: latest.weight_kg });
    }
  })();
  return n;
}
