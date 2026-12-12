import { describe, it, expect } from 'vitest';
import { openDb } from '../src/db/open.js';
import type { OllamaClient } from '../src/ai/ollama.js';
import type { MealItem } from '../src/domain/nutrition.js';
import { loadUsdaFoods, seedNutrition } from '../src/nutrition/usda.js';
import { applyFood, groundItems } from '../src/nutrition/ground.js';
import { lookupFood } from '../src/nutrition/match.js';
import { FIXTURE } from './helpers.js';

const seeded = () => { const db = openDb(':memory:'); seedNutrition(db, loadUsdaFoods(FIXTURE)); return db; };
const item = (o: Partial<MealItem>): MealItem => ({
  name: 'x', display_label: 'x', state: 'cooked', grams: 100, source: 'user_note', calories: 100, protein_g: 10, carbs_g: 10, fat_g: 0, ...o,
});
const meal = () => [
  item({ name: 'chicken breast', display_label: 'Chicken breast (180g)', grams: 180, calories: 158, protein_g: 36, carbs_g: 0, fat_g: 1.5 }),
  item({ name: 'cooked rice', display_label: 'Rice (150g)', grams: 150, calories: 140, protein_g: 2, carbs_g: 33, fat_g: 0 }),
  item({ name: 'olive oil', display_label: 'Olive oil (5g)', state: 'raw', grams: 5, calories: 45, protein_g: 0, carbs_g: 0, fat_g: 5 }),
];

function picker(responses: (string | Error)[]) {
  const calls: any[] = [];
  const client: OllamaClient = {
    async chat(req) { calls.push(req); const r = responses.shift(); if (r instanceof Error) throw r; return r ?? '{}'; },
    async ping() { return true; },
  };
  return { client, calls };
}
const firstForAll = (n: number) => JSON.stringify({ choices: Array.from({ length: n }, (_, i) => ({ item: i + 1, candidate: 1 })) });

describe('applyFood', () => {
  it('computes per-100g macros', () => {
    const food = lookupFood(seeded(), 'fdc:171477')!;
    expect(applyFood(item({ grams: 180 }), food)).toMatchObject({
      grams: 180, calories: 297, protein_g: 55.8, carbs_g: 0, fat_g: 6.4, source: 'db', food_ref: 'fdc:171477',
      match_name: 'Chicken, broilers or fryers, breast, meat only, cooked, roasted',
    });
  });
});

describe('groundItems', () => {
  it('chicken and rice meal is grounded', async () => {
    const { client, calls } = picker([firstForAll(3)]);
    const out = await groundItems({ db: seeded(), ollama: client, model: 'm' }, meal());
    expect(calls).toHaveLength(1);
    expect(out.map((i) => i.source)).toEqual(['db', 'db', 'db']);
    expect(out.map((i) => i.calories)).toEqual([297, 195, 45]);
    expect(out.reduce((a, i) => a + i.calories, 0)).toBe(537);
  });

  it('alias hit needs no model call', async () => {
    const db = seeded();
    db.sqlite.prepare("insert into food_aliases values ('chicken breast','cooked','fdc:171477')").run();
    const { client, calls } = picker([]);
    const out = await groundItems({ db, ollama: client, model: 'm' }, [meal()[0]]);
    expect(calls).toHaveLength(0);
    expect(out[0].calories).toBe(297);
  });

  it('picker failure keeps model macros as ai_fallback', async () => {
    const { client } = picker([new Error('boom')]);
    const out = await groundItems({ db: seeded(), ollama: client, model: 'm' }, meal());
    expect(out.map((i) => i.source)).toEqual(['ai_fallback', 'ai_fallback', 'ai_fallback']);
    expect(out[0].calories).toBe(158);
  });

  it('a null from the batch is re-asked for that item alone', async () => {
    const { client, calls } = picker([
      JSON.stringify({ choices: [{ item: 1, candidate: 1 }, { item: 2, candidate: 1 }, { item: 3, candidate: null }] }),
      JSON.stringify({ choices: [{ item: 1, candidate: 1 }] }),
    ]);
    const out = await groundItems({ db: seeded(), ollama: client, model: 'm' }, meal());
    expect(calls).toHaveLength(2);
    expect(calls[1].prompt).toContain('Olive oil (5g)');
    expect(calls[1].prompt).not.toContain('Rice (150g)');
    expect(out.map((i) => i.source)).toEqual(['db', 'db', 'db']);
  });

  it('a null pick and an empty shortlist both become ai_fallback', async () => {
    const { client } = picker([JSON.stringify({ choices: [{ item: 1, candidate: null }] }), JSON.stringify({ choices: [{ item: 1, candidate: null }] })]);
    const out = await groundItems({ db: seeded(), ollama: client, model: 'm' },
      [meal()[0], item({ name: 'dragonfruit smoothie', calories: 120, protein_g: 2, carbs_g: 28, fat_g: 0.5 })]);
    expect(out.map((i) => i.source)).toEqual(['ai_fallback', 'ai_fallback']);
  });

  it('a pick more than 3x off the model density is rejected', async () => {
    const { client } = picker([JSON.stringify({ choices: [{ item: 1, candidate: 1 }] })]);
    // model: 150 g rice = 128 kcal (85/100 g); candidate 1 for "rice cakes" is 387/100 g (4.5x)
    const out = await groundItems({ db: seeded(), ollama: client, model: 'm' },
      [item({ name: 'rice cakes', grams: 150, calories: 128, protein_g: 3, carbs_g: 28, fat_g: 0.3 })]);
    expect(out[0].source).toBe('ai_fallback');
  });

  it('impossible density means the grams are wrong: no grounding, no model call', async () => {
    const { client, calls } = picker([]);
    const out = await groundItems({ db: seeded(), ollama: client, model: 'm' },
      [item({ name: 'chicken breast', grams: 2, calories: 97, protein_g: 13, carbs_g: 1, fat_g: 5 })]);
    expect(calls).toHaveLength(0);
    expect(out[0]).toMatchObject({ source: 'ai_fallback', grams: 2, calories: 97 });
  });

  it('without USDA data the items are left as the model gave them', async () => {
    const { client, calls } = picker([]);
    const out = await groundItems({ db: openDb(':memory:'), ollama: client, model: 'm' }, meal());
    expect(calls).toHaveLength(0);
    expect(out.map((i) => i.source)).toEqual(['user_note', 'user_note', 'user_note']);
  });
});
