import { describe, it, expect } from 'vitest';
import { openDb } from '../src/db/open.js';
import { loadUsdaFoods, seedNutrition } from '../src/nutrition/usda.js';
import { ftsQuery, shortlist } from '../src/nutrition/match.js';
import { mealPrompt } from '../src/ai/prompts.js';
import { FIXTURE } from './helpers.js';

const seeded = () => { const db = openDb(':memory:'); seedNutrition(db, loadUsdaFoods(FIXTURE)); return db; };

describe('item names with counts and measures', () => {
  it('ignores numbers and measure words in the search', () => {
    expect(ftsQuery('2 slices of bread')).toBe('"bread"*');
    expect(ftsQuery('1 cup cooked rice, 150g')).toBe('"cooked"* "rice"*');
  });
  it('"2 slices of bread" finds plain white bread', () => {
    expect(shortlist(seeded(), '2 slices of bread', '').map((f) => f.name)).toContain('Bread, white, commercially prepared (includes soft bread crumbs)');
  });
  it('only measure words leaves nothing to search', () => expect(ftsQuery('2 slices')).toBeNull());
});

describe('meal prompt', () => {
  it('lists bread among foods that are not "cooked"', () => {
    expect(mealPrompt('', 'breakfast', false)).toMatch(/bread[^.]*"raw" or "packaged"/i);
  });
});
