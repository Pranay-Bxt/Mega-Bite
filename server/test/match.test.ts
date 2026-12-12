import { describe, it, expect } from 'vitest';
import { openDb } from '../src/db/open.js';
import { loadUsdaFoods, seedNutrition } from '../src/nutrition/usda.js';
import { lookupFood, normalizeFoodName, resolveDirect, shortlist } from '../src/nutrition/match.js';
import { FIXTURE } from './helpers.js';

function seeded() {
  const db = openDb(':memory:');
  seedNutrition(db, loadUsdaFoods(FIXTURE));
  return db;
}

describe('normalizeFoodName', () => {
  it('lowercases and strips punctuation', () => expect(normalizeFoodName('  Chicken-Breast (Grilled)! ')).toBe('chicken breast grilled'));
});

describe('shortlist', () => {
  it('cooked chicken breast excludes fried batter and puts roasted first', () => {
    const s = shortlist(seeded(), 'chicken breast', 'cooked');
    expect(s[0].name).toBe('Chicken, broilers or fryers, breast, meat only, cooked, roasted');
    expect(s.some((f) => /fried|batter/i.test(f.name))).toBe(false);
  });

  it('fried is allowed when the item says fried', () => {
    expect(shortlist(seeded(), 'fried chicken breast', 'cooked').some((f) => /fried/.test(f.name))).toBe(true);
  });

  it('state filter drops raw candidates for cooked items and vice versa', () => {
    const db = seeded();
    expect(shortlist(db, 'chicken breast', 'cooked').some((f) => /raw/.test(f.name))).toBe(false);
    expect(shortlist(db, 'chicken breast', 'raw').map((f) => f.name)).toEqual(['Chicken, broilers or fryers, breast, meat only, raw']);
  });

  it('packaged items are not state-filtered', () => {
    expect(shortlist(seeded(), 'chicken breast', 'packaged').length).toBeGreaterThanOrEqual(2);
  });

  it('candidates carry per-100g values and an fdc food_ref', () => {
    expect(shortlist(seeded(), 'cooked rice', 'cooked')[0]).toEqual({
      food_ref: 'fdc:169756', name: 'Rice, white, long-grain, regular, enriched, cooked', kcal: 130, protein: 2.69, carbs: 28.17, fat: 0.28,
    });
  });

  it('FTS syntax in names does not throw', () => {
    expect(Array.isArray(shortlist(seeded(), 'chicken (grilled) AND "breast" * NEAR', 'cooked'))).toBe(true);
  });

  it('no usable tokens returns empty', () => expect(shortlist(seeded(), '!!! ()', 'cooked')).toEqual([]));

  it('plain cooked rice beats rice-cake snacks for "rice"', () => {
    expect(shortlist(seeded(), 'rice', 'cooked')[0].name).toBe('Rice, white, long-grain, regular, enriched, cooked');
  });

  it('plural USDA names count as an exact lead (Bananas, raw for banana)', () => {
    expect(shortlist(seeded(), 'banana', 'raw')[0].name).toBe('Bananas, raw');
  });

  it('deli rolls rank below plain roasted breast', () => {
    const s = shortlist(seeded(), 'chicken breast', 'cooked').map((f) => f.name);
    expect(s.indexOf('Chicken breast, roll, oven-roasted')).toBeGreaterThan(s.indexOf('Chicken, broilers or fryers, breast, meat only, cooked, roasted'));
  });

  it('respects the limit', () => expect(shortlist(seeded(), 'chicken', 'packaged', 1)).toHaveLength(1));
});

describe('direct resolution', () => {
  it('alias wins', () => {
    const db = seeded();
    db.sqlite.prepare("insert into food_aliases (alias, state, food_ref) values ('chicken breast', 'cooked', 'fdc:171477')").run();
    expect(resolveDirect(db, 'Chicken Breast', 'cooked')?.food_ref).toBe('fdc:171477');
    expect(resolveDirect(db, 'Chicken Breast', 'raw')).toBeNull();
  });

  it('saved food by normalized name', () => {
    const db = seeded();
    const r = db.sqlite.prepare(`insert into saved_foods (name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, created_at)
      values ('Skyr Natural', 63, 11, 4, 0.2, 'now')`).run();
    expect(resolveDirect(db, 'skyr natural', 'packaged')).toEqual({
      food_ref: `saved:${r.lastInsertRowid}`, name: 'Skyr Natural', kcal: 63, protein: 11, carbs: 4, fat: 0.2,
    });
  });

  it('lookupFood resolves both ref kinds and rejects unknown ones', () => {
    const db = seeded();
    expect(lookupFood(db, 'fdc:169756')?.kcal).toBe(130);
    expect(lookupFood(db, 'fdc:1')).toBeNull();
    expect(lookupFood(db, 'saved:999')).toBeNull();
    expect(lookupFood(db, 'nonsense')).toBeNull();
  });
});
