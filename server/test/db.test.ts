import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db/open.js';
import { getSettings, updateSettings } from '../src/db/settings.js';

describe('database', () => {
  it('creates all tables', () => {
    const db = openDb(':memory:');
    const names = db.sqlite.prepare("select name from sqlite_master where type='table'").all().map((r: any) => r.name);
    for (const t of ['user_settings', 'meal_logs', 'jobs', 'workout_logs', 'weight_logs', 'saved_foods', 'food_aliases']) {
      expect(names).toContain(t);
    }
  });

  it('seeds one settings row with defaults', () => {
    const db = openDb(':memory:');
    const s = getSettings(db);
    expect(s).toMatchObject({
      weightKg: 75, dailyCalorieGoal: 2100, dailyProteinGoal: 160, eatBackPct: 50,
      ollamaModel: 'qwen2.5vl:7b', targetDeficitKcal: 500,
      metDefaults: { football: 8.5, gym: 4.5, running: 9.5, walking: 3.8 },
    });
    expect(s.chips.map((c) => c.label)).toEqual([
      '+1 tsp oil (4.5g)', '+1 spray oil (1g)', '+10g butter', '+150g chicken', '+200g cooked rice', 'dry weight',
    ]);
    expect(s.chips[0].text).toBe('4.5g olive oil');
  });

  it('rejects duplicate client_id', () => {
    const db = openDb(':memory:');
    const ins = db.sqlite.prepare(`insert into meal_logs (client_id, date_str, logged_at, meal_type, food_summary, items_json, calories, protein_g, carbs_g, fat_g)
      values ('a', '2026-12-12', '2026-12-12T08:00:00+01:00', 'breakfast', 'x', '[]', 0, 0, 0, 0)`);
    ins.run();
    expect(() => ins.run()).toThrow();
  });

  it('migrations are idempotent', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cos-')), 't.db');
    openDb(file).sqlite.close();
    expect(() => openDb(file).sqlite.close()).not.toThrow();
  });

  it('updateSettings rejects eatBackPct 30', () => {
    const db = openDb(':memory:');
    expect(() => updateSettings(db, { eatBackPct: 30 as any })).toThrow();
  });

  it('updateSettings persists a change', () => {
    const db = openDb(':memory:');
    updateSettings(db, { dailyCalorieGoal: 1900, eatBackPct: 100 });
    expect(getSettings(db)).toMatchObject({ dailyCalorieGoal: 1900, eatBackPct: 100 });
  });
});
