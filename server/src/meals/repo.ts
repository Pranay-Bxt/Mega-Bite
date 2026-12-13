import fs from 'node:fs';
import { resolveUpload, saveImage } from '../storage/images.js';
import type { Db } from '../db/open.js';
import { enqueueJob } from '../jobs/repo.js';
import { isRuleOf10, sumItems, type MealItem } from '../domain/nutrition.js';

export type MealStatus = 'analyzing' | 'ready' | 'failed';
export type Meal = {
  id: number; client_id: string; date_str: string; logged_at: string; meal_type: string; entry_mode: string;
  image_path: string | null; image_url: string | null; user_note: string | null; food_summary: string;
  items: MealItem[]; calories: number; protein_g: number; carbs_g: number; fat_g: number;
  is_favorite: boolean; ai_confidence: string | null; status: MealStatus; error: string | null; rule_of_10: boolean;
};

export function rowToMeal(r: any): Meal {
  return {
    id: r.id, client_id: r.client_id, date_str: r.date_str, logged_at: r.logged_at, meal_type: r.meal_type,
    entry_mode: r.entry_mode, image_path: r.image_path, image_url: r.image_path ? `/uploads/${r.image_path}` : null,
    user_note: r.user_note, food_summary: r.food_summary, items: JSON.parse(r.items_json),
    calories: r.calories, protein_g: r.protein_g, carbs_g: r.carbs_g, fat_g: r.fat_g,
    is_favorite: !!r.is_favorite, ai_confidence: r.ai_confidence, status: r.status, error: r.error,
    rule_of_10: r.status === 'ready' && isRuleOf10(r.protein_g, r.calories),
  };
}

export function getMeal(db: Db, id: number): Meal | null {
  const r = db.sqlite.prepare('SELECT * FROM meal_logs WHERE id = ?').get(id);
  return r ? rowToMeal(r) : null;
}

export function getMealByClientId(db: Db, clientId: string): Meal | null {
  const r = db.sqlite.prepare('SELECT * FROM meal_logs WHERE client_id = ?').get(clientId);
  return r ? rowToMeal(r) : null;
}

export function listMealsForDate(db: Db, dateStr: string): Meal[] {
  return db.sqlite.prepare('SELECT * FROM meal_logs WHERE date_str = ? ORDER BY logged_at, id').all(dateStr).map(rowToMeal);
}

export type NewPendingMeal = {
  client_id: string; date_str: string; logged_at: string; meal_type: string; entry_mode: string;
  image_path: string | null; user_note: string | null;
};

export function insertPendingMeal(db: Db, m: NewPendingMeal): number {
  const r = db.sqlite
    .prepare(
      `INSERT INTO meal_logs (client_id, date_str, logged_at, meal_type, entry_mode, image_path, user_note,
        food_summary, items_json, calories, protein_g, carbs_g, fat_g, status, ai_confidence)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Analyzing…', '[]', 0, 0, 0, 0, 'analyzing', NULL)`,
    )
    .run(m.client_id, m.date_str, m.logged_at, m.meal_type, m.entry_mode, m.image_path, m.user_note);
  return Number(r.lastInsertRowid);
}

export function setMealItems(db: Db, id: number, items: MealItem[]) {
  const t = sumItems(items);
  db.sqlite
    .prepare('UPDATE meal_logs SET items_json=?, calories=?, protein_g=?, carbs_g=?, fat_g=? WHERE id=?')
    .run(JSON.stringify(items), t.calories, t.protein_g, t.carbs_g, t.fat_g, id);
}

export function setMealReady(db: Db, id: number, r: { food_summary: string; ai_confidence: string; items: MealItem[] }) {
  db.sqlite.transaction(() => {
    setMealItems(db, id, r.items);
    db.sqlite
      .prepare("UPDATE meal_logs SET status='ready', error=NULL, food_summary=?, ai_confidence=? WHERE id=?")
      .run(r.food_summary, r.ai_confidence, id);
  })();
}

export function setMealFailed(db: Db, id: number, error: string) {
  db.sqlite.prepare("UPDATE meal_logs SET status='failed', error=?, food_summary='Couldn''t analyze' WHERE id=?").run(error, id);
}

export function setMealAnalyzing(db: Db, id: number) {
  db.sqlite.prepare("UPDATE meal_logs SET status='analyzing', error=NULL, food_summary='Analyzing…' WHERE id=?").run(id);
}

export function updateMealMeta(db: Db, id: number, m: { meal_type?: string; date_str?: string; is_favorite?: boolean }) {
  if (m.meal_type !== undefined) db.sqlite.prepare('UPDATE meal_logs SET meal_type=? WHERE id=?').run(m.meal_type, id);
  if (m.date_str !== undefined) db.sqlite.prepare('UPDATE meal_logs SET date_str=? WHERE id=?').run(m.date_str, id);
  if (m.is_favorite !== undefined) db.sqlite.prepare('UPDATE meal_logs SET is_favorite=? WHERE id=?').run(m.is_favorite ? 1 : 0, id);
}

