import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { openDb } from '../src/db/open.js';
import type { OllamaClient } from '../src/ai/ollama.js';
import type { MealItem } from '../src/domain/nutrition.js';
import { loadUsdaFoods, seedNutrition } from '../src/nutrition/usda.js';
import { choosePortion } from '../src/nutrition/portions.js';
import { groundItems, plausible, weighCount } from '../src/nutrition/ground.js';
import { cloneMeal } from '../src/meals/repo.js';
import { saveImage } from '../src/storage/images.js';
import { FIXTURE, JPEG, insertReadyMeal, makeApp } from './helpers.js';

const seeded = () => { const db = openDb(':memory:'); seedNutrition(db, loadUsdaFoods(FIXTURE)); return db; };
const BREAD_REF = { food_ref: 'fdc:900040', name: 'Bread, white', kcal: 266, protein: 7.6, carbs: 50.6, fat: 3.3 };
const bread = (o: Partial<MealItem> = {}): MealItem => ({
  name: 'white bread', display_label: '2 slices of white bread', state: 'raw', grams: 80, source: 'user_note',
  calories: 212, protein_g: 6, carbs_g: 40, fat_g: 3, count: 2, unit: 'slice', ...o,
});

describe('plausibility uses one blended estimate', () => {
  it('still accepts rice when only the macros are sensible', () => {
    const rice = { ...BREAD_REF, name: 'Rice, cooked', kcal: 130 };
    expect(plausible(bread({ grams: 150, calories: 60, protein_g: 4, carbs_g: 28, fat_g: 0.5 }), rice)).toBe(true);
  });
  it('rejects butter for chicken when kcal and macros disagree', () => {
    const butter = { ...BREAD_REF, name: 'Butter', kcal: 717 };
    expect(plausible(bread({ name: 'grilled chicken', grams: 150, calories: 250, protein_g: 40, carbs_g: 0, fat_g: 30 }), butter)).toBe(false);
  });
});

describe('portion edge cases', () => {
  it('caps a counted weight at 5000 g', () => {
    expect(weighCount(seeded(), bread({ count: 250 }), BREAD_REF).grams).toBe(80);
  });
  it('refuses to guess between two same-unit portions', () => {
    const p = [{ label: 'cup, mashed', grams: 225 }, { label: 'cup, sliced', grams: 150 }];
    expect(choosePortion(p, 'cup')).toBeNull();
    expect(choosePortion(p, 'cup mashed')?.grams).toBe(225);
    expect(choosePortion([{ label: 'cup, chopped', grams: 150 }], 'cup')?.grams).toBe(150);
  });
  it('uses a size word only when it sits right before the unit', () => {
    const db = seeded();
    expect(weighCount(db, bread({ display_label: '2 slices of bread (large sandwich)' }), BREAD_REF).grams).toBe(50);
    expect(weighCount(db, bread({ display_label: '2 large slices of bread' }), BREAD_REF).grams).toBe(60);
  });
  it('weighs a count the model wrote into grams instead of falling back', async () => {
    const db = seeded();
    db.sqlite.prepare("INSERT INTO food_aliases (alias, state, food_ref) VALUES ('white bread', 'raw', 'fdc:900040')").run();
    const noModel: OllamaClient = { async chat() { throw new Error('no'); }, async ping() { return true; } };
    const [it2] = await groundItems({ db, ollama: noModel, model: 'm' }, [bread({ grams: 2, calories: 160 })]);
    expect(it2).toMatchObject({ grams: 50, calories: 133, source: 'db' });
  });
});

describe('clone leaves no stray photo when the insert fails', () => {
  it('removes the copied file', () => {
    const { db, config } = makeApp();
    const src = insertReadyMeal(db, { date_str: '2026-12-12' });
    const img = saveImage(config.uploadsDir, '2026-12-12', 'src-photo', JPEG);
    db.sqlite.prepare('update meal_logs set image_path=? where id=?').run(img, src);
    const cid = '11111111-2222-4333-8444-555555555555';
    let err: any;
    try { cloneMeal(db, config.uploadsDir, src, { client_id: cid, date_str: '2026-12-13', logged_at: 'x', meal_type: null as any }); } catch (e) { err = e; }
    expect(err?.code).toMatch(/SQLITE_CONSTRAINT/);
    expect(fs.existsSync(path.join(config.uploadsDir, '2026-12-13', `${cid}.jpg`))).toBe(false);
  });
});
