import { describe, it, expect } from 'vitest';
import { openDb } from '../src/db/open.js';
import type { OllamaClient } from '../src/ai/ollama.js';
import type { MealItem } from '../src/domain/nutrition.js';
import { loadUsdaFoods, seedNutrition } from '../src/nutrition/usda.js';
import { choosePortion, portionsFor } from '../src/nutrition/portions.js';
import { groundItems } from '../src/nutrition/ground.js';
import { parseMealAnalysis } from '../src/ai/schemas.js';
import { mealPrompt, MEAL_FORMAT } from '../src/ai/prompts.js';
import { FIXTURE } from './helpers.js';

const seeded = () => { const db = openDb(':memory:'); seedNutrition(db, loadUsdaFoods(FIXTURE)); return db; };
const BREAD = [
  { label: 'oz', grams: 28.35 }, { label: 'cup, crumbs', grams: 45 },
  { label: 'slice, large', grams: 30 }, { label: 'slice', grams: 25 }, { label: 'slice, thin', grams: 20 },
];
const EGG = [
  { label: 'large', grams: 50 }, { label: 'extra large', grams: 56 }, { label: 'jumbo', grams: 63 },
  { label: 'cup (4.86 large eggs)', grams: 243 }, { label: 'medium', grams: 44 }, { label: 'small', grams: 38 },
];

describe('choosePortion', () => {
  it('picks the plain slice for "slice" and "slices"', () => {
    expect(choosePortion(BREAD, 'slice')?.grams).toBe(25);
    expect(choosePortion(BREAD, 'slices')?.grams).toBe(25);
  });
  it('honours a size word', () => {
    expect(choosePortion(BREAD, 'thin slice')?.grams).toBe(20);
    expect(choosePortion(BREAD, 'large slices')?.grams).toBe(30);
    expect(choosePortion(EGG, 'large')?.grams).toBe(50);
    expect(choosePortion(EGG, 'small egg')?.grams).toBe(38);
  });
  it('defaults a bare piece of a sized food to medium', () => {
    expect(choosePortion(EGG, 'egg')?.grams).toBe(44);
    expect(choosePortion([{ label: 'medium (7" to 7-7/8" long)', grams: 118 }, { label: 'large (8" long)', grams: 136 }], 'banana')?.grams).toBe(118);
  });
  it('refuses vague or weight units', () => {
    for (const u of ['serving', 'g', 'grams', 'bowl', 'portion', '']) expect(choosePortion(BREAD, u)).toBeNull();
    expect(choosePortion(BREAD, 'piece')).toBeNull(); // bread has no size portions
  });
});

describe('USDA portions', () => {
  it('are loaded per 1 unit and replaced on reseed', () => {
    const db = seeded();
    seedNutrition(db, loadUsdaFoods(FIXTURE));
    expect(portionsFor(db, 'fdc:900040')).toContainEqual({ label: 'slice', grams: 25 });
    expect(portionsFor(db, 'fdc:900040').filter((p) => p.label === 'slice')).toHaveLength(1);
    expect(portionsFor(db, 'fdc:748608')).toContainEqual({ label: 'tablespoon', grams: 13.5 });
    expect(portionsFor(db, 'fdc:900021').some((p) => p.label.startsWith('cup'))).toBe(false); // empty weight skipped
  });
});

const noModel: OllamaClient = { async chat() { throw new Error('no model'); }, async ping() { return true; } };
const bread = (o: Partial<MealItem> = {}): MealItem => ({
  name: 'white bread', display_label: '2 slices of white bread', state: 'raw', grams: 80, source: 'user_note',
  calories: 212, protein_g: 6, carbs_g: 40, fat_g: 3, count: 2, unit: 'slice', ...o,
});

