import { describe, it, expect } from 'vitest';
import { loadUsdaFoods, seedNutrition } from '../src/nutrition/usda.js';
import { FIXTURE, insertReadyMeal, makeApp } from './helpers.js';

function app() {
  const ctx = makeApp();
  seedNutrition(ctx.db, loadUsdaFoods(FIXTURE));
  return ctx;
}
const patch = (a: any, id: number, body: object) =>
  a.request(`/api/meals/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const aiItem = (grams: number) => ({ name: 'chicken breast', display_label: 'Chicken', state: 'cooked', grams, source: 'ai_fallback', calories: 100, protein_g: 20, carbs_g: 0, fat_g: 2 });

describe('GET /api/foods/search', () => {
  it('returns USDA foods for "chicken breast"', async () => {
    const { app: a } = app();
    const { foods } = await (await a.request('/api/foods/search?q=chicken%20breast')).json();
    expect(foods.length).toBeGreaterThanOrEqual(3);
    expect(foods[0]).toHaveProperty('food_ref');
    expect(foods[0]).toHaveProperty('kcal');
  });

  it('lists saved foods first', async () => {
    const { app: a, db } = app();
    db.sqlite.prepare("insert into saved_foods (name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, created_at) values ('Chicken breast wrap', 200, 15, 20, 6, 'now')").run();
    const { foods } = await (await a.request('/api/foods/search?q=chicken')).json();
    expect(foods[0].food_ref).toMatch(/^saved:/);
  });

  it('empty query returns []', async () => {
    const { app: a } = app();
    expect((await (await a.request('/api/foods/search?q=')).json()).foods).toEqual([]);
  });
});

describe('PATCH replace', () => {
  it('replace recomputes at current grams and stores an alias', async () => {
    const { app: a, db } = app();
    const id = insertReadyMeal(db, { items: [aiItem(150)] });
    const res = await patch(a, id, { replace: { index: 0, food_ref: 'fdc:171477' } });
    expect(res.status).toBe(200);
    const { meal } = await res.json();
    expect(meal.items[0]).toMatchObject({ calories: 248, source: 'db', food_ref: 'fdc:171477' });
    expect(meal.calories).toBe(248);
    expect(db.sqlite.prepare('select * from food_aliases').all()).toEqual([{ alias: 'chicken breast', state: 'cooked', food_ref: 'fdc:171477' }]);
  });

  it('replace after a grams edit uses the new grams', async () => {
    const { app: a, db } = app();
    const id = insertReadyMeal(db, { items: [aiItem(100)] });
    await patch(a, id, { items: [{ index: 0, grams: 200 }] });
    const { meal } = await (await patch(a, id, { replace: { index: 0, food_ref: 'fdc:171477' } })).json();
    expect(meal.items[0]).toMatchObject({ grams: 200, calories: 330 });
  });

  it('a second replace updates the alias', async () => {
    const { app: a, db } = app();
    const id = insertReadyMeal(db, { items: [aiItem(100)] });
    await patch(a, id, { replace: { index: 0, food_ref: 'fdc:171477' } });
    await patch(a, id, { replace: { index: 0, food_ref: 'fdc:171478' } });
    expect(db.sqlite.prepare('select food_ref from food_aliases').all()).toEqual([{ food_ref: 'fdc:171478' }]);
  });

  it('replace with unknown food_ref or index returns 400 and leaves the meal unchanged', async () => {
    const { app: a, db } = app();
    const id = insertReadyMeal(db, { items: [aiItem(100)] });
    expect((await patch(a, id, { replace: { index: 0, food_ref: 'fdc:1' } })).status).toBe(400);
    expect((await patch(a, id, { replace: { index: 3, food_ref: 'fdc:171477' } })).status).toBe(400);
    expect((await patch(a, id, { replace: { index: 0, food_ref: 'drop table' } })).status).toBe(400);
    expect((db.sqlite.prepare('select calories from meal_logs where id=?').get(id) as any).calories).toBe(500);
    expect(db.sqlite.prepare('select count(*) n from food_aliases').get()).toEqual({ n: 0 });
  });
});
