import type { Db } from '../db/open.js';

export type Workout = {
  id: number; date_str: string; logged_at: string; activity_type: string; duration_mins: number;
  met_value: number | null; calories_burned: number; is_manual_override: boolean; notes: string | null;
};

const toWorkout = (r: any): Workout => ({ ...r, is_manual_override: !!r.is_manual_override });

export function insertWorkout(db: Db, w: Omit<Workout, 'id'>): Workout {
  const r = db.sqlite
    .prepare(`INSERT INTO workout_logs (date_str, logged_at, activity_type, duration_mins, met_value, calories_burned, is_manual_override, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(w.date_str, w.logged_at, w.activity_type, w.duration_mins, w.met_value, w.calories_burned, w.is_manual_override ? 1 : 0, w.notes);
  return getWorkout(db, Number(r.lastInsertRowid))!;
}

export function getWorkout(db: Db, id: number): Workout | null {
  const r = db.sqlite.prepare('SELECT * FROM workout_logs WHERE id=?').get(id);
  return r ? toWorkout(r) : null;
}

export function listWorkoutsForDate(db: Db, dateStr: string): Workout[] {
  return db.sqlite.prepare('SELECT * FROM workout_logs WHERE date_str=? ORDER BY logged_at, id').all(dateStr).map(toWorkout);
}

export function deleteWorkout(db: Db, id: number) {
  db.sqlite.prepare('DELETE FROM workout_logs WHERE id=?').run(id);
}