describe('groundItems with counts', () => {
  it('weighs "2 slices" of bread with the USDA slice weight', async () => {
    const db = seeded();
    db.sqlite.prepare("INSERT INTO food_aliases (alias, state, food_ref) VALUES ('white bread', 'raw', 'fdc:900040')").run();
    const [it2] = await groundItems({ db, ollama: noModel, model: 'm' }, [bread()]);
    expect(it2).toMatchObject({ grams: 50, calories: 133, source: 'db', food_ref: 'fdc:900040' });
  });
  it('keeps the model grams when the unit has no USDA weight', async () => {
    const db = seeded();
    db.sqlite.prepare("INSERT INTO food_aliases (alias, state, food_ref) VALUES ('white bread', 'raw', 'fdc:900040')").run();
    const [it2] = await groundItems({ db, ollama: noModel, model: 'm' }, [bread({ unit: 'serving' })]);
    expect(it2.grams).toBe(80);
  });
});

describe('model counts', () => {
  it('parses count and unit, treating null as absent', () => {
    const base = { name: 'egg', state: 'cooked', grams: 100, source: 'user_note', calories: 143, protein_g: 12.6, carbs_g: 0.7, fat_g: 9.5 };
    const a = parseMealAnalysis(JSON.stringify({ food_summary: 'Eggs', confidence: 'high', items: [{ ...base, count: 2, unit: 'large' }] }));
    expect(a.items[0]).toMatchObject({ count: 2, unit: 'large' });
    const b = parseMealAnalysis(JSON.stringify({ food_summary: 'Eggs', confidence: 'high', items: [{ ...base, count: null, unit: null }] }));
    expect(b.items[0].count).toBeUndefined();
    expect(b.items[0].unit).toBeUndefined();
  });
  it('asks the model for counts and no longer says a slice is 40 g', () => {
    const p = mealPrompt('2 slice of bread', 'breakfast', true);
    expect(p).not.toMatch(/slice of bread ≈ 40/);
    expect(p).toMatch(/"count"/);
    expect((MEAL_FORMAT.properties.items.items.properties as any).count).toBeDefined();
    expect((MEAL_FORMAT.properties.items.items.properties as any).unit).toBeDefined();
    expect(MEAL_FORMAT.properties.items.items.required).toEqual(expect.arrayContaining(['count', 'unit']));
  });
});

describe('real-run fixes', () => {
  it('accepts a match the model macros agree with even when its kcal guess is far off', async () => {
    const { plausible } = await import('../src/nutrition/ground.js');
    const rice = { food_ref: 'fdc:1', name: 'Rice, white, cooked', kcal: 130, protein: 2.7, carbs: 28, fat: 0.3 };
    expect(plausible({ ...bread(), name: 'cooked rice', grams: 150, calories: 60, protein_g: 4, carbs_g: 28, fat_g: 0.5 }, rice)).toBe(true);
    expect(plausible({ ...bread(), name: 'butter', grams: 100, calories: 717, protein_g: 0.9, carbs_g: 0.1, fat_g: 81 }, rice)).toBe(false);
  });
  it('takes a size word from the label when the unit lacks it', async () => {
    const { weighCount } = await import('../src/nutrition/ground.js');
    const db = seeded();
    const food = { food_ref: 'fdc:900040', name: 'Bread, white', kcal: 266, protein: 7.6, carbs: 50.6, fat: 3.3 };
    expect(weighCount(db, bread({ display_label: '2 thin slices of bread', unit: 'slice' }), food).grams).toBe(40);
    expect(weighCount(db, bread({ display_label: '2 slices of white bread', unit: 'slice' }), food).grams).toBe(50);
  });
});

describe('review fixes', () => {
  it('keeps a weight the user typed even when the model also gives a count', async () => {
    const { weighCount } = await import('../src/nutrition/ground.js');
    const db = seeded();
    const food = { food_ref: 'fdc:900040', name: 'Bread, white', kcal: 266, protein: 7.6, carbs: 50.6, fat: 3.3 };
    expect(weighCount(db, bread({ display_label: '2 slices of sourdough (70g)', grams: 70 }), food).grams).toBe(70);
    expect(weighCount(db, bread({ display_label: '2 slices of bread, 2.5 oz', grams: 71 }), food).grams).toBe(71);
    expect(weighCount(db, bread({ display_label: '2 slices of bread', grams: 80 }), food).grams).toBe(50);
  });
});
