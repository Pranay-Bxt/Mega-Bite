import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeApp, mealForm, insertReadyMeal, JPEG } from './helpers.js';
import { createPendingMeal } from '../src/meals/repo.js';

const post = (app: any, form: FormData) => app.request('/api/meals', { method: 'POST', body: form });
const count = (db: any, t: string) => (db.sqlite.prepare(`select count(*) n from ${t}`).get() as any).n;

describe('POST /api/meals', () => {
  it('creates analyzing meal and queued job', async () => {
    const { app, db } = makeApp();
    const res = await post(app, mealForm());
    expect(res.status).toBe(202);
    const { meal } = await res.json();
    expect(meal).toMatchObject({ status: 'analyzing', food_summary: 'Analyzing…', calories: 0, items: [], meal_type: 'lunch' });
    expect(meal.image_url).toMatch(/^\/uploads\/2026-12-12\/.+\.jpg$/);
    const job: any = db.sqlite.prepare('select * from jobs').get();
    expect(job).toMatchObject({ meal_id: meal.id, kind: 'meal', status: 'queued' });
  });

  it('idempotent on client_id', async () => {
    const { app, db, config } = makeApp();
    const cid = '11111111-1111-4111-8111-111111111111';
    const r1 = await post(app, mealForm({ client_id: cid }));
    const r2 = await post(app, mealForm({ client_id: cid }));
    expect(r1.status).toBe(202);
    expect(r2.status).toBe(200);
    expect((await r2.json()).meal.id).toBe((await r1.json()).meal.id);
    expect(count(db, 'meal_logs')).toBe(1);
    expect(count(db, 'jobs')).toBe(1);
    expect(fs.readdirSync(path.join(config.uploadsDir, '2026-12-12'))).toHaveLength(1);
  });

  it('photo mode without image returns 400', async () => {
    const { app } = makeApp();
    expect((await post(app, mealForm({ image: undefined }))).status).toBe(400);
  });

  it('text mode without a note returns 400', async () => {
    const { app } = makeApp();
    expect((await post(app, mealForm({ entry_mode: 'text', image: undefined, user_note: '  ' }))).status).toBe(400);
  });

  it('text mode with a note needs no image', async () => {
    const { app } = makeApp();
    const res = await post(app, mealForm({ entry_mode: 'text', image: undefined, user_note: '2 eggs' }));
    expect(res.status).toBe(202);
    expect((await res.json()).meal.image_url).toBeNull();
  });

  it('image over 5MB returns 413', async () => {
    const { app } = makeApp();
    const big = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/jpeg' });
    expect((await post(app, mealForm({ image: big }))).status).toBe(413);
  });

  it('rejects a bad date_str or client_id', async () => {
    const { app } = makeApp();
    expect((await post(app, mealForm({ date_str: '12/12/2026' }))).status).toBe(400);
    expect((await post(app, mealForm({ client_id: 'abc' }))).status).toBe(400);
  });

  it('serves the uploaded image', async () => {
    const { app } = makeApp();
    const { meal } = await (await post(app, mealForm())).json();
    const img = await app.request(meal.image_url);
    expect(img.status).toBe(200);
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(JPEG);
  });

  it('does not serve files outside uploads', async () => {
    const { app } = makeApp();
    expect((await app.request('/uploads/..%2F..%2Fetc%2Fpasswd')).status).toBe(404);
  });
});

describe('GET /api/day/:date', () => {
  it('uses client date_str', async () => {
    const { app } = makeApp();
    await post(app, mealForm({ logged_at: '2026-12-13T00:20:00+05:30', date_str: '2026-12-13' }));
    const d13 = await (await app.request('/api/day/2026-12-13')).json();
    const d12 = await (await app.request('/api/day/2026-12-12')).json();
    expect(d13.meals).toHaveLength(1);
    expect(d12.meals).toHaveLength(0);
  });

  it('day totals ignore analyzing and failed meals', async () => {
    const { app, db } = makeApp();
    insertReadyMeal(db, { calories: 500 });
    insertReadyMeal(db, { calories: 300, status: 'analyzing' });
    insertReadyMeal(db, { calories: 200, status: 'failed' });
    const d = await (await app.request('/api/day/2026-12-12')).json();
    expect(d.totals.calories).toBe(500);
    expect(d.allowance).toBe(2100);
    expect(d.remaining).toBe(1600);
    expect(d.meals).toHaveLength(3);
    expect(d.meals[0].rule_of_10).toBe(false);
  });

  it('rejects a malformed date', async () => {
    const { app } = makeApp();
    expect((await app.request('/api/day/2026-13-45x')).status).toBe(400);
  });
});

