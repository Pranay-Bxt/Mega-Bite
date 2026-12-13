import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDb, type Db } from '../src/db/open.js';

export function makeApp(o: { ollama?: import("../src/ai/ollama.js").OllamaClient } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cos-'));
  const config = loadConfig({ APP_ROOT: root });
  const db = openDb(':memory:');
  const app = createApp({ config, db, ollamaPing: async () => false, ollama: o.ollama });
  return { app, db, config, root };
}

export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

export function mealForm(o: Record<string, string | Blob | undefined> = {}) {
  const f = new FormData();
  const base: Record<string, string | Blob | undefined> = {
    client_id: randomUUID(),
    entry_mode: 'photo',
    meal_type: 'lunch',
    logged_at: '2026-12-12T13:00:00+01:00',
    date_str: '2026-12-12',
    user_note: '150g chicken',
    image: new Blob([JPEG], { type: 'image/jpeg' }),
    ...o,
  };
  for (const [k, v] of Object.entries(base)) if (v !== undefined) f.append(k, v as any);
  return f;
}

export function insertReadyMeal(db: Db, o: { date_str?: string; calories?: number; status?: string; items?: any[] } = {}) {
  const items = o.items ?? [
    { name: 'chicken breast', display_label: 'Chicken (150g)', state: 'cooked', grams: 150, source: 'ai_visual_estimate', calories: o.calories ?? 500, protein_g: 46.5, carbs_g: 0, fat_g: 5.4 },
  ];
  const r = db.sqlite
    .prepare(
      `INSERT INTO meal_logs (client_id, date_str, logged_at, meal_type, food_summary, items_json, calories, protein_g, carbs_g, fat_g, status)
       VALUES (?, ?, ?, 'lunch', 'Chicken', ?, ?, 46.5, 0, 5.4, ?)`,
    )
    .run(randomUUID(), o.date_str ?? '2026-12-12', '2026-12-12T13:00:00+01:00', JSON.stringify(items), o.calories ?? 500, o.status ?? 'ready');
  return Number(r.lastInsertRowid);
}

export const FIXTURE = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'fixtures', 'usda');
