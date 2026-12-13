import { describe, it, expect } from 'vitest';
import { insertReadyMeal, makeApp } from './helpers.js';

const post = (app: any, url: string, body: unknown) =>
  app.request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const get = async (app: any, url: string) => { const r = await app.request(url); return { status: r.status, body: r.status === 200 ? await r.json() : null }; };

describe('day status (allowance 2100, hit = within 150 kcal either way)', () => {
  it('marks hit, miss and none', async () => {
    const { app, db } = makeApp();
    insertReadyMeal(db, { date_str: '2026-12-01', calories: 2250 });
    insertReadyMeal(db, { date_str: '2026-12-02', calories: 2251 });
    insertReadyMeal(db, { date_str: '2026-12-03', calories: 3000, status: 'analyzing' });
    insertReadyMeal(db, { date_str: '2026-12-05', calories: 1950 });
    insertReadyMeal(db, { date_str: '2026-12-06', calories: 1949 });
    const { status, body } = await get(app, '/api/calendar/2026/12');
    expect(status).toBe(200);
    expect(body.days).toHaveLength(31);
    expect(body.days.slice(0, 6).map((d: any) => d.status)).toEqual(['hit', 'miss', 'none', 'none', 'hit', 'miss']);
    expect(body.days[0]).toMatchObject({ date: '2026-12-01', calories: 2250, allowance: 2100 });
  });

  it('gives each logged day a deficit against the maintenance in use, and totals the month', async () => {
    const { app, db } = makeApp();
    const { updateSettings } = await import('../src/db/settings.js');
    let { body } = await get(app, '/api/calendar/2026/12');
    expect(body).toMatchObject({ total_deficit: null, fat_kg: null, logged_days: 0 });
    updateSettings(db, { maintenanceKcal: 2800, dailyCalorieGoal: 2100, eatBackPct: 50 });
    (await import('../src/goal/history.js')).recordPlan(db, '2026-11-01', 2800, 2100);
    insertReadyMeal(db, { date_str: '2026-12-01', calories: 2000 });
    insertReadyMeal(db, { date_str: '2026-12-02', calories: 2600 });
    await post(app, '/api/workouts', { date_str: '2026-12-02', logged_at: '2026-12-02T18:00:00+01:00', activity_type: 'custom', duration_mins: 60, calories_override: 400 });
    ({ body } = await get(app, '/api/calendar/2026/12'));
    expect(body.days[0].deficit).toBe(800);
    expect(body.days[1].deficit).toBe(400); // 2800 + 200 eaten back − 2600
    expect(body.days[2].deficit).toBeNull();
    expect(body).toMatchObject({ total_deficit: 1200, fat_kg: 0.16, logged_days: 2 });
  });

  it('leaves the unfinished day out of the month total', async () => {
    const { app, db } = makeApp();
    const { updateSettings } = await import('../src/db/settings.js');
    updateSettings(db, { maintenanceKcal: 2800 });
    (await import('../src/goal/history.js')).recordPlan(db, '2026-11-01', 2800, 2100);
    insertReadyMeal(db, { date_str: '2026-12-01', calories: 2000 });
    insertReadyMeal(db, { date_str: '2026-12-02', calories: 500 });
    const { body } = await get(app, '/api/calendar/2026/12?today=2026-12-02');
    expect(body.days[1].deficit).toBe(2300);
    expect(body).toMatchObject({ total_deficit: 800, logged_days: 1 });
  });

  it('shows workouts and weigh-ins on their days', async () => {
    const { app } = makeApp();
    await post(app, '/api/weight', { date_str: '2026-02-03', weight_kg: 90 });
    await post(app, '/api/workouts', { date_str: '2026-02-03', logged_at: '2026-02-03T18:00:00+01:00', activity_type: 'gym', duration_mins: 60 });
    const { body } = await get(app, '/api/calendar/2026/2');
    expect(body.days).toHaveLength(28);
    expect(body.days[2]).toMatchObject({ date: '2026-02-03', workouts: 1, weight_kg: 90 });
    expect(body.days[2].allowance).toBeGreaterThan(2100);
    expect(body.days[3]).toMatchObject({ workouts: 0, weight_kg: null, status: 'none' });
  });

  it('rejects a bad month', async () => {
    const { app } = makeApp();
    expect((await get(app, '/api/calendar/2026/13')).status).toBe(400);
    expect((await get(app, '/api/calendar/abcd/1')).status).toBe(400);
  });
});

describe('GET /api/week/:date', () => {
  it('summarises the 7 days ending on the date', async () => {
    const { app, db } = makeApp();
    insertReadyMeal(db, { date_str: '2026-12-13', calories: 1900 }); // 46.5 g protein each
    insertReadyMeal(db, { date_str: '2026-12-10', calories: 2300 });
    insertReadyMeal(db, { date_str: '2026-12-06', calories: 5000 }); // outside the week
    await post(app, '/api/workouts', { date_str: '2026-12-12', logged_at: '2026-12-12T18:00:00+01:00', activity_type: 'gym', duration_mins: 60 });
    await post(app, '/api/weight', { date_str: '2026-12-07', weight_kg: 91 });
    await post(app, '/api/weight', { date_str: '2026-12-13', weight_kg: 90 });
    const { status, body } = await get(app, '/api/week/2026-12-13');
    expect(status).toBe(200);
    expect(body.days.map((d: any) => d.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(body).toMatchObject({ logged_days: 2, workout_days: 1, avg_calories: 2100, avg_protein_g: 46.5, avg_under_allowance: 0 });
    expect(body.weight_change_kg).toBeCloseTo(-0.25, 2); // EMA 91 → 90.75
    expect(body.days[6]).toMatchObject({ status: 'miss', weight_kg: 90 }); // 200 under
  });

  it('is all zeros before any data', async () => {
    const { app } = makeApp();
    const { body } = await get(app, '/api/week/2026-01-07');
    expect(body).toMatchObject({ logged_days: 0, workout_days: 0, avg_calories: 0, avg_protein_g: 0, avg_under_allowance: 0, weight_change_kg: null });
    expect(body.days).toHaveLength(7);
  });

  it('rejects a bad date', async () => {
    expect((await get(makeApp().app, '/api/week/2026-13-01')).status).toBe(400);
  });
});

describe('week averages skip the unfinished day', () => {
  it('leaves today out of the averages but keeps its bar', async () => {
    const { app, db } = makeApp();
    insertReadyMeal(db, { date_str: '2026-12-12', calories: 2000 });
    insertReadyMeal(db, { date_str: '2026-12-13', calories: 600 });
    const { body } = await get(app, '/api/week/2026-12-13?today=2026-12-13');
    expect(body).toMatchObject({ logged_days: 1, avg_calories: 2000, avg_under_allowance: 100 });
    expect(body.days[6]).toMatchObject({ date: '2026-12-13', calories: 600 });
    const all = await get(app, '/api/week/2026-12-13');
    expect(all.body.avg_calories).toBe(1300);
  });
});