describe('PATCH /api/meals/:id', () => {
  it('patch grams rescales item and totals', async () => {
    const { app, db } = makeApp();
    const id = insertReadyMeal(db, {
      items: [
        { name: 'chicken', display_label: 'Chicken', state: 'cooked', grams: 100, source: 'ai_visual_estimate', calories: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6 },
        { name: 'rice', display_label: 'Rice', state: 'cooked', grams: 200, source: 'ai_visual_estimate', calories: 260, protein_g: 5.4, carbs_g: 56, fat_g: 0.6 },
      ],
    });
    const res = await app.request(`/api/meals/${id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ items: [{ index: 0, grams: 150 }] }),
    });
    expect(res.status).toBe(200);
    const { meal } = await res.json();
    expect(meal.items[0]).toMatchObject({ grams: 150, calories: 248, protein_g: 46.5 });
    expect(meal).toMatchObject({ calories: 508, protein_g: 51.9, carbs_g: 56, fat_g: 6 });
  });

  it('full item replacement supports delete and manual add', async () => {
    const { app, db } = makeApp();
    const id = insertReadyMeal(db);
    const items = [{ name: 'apple', display_label: 'Apple', state: 'raw', grams: 150, source: 'manual', calories: 78, protein_g: 0.4, carbs_g: 21, fat_g: 0.3 }];
    const res = await app.request(`/api/meals/${id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }),
    });
    expect((await res.json()).meal).toMatchObject({ calories: 78, items });
  });

  it('patch rejects grams 0, -5, NaN and empty items with 400 and leaves meal unchanged', async () => {
    const { app, db } = makeApp();
    const id = insertReadyMeal(db, { calories: 500 });
    for (const body of [
      { items: [{ index: 0, grams: 0 }] },
      { items: [{ index: 0, grams: -5 }] },
      { items: [{ index: 0, grams: 'NaN' }] },
      { items: [] },
      { items: [{ index: 7, grams: 50 }] },
    ]) {
      const res = await app.request(`/api/meals/${id}`, {
        method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    const row: any = db.sqlite.prepare('select calories from meal_logs where id=?').get(id);
    expect(row.calories).toBe(500);
  });

  it('patch meta fields', async () => {
    const { app, db } = makeApp();
    const id = insertReadyMeal(db);
    const res = await app.request(`/api/meals/${id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ meal_type: 'dinner', is_favorite: true, date_str: '2026-12-11' }),
    });
    expect((await res.json()).meal).toMatchObject({ meal_type: 'dinner', is_favorite: true, date_str: '2026-12-11' });
  });

  it('cannot edit items while analyzing', async () => {
    const { app, db } = makeApp();
    const id = insertReadyMeal(db, { status: 'analyzing' });
    const res = await app.request(`/api/meals/${id}`, {
      method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: [{ index: 0, grams: 10 }] }),
    });
    expect(res.status).toBe(409);
  });
});

describe('DELETE and retry', () => {
  it('delete removes row and image file', async () => {
    const { app, db, config } = makeApp();
    const { meal } = await (await post(app, mealForm())).json();
    const file = path.join(config.uploadsDir, meal.image_url.replace('/uploads/', ''));
    expect(fs.existsSync(file)).toBe(true);
    expect((await app.request(`/api/meals/${meal.id}`, { method: 'DELETE' })).status).toBe(204);
    expect(fs.existsSync(file)).toBe(false);
    expect(count(db, 'meal_logs')).toBe(0);
    expect(count(db, 'jobs')).toBe(0);
  });

  it('retry only allowed for failed meals', async () => {
    const { app, db } = makeApp();
    const { meal } = await (await post(app, mealForm())).json();
    expect((await app.request(`/api/meals/${meal.id}/retry`, { method: 'POST' })).status).toBe(409);
    db.sqlite.prepare("update meal_logs set status='failed', error='bad json' where id=?").run(meal.id);
    db.sqlite.prepare("update jobs set status='failed', attempts=2 where meal_id=?").run(meal.id);
    const res = await app.request(`/api/meals/${meal.id}/retry`, { method: 'POST' });
    expect(res.status).toBe(202);
    expect((await res.json()).meal).toMatchObject({ status: 'analyzing', error: null });
    expect(db.sqlite.prepare('select status, attempts from jobs where meal_id=?').get(meal.id)).toEqual({ status: 'queued', attempts: 0 });
  });

  it('GET /api/jobs?pending=1 lists queued jobs', async () => {
    const { app } = makeApp();
    const { meal } = await (await post(app, mealForm())).json();
    const { jobs } = await (await app.request('/api/jobs?pending=1')).json();
    expect(jobs).toEqual([{ meal_id: meal.id, status: 'queued', attempts: 0, last_error: null }]);
  });

  it('unknown meal id returns 404', async () => {
    const { app } = makeApp();
    expect((await app.request('/api/meals/999', { method: 'DELETE' })).status).toBe(404);
  });
});

describe('createPendingMeal', () => {
  it('returns the existing meal when the client_id was inserted in the meantime', async () => {
    const { db } = makeApp();
    const m = { client_id: '22222222-2222-4222-8222-222222222222', date_str: '2026-12-12', logged_at: '2026-12-12T13:00:00+01:00', meal_type: 'lunch', entry_mode: 'text', image_path: null, user_note: 'eggs' };
    const first = createPendingMeal(db, m);
    const second = createPendingMeal(db, m); // simulates the losing side of a race that passed the pre-check
    expect(first.created).toBe(true);
    expect(second).toMatchObject({ created: false });
    expect(second.meal.id).toBe(first.meal.id);
    expect(count(db, 'jobs')).toBe(1);
  });
});
