import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { insertReadyMeal, makeApp, mealForm } from './helpers.js';

const body = (o: object = {}) => ({
  client_id: randomUUID(), date_str: '2026-12-13', logged_at: '2026-12-13T19:30:00+01:00', meal_type: 'dinner', ...o,
});
const clone = (app: any, id: number, b: object) =>
  app.request(`/api/meals/${id}/clone`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
const count = (db: any, t: string) => (db.sqlite.prepare(`select count(*) n from ${t}`).get() as any).n;

describe('POST /api/meals/:id/clone', () => {
  it('copies a ready meal as a new ready meal, with no analysis job', async () => {
    const { app, db } = makeApp();
    const src = insertReadyMeal(db, { calories: 534 });
    db.sqlite.prepare('update meal_logs set is_favorite=1, user_note=?, ai_confidence=? where id=?').run('180g chicken', 'high', src);
    const res = await clone(app, src, body());
    expect(res.status).toBe(201);
    const { meal } = await res.json();
    expect(meal).toMatchObject({
      status: 'ready', entry_mode: 'clone', is_favorite: false, date_str: '2026-12-13', meal_type: 'dinner',
      logged_at: '2026-12-13T19:30:00+01:00', food_summary: 'Chicken', calories: 534, user_note: '180g chicken', ai_confidence: 'high',
    });
    expect(meal.id).not.toBe(src);
    expect(meal.items).toHaveLength(1);
    expect(count(db, 'jobs')).toBe(0);
  });

  it('the same client_id twice gives one meal', async () => {
    const { app, db } = makeApp();
    const src = insertReadyMeal(db);
    const b = body();
    expect((await clone(app, src, b)).status).toBe(201);
    const again = await clone(app, src, b);
    expect(again.status).toBe(200);
    expect(count(db, 'meal_logs')).toBe(2);
  });

  it('gives the copy its own photo that survives deleting the original', async () => {
    const { app, db } = makeApp();
    const created = await (await app.request('/api/meals', { method: 'POST', body: mealForm({ date_str: '2026-12-12' }) })).json();
    const src = created.meal;
    db.sqlite.prepare("update meal_logs set status='ready', items_json=? where id=?").run(JSON.stringify([
      { name: 'chicken', display_label: 'Chicken', state: 'cooked', grams: 150, source: 'user_note', calories: 250, protein_g: 46, carbs_g: 0, fat_g: 5 },
    ]), src.id);
    const { meal: copy } = await (await clone(app, src.id, body())).json();
    expect(copy.image_url).toBeTruthy();
    expect(copy.image_url).not.toBe(src.image_url);
    expect((await app.request(`/api/meals/${src.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await app.request(src.image_url)).status).toBe(404);
    expect((await app.request(copy.image_url)).status).toBe(200);
  });

  it('refuses meals that are still analyzing or failed', async () => {
    const { app, db } = makeApp();
    for (const status of ['analyzing', 'failed']) {
      const src = insertReadyMeal(db, { status });
      expect((await clone(app, src, body())).status).toBe(409);
    }
    expect(count(db, 'meal_logs')).toBe(2);
  });

  it('unknown meal → 404, bad body → 400', async () => {
    const { app, db } = makeApp();
    expect((await clone(app, 999, body())).status).toBe(404);
    const src = insertReadyMeal(db);
    expect((await clone(app, src, body({ client_id: 'nope' }))).status).toBe(400);
    expect((await clone(app, src, body({ meal_type: 'brunch' }))).status).toBe(400);
    expect((await clone(app, src, { ...body(), extra: 1 })).status).toBe(400);
  });
});
