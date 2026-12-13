import { describe, it, expect } from 'vitest';
import { openDb } from '../src/db/open.js';
import { seedDemo, clearDemo } from '../src/demo/demo.js';
import { getSettings, updateSettings } from '../src/db/settings.js';
import { upsertWeight } from '../src/weight/repo.js';
import { parseLabel } from '../src/ai/label.js';
import { shortlist } from '../src/nutrition/match.js';
import { loadUsdaFoods, seedNutrition } from '../src/nutrition/usda.js';
import { FIXTURE } from './helpers.js';

const TODAY = '2026-12-13';
const weights = (db: any) => db.sqlite.prepare('select date_str, weight_kg from weight_logs order by date_str').all();

describe('demo clear keeps real data', () => {
  it('keeps a real weigh-in logged over a demo one', () => {
    const db = openDb(':memory:');
    seedDemo(db, TODAY);
    upsertWeight(db, TODAY, 77.6);
    clearDemo(db);
    expect(weights(db)).toEqual([{ date_str: TODAY, weight_kg: 77.6 }]);
  });
  it('keeps it when seeding again too', () => {
    const db = openDb(':memory:');
    seedDemo(db, TODAY);
    upsertWeight(db, TODAY, 77.6);
    seedDemo(db, TODAY);
    expect(weights(db).find((w: any) => w.date_str === TODAY)).toEqual({ date_str: TODAY, weight_kg: 77.6 });
  });
  it('puts the settings weight back', () => {
    const db = openDb(':memory:');
    updateSettings(db, { weightKg: 78 });
    seedDemo(db, TODAY);
    expect(getSettings(db).weightKg).toBe(90);
    seedDemo(db, TODAY);
    clearDemo(db);
    expect(getSettings(db).weightKg).toBe(78);
  });
});

const P100 = { kcal: 61, protein_g: 11, carbs_g: 4, fat_g: 0.2 };
const LABEL = { is_label: true, name: 'Skyr natural', brand: null, serving_g: 200, per_100g: P100, per_serving: { kcal: 122, protein_g: 22, carbs_g: 8, fat_g: 0.4 } };
describe('label checks', () => {
  it('keeps per-100 g when both columns read the same, with a warning', () => {
    const d = parseLabel(JSON.stringify({ ...LABEL, per_serving: P100 }));
    expect(d).toMatchObject({ kcal_per_100g: 61, protein_per_100g: 11 });
    expect(d.warning).toMatch(/both columns/i);
    const cereal = parseLabel(JSON.stringify({ ...LABEL, serving_g: 30, per_100g: { kcal: 380, protein_g: 8, carbs_g: 80, fat_g: 3 }, per_serving: { kcal: 380, protein_g: 8, carbs_g: 80, fat_g: 3 } }));
    expect(cereal.kcal_per_100g).toBe(380);
  });
  it('converts kJ read as kcal', () => {
    const d = parseLabel(JSON.stringify({ ...LABEL, per_100g: { ...P100, kcal: 258 }, per_serving: null }));
    expect(d.kcal_per_100g).toBe(62);
    expect(d.warning).toMatch(/kJ/);
  });
  it('has no warning for a clean label', () => {
    expect(parseLabel(JSON.stringify(LABEL)).warning).toBeUndefined();
  });
});

describe('saved foods in the shortlist', () => {
  const seeded = () => { const db = openDb(':memory:'); seedNutrition(db, loadUsdaFoods(FIXTURE)); return db; };
  const save = (db: any, name: string, kcal = 280) => db.sqlite.prepare(
    "insert into saved_foods (name, default_serving_g, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, created_at) values (?, 100, ?, 10, 10, 10, 'x')").run(name, kcal);
  it('offers a saved food only when its name and the item name contain each other', () => {
    const db = seeded();
    save(db, 'Chicken nuggets'); save(db, 'Whole milk'); save(db, 'Skyr natural', 61);
    expect(shortlist(db, 'chicken breast', 'cooked').some((f) => f.food_ref.startsWith('saved:'))).toBe(false);
    expect(shortlist(db, 'whole wheat bread', 'raw').some((f) => f.food_ref.startsWith('saved:'))).toBe(false);
    expect(shortlist(db, 'skyr', 'raw')[0].name).toBe('Skyr natural');
  });
  it('never offers a saved food with a preparation word the item lacks', () => {
    const db = seeded();
    save(db, 'Fried chicken');
    expect(shortlist(db, 'chicken', 'cooked').some((f) => f.name === 'Fried chicken')).toBe(false);
  });
});


describe('demo data seeded by the earlier version', () => {
  it('clears old-style weigh-in marks without touching a real weigh-in', () => {
    const db = openDb(':memory:');
    db.sqlite.prepare("insert into weight_logs (date_str, weight_kg, logged_at) values ('2026-12-12', 90.5, '2026-12-12T07:30:00+01:00'), ('2026-12-13', 77.6, '2026-12-13T06:10:11.000Z')").run();
    db.sqlite.prepare("insert into demo_marks (kind, key) values ('weight', '2026-12-12'), ('weight', '2026-12-13')").run();
    clearDemo(db);
    expect(weights(db)).toEqual([{ date_str: '2026-12-13', weight_kg: 77.6 }]);
  });
});
