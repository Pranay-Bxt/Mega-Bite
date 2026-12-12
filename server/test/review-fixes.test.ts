import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db/open.js';
import { loadUsdaFoods, seedFromDir, seedNutrition } from '../src/nutrition/usda.js';
import { ftsQuery, shortlist, stem } from '../src/nutrition/match.js';
import { FIXTURE, insertReadyMeal, makeApp } from './helpers.js';

describe('I1 seeding from an empty folder', () => {
  it('throws and leaves the existing foods in place', () => {
    const db = openDb(':memory:');
    seedNutrition(db, loadUsdaFoods(FIXTURE));
    const before = (db.sqlite.prepare('select count(*) n from nutrition_fts').get() as any).n;
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'usda-empty-'));
    expect(() => seedFromDir(db, empty)).toThrow(/no USDA food\.csv/i);
    expect((db.sqlite.prepare('select count(*) n from nutrition_fts').get() as any).n).toBe(before);
  });
});

describe('I2 foods without macro data', () => {
  it('skips foods with no energy, protein, fat or carb values', () => {
    expect(loadUsdaFoods(FIXTURE).some((f) => f.fdc_id === 800001)).toBe(false);
  });
  it('an empty energy cell falls back to Atwater instead of 0', () => {
    expect(loadUsdaFoods(FIXTURE).find((f) => f.fdc_id === 800002)!.kcal).toBe(345);
  });
});

describe('I3 grams edits on matched items use per-100g values', () => {
  const grounded = { name: 'chicken breast', display_label: 'Chicken', state: 'cooked', grams: 3, source: 'db', food_ref: 'fdc:171477',
    match_name: 'x', calories: 5, protein_g: 0.9, carbs_g: 0, fat_g: 0.1 };
  const setup = () => { const ctx = makeApp(); seedNutrition(ctx.db, loadUsdaFoods(FIXTURE)); return ctx; };
  const patch = (a: any, id: number, body: object) =>
    a.request(`/api/meals/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  it('index edits recompute from the food', async () => {
    const { app, db } = setup();
    const id = insertReadyMeal(db, { items: [grounded] });
    const { meal } = await (await patch(app, id, { items: [{ index: 0, grams: 300 }] })).json();
    expect(meal.items[0]).toMatchObject({ grams: 300, calories: 495, protein_g: 93.1 });
  });

  it('full-array edits recompute matched items, ignoring client macros', async () => {
    const { app, db } = setup();
    const id = insertReadyMeal(db, { items: [grounded] });
    const { meal } = await (await patch(app, id, { items: [{ ...grounded, grams: 300, calories: 1, protein_g: 1 }] })).json();
    expect(meal.items[0]).toMatchObject({ calories: 495, protein_g: 93.1 });
  });
});

describe('M1 plurals and accents', () => {
  it('stems -ies to -y', () => {
    expect(stem('berries')).toBe('berry');
    expect(stem('fries')).toBe('fry');
  });
  it('FTS queries use the words as typed (the tokenizer stems)', () => {
    expect(ftsQuery('fries')).toBe('"fries"*');
    expect(ftsQuery('cookies')).toBe('"cookies"*');
  });
  it('folds accents', () => expect(ftsQuery('crème brûlée')).toBe('"creme"* "brulee"*'));
  it('french fries can match french fried potatoes', () => {
    expect(shortlist(openDbSeeded(), 'french fries', 'cooked').some((f) => /french fried/.test(f.name))).toBe(true);
  });
});

function openDbSeeded() { const db = openDb(':memory:'); seedNutrition(db, loadUsdaFoods(FIXTURE)); return db; }