export function deleteMeal(db: Db, id: number) {
  db.sqlite.prepare('DELETE FROM meal_logs WHERE id=?').run(id);
}

/**
 * Inserts the pending meal and its analysis job atomically. If another request with the same
 * client_id won a race, returns that meal instead of throwing (idempotent uploads).
 */
export function createPendingMeal(db: Db, m: NewPendingMeal): { meal: Meal; created: boolean } {
  try {
    const id = db.sqlite.transaction(() => {
      const mealId = insertPendingMeal(db, m);
      enqueueJob(db, mealId, 'meal');
      return mealId;
    })();
    return { meal: getMeal(db, id)!, created: true };
  } catch (e: any) {
    if (e?.code !== 'SQLITE_CONSTRAINT_UNIQUE') throw e;
    return { meal: getMealByClientId(db, m.client_id)!, created: false };
  }
}

export type CloneTarget = { client_id: string; date_str: string; logged_at: string; meal_type: string };

/**
 * Spec §5.16: copies a ready meal into a new ready meal (no model call). The copy gets its own photo
 * file so deleting either meal never breaks the other. Idempotent on client_id.
 */
export function cloneMeal(
  db: Db, uploadsDir: string, sourceId: number, t: CloneTarget,
): { meal: Meal; created: boolean } | 'not_found' | 'not_ready' {
  const existing = getMealByClientId(db, t.client_id);
  if (existing) return { meal: existing, created: false };
  const src = getMeal(db, sourceId);
  if (!src) return 'not_found';
  if (src.status !== 'ready') return 'not_ready';

  let imagePath: string | null = null;
  if (src.image_path) {
    const from = resolveUpload(uploadsDir, src.image_path);
    if (from && fs.existsSync(from)) imagePath = saveImage(uploadsDir, t.date_str, t.client_id, fs.readFileSync(from));
  }
  try {
    const r = db.sqlite
      .prepare(
        `INSERT INTO meal_logs (client_id, date_str, logged_at, meal_type, entry_mode, image_path, user_note,
          food_summary, items_json, calories, protein_g, carbs_g, fat_g, status, ai_confidence, is_favorite)
         VALUES (?, ?, ?, ?, 'clone', ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, 0)`,
      )
      .run(t.client_id, t.date_str, t.logged_at, t.meal_type, imagePath, src.user_note, src.food_summary,
        JSON.stringify(src.items), src.calories, src.protein_g, src.carbs_g, src.fat_g, src.ai_confidence);
    return { meal: getMeal(db, Number(r.lastInsertRowid))!, created: true };
  } catch (e: any) {
    if (e?.code !== 'SQLITE_CONSTRAINT_UNIQUE') {
      // Nothing was saved, so the copied photo would be orphaned.
      const file = imagePath && resolveUpload(uploadsDir, imagePath);
      if (file) fs.rmSync(file, { force: true });
      throw e;
    }
    return { meal: getMealByClientId(db, t.client_id)!, created: false };
  }
}

/** Same foods at the same weights = the same usual meal, whatever the model titled it. */
export function mealSignature(items: MealItem[]): string {
  return items
    .map((i) => `${i.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}:${Math.round(i.grams)}`)
    .sort()
    .join('|');
}

function shiftDate(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Spec §5.16: starred meals (newest first), then meals repeated on ≥ 2 days in the 14 days ending today. */
export function listUsuals(db: Db, today: string, limit = 8): Meal[] {
  const ready = (sql: string, ...args: unknown[]) =>
    (db.sqlite.prepare(sql).all(...args) as any[]).map(rowToMeal);
  const out: Meal[] = [];
  const seen = new Set<string>();
  const push = (m: Meal) => {
    const sig = mealSignature(m.items);
    if (seen.has(sig) || out.length >= limit) return;
    seen.add(sig);
    out.push(m);
  };

  for (const m of ready("SELECT * FROM meal_logs WHERE status='ready' AND is_favorite=1 ORDER BY date_str DESC, logged_at DESC, id DESC")) push(m);

  const recent = ready(
    "SELECT * FROM meal_logs WHERE status='ready' AND date_str BETWEEN ? AND ? ORDER BY date_str DESC, logged_at DESC, id DESC",
    shiftDate(today, -13), today,
  );
  const days = new Map<string, Set<string>>();
  for (const m of recent) {
    const sig = mealSignature(m.items);
    if (!days.has(sig)) days.set(sig, new Set());
    days.get(sig)!.add(m.date_str);
  }
  for (const m of recent) if (days.get(mealSignature(m.items))!.size >= 2) push(m);
  return out;
}
