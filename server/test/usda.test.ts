import { describe, it, expect } from 'vitest';
import { openDb } from '../src/db/open.js';
import { loadUsdaFoods, parseCsvLine, seedNutrition } from '../src/nutrition/usda.js';

import { FIXTURE } from './helpers.js';

describe('USDA loading', () => {
  it('parseCsvLine handles quotes and commas', () => {
    expect(parseCsvLine('"a, b",1,"say ""hi"""')).toEqual(['a, b', '1', 'say "hi"']);
    expect(parseCsvLine('"x","",""')).toEqual(['x', '', '']);
  });

  it('loads only sr_legacy and foundation foods', () => {
    const foods = loadUsdaFoods(FIXTURE);
    expect(foods.map((f) => f.fdc_id)).toContain(748608);
    expect(foods.map((f) => f.fdc_id)).not.toContain(319874);
  });

  it('reads macros and category', () => {
    const chicken = loadUsdaFoods(FIXTURE).find((f) => f.fdc_id === 171477)!;
    expect(chicken).toMatchObject({ kcal: 165, protein: 31.02, fat: 3.57, carbs: 0, category: 'Poultry Products' });
  });

  it('derives state from the description', () => {
    const foods = loadUsdaFoods(FIXTURE);
    const state = (id: number) => foods.find((f) => f.fdc_id === id)!.state;
    expect(state(171477)).toBe('cooked');
    expect(state(171077)).toBe('raw');
    expect(state(748608)).toBe('');
  });

  it('reads Foundation total fat (1085) when 1004 is absent', () => {
    expect(loadUsdaFoods(FIXTURE).find((f) => f.fdc_id === 748608)!.fat).toBe(100);
  });

  it('uncooked counts as raw', async () => {
    const { stateOf } = await import('../src/nutrition/usda.js');
    expect(stateOf('Rice, white, glutinous, unenriched, uncooked')).toBe('raw');
  });

  it('energy falls back to Atwater when missing', () => {
    expect(loadUsdaFoods(FIXTURE).find((f) => f.fdc_id === 748608)!.kcal).toBe(900);
  });

  it('seed replaces contents', () => {
    const db = openDb(':memory:');
    const foods = loadUsdaFoods(FIXTURE);
    expect(seedNutrition(db, foods)).toBe(foods.length);
    seedNutrition(db, foods);
    expect((db.sqlite.prepare('select count(*) n from nutrition_fts').get() as any).n).toBe(foods.length);
  });
});
