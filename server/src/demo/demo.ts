import { randomUUID } from 'node:crypto';
import type { Db } from '../db/open.js';
import { getSettings, updateSettings } from '../db/settings.js';
import { exerciseKcal } from '../domain/exercise.js';
import { addDays } from '../day/summary.js';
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
/** Oldest first; today (last) ends at exactly 90.0 kg. */
const WEIGHTS = [91.4, 91.1, 91.2, 90.8, 90.6, 90.5, 90.0];
const WORKOUTS: Record<number, [type: string, mins: number, met: number]> = { 0: ['gym', 60, 4.5], 2: ['football', 90, 8.5], 4: ['gym', 60, 4.5], 5: ['football', 90, 8.5] };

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
    const prev = marks.find((m) => m.kind === 'settings_weight');
    if (prev) {
      const latest = db.sqlite.prepare('SELECT weight_kg FROM weight_logs ORDER BY date_str DESC LIMIT 1').get() as any;
      updateSettings(db, { weightKg: latest ? latest.weight_kg : Number(prev.key) });
    }
    db.sqlite.prepare('DELETE FROM demo_marks').run();
  })();
  return n;
}

/** Seven days of meals, workouts and weigh-ins ending on `today`. Re-running replaces the previous demo rows. */
export function seedDemo(db: Db, today: string) {
  clearDemo(db);
  const n = { meals: 0, workouts: 0, weights: 0 };
  db.sqlite.transaction(() => {
    for (let i = 0; i < 7; i++) {
      const date = addDays(today, i - 6);
      const isToday = i === 6;
      insertMeal(db, date, '08:10', 'breakfast', B[i % 3]); n.meals++;
      insertMeal(db, date, '13:05', 'lunch', L[(i + 1) % 3]); n.meals++;
      if (!isToday) { insertMeal(db, date, '19:40', 'dinner', i === 3 ? PIZZA : D[(i + 2) % 3]); n.meals++; }
      if (i % 2 === 0 && !isToday) { insertMeal(db, date, '16:30', 'snack', SNACKS[(i / 2) % 2]); n.meals++; }

      const real = db.sqlite.prepare('SELECT 1 FROM weight_logs WHERE date_str = ?').get(date);
      if (!real) {
        const at = `${date}T07:30:00${offset()}`;
        db.sqlite.prepare('INSERT INTO weight_logs (date_str, weight_kg, logged_at) VALUES (?, ?, ?)').run(date, WEIGHTS[i], at);
        mark(db, 'weight', JSON.stringify({ date, kg: WEIGHTS[i], at })); n.weights++;
      }
      const w = WORKOUTS[i];
      if (w) {
        const kg = WEIGHTS[i];
        const row = insertWorkout(db, {
          date_str: date, logged_at: `${date}T18:00:00${offset()}`, activity_type: w[0], duration_mins: w[1], met_value: w[2],
          calories_burned: exerciseKcal(w[2], kg, w[1]), is_manual_override: false, notes: null,
        });
        mark(db, 'workout', row.id); n.workouts++;
      }
    }
    const latest = (db.sqlite.prepare('SELECT date_str, weight_kg FROM weight_logs ORDER BY date_str DESC LIMIT 1').get() as any);
    if (latest && latest.weight_kg !== getSettings(db).weightKg) {
      mark(db, 'settings_weight', getSettings(db).weightKg); // put back by clearDemo
      updateSettings(db, { weightKg: latest.weight_kg });
    }
  })();
  return n;
}
