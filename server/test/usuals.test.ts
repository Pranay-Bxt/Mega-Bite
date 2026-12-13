import { describe, it, expect } from 'vitest';
import { insertReadyMeal, makeApp } from './helpers.js';

const item = (name: string, grams: number) =>
  ({ name, display_label: name, state: 'cooked', grams, source: 'db', calories: grams, protein_g: 1, carbs_g: 1, fat_g: 1 });
const CHICKEN = [item('chicken breast', 180), item('rice', 150)];
const OATS = [item('oats', 40), item('milk', 250)];
const EGGS = [item('egg', 100)];

function add(db: any, date: string, items: any[], o: { fav?: boolean; summary?: string; status?: string } = {}) {
  const id = insertReadyMeal(db, { date_str: date, items, status: o.status });
  db.sqlite.prepare('update meal_logs set is_favorite=?, food_summary=?, logged_at=? where id=?')
    .run(o.fav ? 1 : 0, o.summary ?? items[0].name, `${date}T12:00:00+01:00`, id);
  return id;
}
const usuals = async (app: any, today = '2026-12-13') => {
  const res = await app.request(`/api/meals/usuals?today=${today}`);
  return { status: res.status, body: res.status === 200 ? await res.json() : null };
};
const ids = (b: any) => b.meals.map((m: any) => m.id);

describe('GET /api/meals/usuals', () => {
  it('is empty with no meals', async () => {
    const { app } = makeApp();
    expect((await usuals(app)).body).toEqual({ meals: [] });
  });

  it('lists starred meals first, newest first', async () => {
    const { app, db } = makeApp();
    const old = add(db, '2026-11-01', EGGS, { fav: true });
    const recent = add(db, '2026-12-10', OATS, { fav: true });
    add(db, '2026-12-12', CHICKEN);
    expect(ids((await usuals(app)).body)).toEqual([recent, old]);
  });

  it('adds meals repeated on 2+ days in the last 14 days, newest copy once', async () => {
    const { app, db } = makeApp();
    add(db, '2026-12-05', CHICKEN);
    const newest = add(db, '2026-12-12', CHICKEN);
    add(db, '2026-12-12', OATS); // one day only
    expect(ids((await usuals(app)).body)).toEqual([newest]);
  });

  it('ignores repeats older than 14 days and same-day repeats', async () => {
    const { app, db } = makeApp();
    add(db, '2026-11-20', CHICKEN);
    add(db, '2026-11-25', CHICKEN);
    add(db, '2026-12-12', EGGS);
    add(db, '2026-12-12', EGGS);
    expect(ids((await usuals(app)).body)).toEqual([]);
  });

  it('does not list a starred meal twice through its repeats', async () => {
    const { app, db } = makeApp();
    const fav = add(db, '2026-12-01', CHICKEN, { fav: true });
    add(db, '2026-12-11', CHICKEN);
    add(db, '2026-12-12', CHICKEN);
    expect(ids((await usuals(app)).body)).toEqual([fav]);
  });

  it('skips meals that are not ready and caps the list at 8', async () => {
    const { app, db } = makeApp();
    add(db, '2026-12-12', EGGS, { fav: true, status: 'failed' });
    for (let i = 0; i < 10; i++) add(db, `2026-12-0${(i % 9) + 1}`, [item(`food ${i}`, 10)], { fav: true });
    const b = (await usuals(app)).body;
    expect(b.meals).toHaveLength(8);
    expect(b.meals.every((m: any) => m.status === 'ready')).toBe(true);
  });

  it('bad or missing today → 400', async () => {
    const { app } = makeApp();
    expect((await usuals(app, 'tomorrow')).status).toBe(400);
    expect((await app.request('/api/meals/usuals')).status).toBe(400);
  });
});
