import { describe, it, expect } from 'vitest';
import { makeApp } from './helpers.js';
import { updateSettings, getSettings } from '../src/db/settings.js';
import { upsertWeight } from '../src/weight/repo.js';
import { addDays } from '../src/day/summary.js';

const TODAY = '2026-12-13';
const get = async (app: any) => (await app.request(`/api/goal?today=${TODAY}`)).json();
const meal = (db: any, date: string, kcal: number) => db.sqlite.prepare(
  `INSERT INTO meal_logs (client_id, date_str, logged_at, meal_type, entry_mode, food_summary, items_json, calories, protein_g, carbs_g, fat_g, status)
   VALUES (?, ?, ?, 'lunch', 'text', 'x', '[]', ?, 0, 0, 0, 'ready')`).run(`${date}-${kcal}-${Math.random()}`, date, `${date}T12:00:00Z`, kcal);

describe('GET /api/goal', () => {
  it('explains what is missing before a profile or weigh-ins exist', async () => {
    const { app } = makeApp();
    const g = await get(app);
    expect(g).toMatchObject({ profile_complete: false, formula: null, bmr: null, check_in_due: false, suggestion: null });
    expect(g.measured.reason).toMatch(/14 days/);
    expect(g.weight_kg).toBe(75);
  });
  it('gives the formula maintenance and the pace of the current plan', async () => {
    const { app, db } = makeApp();
    updateSettings(db, { sex: 'male', age: 30, heightCm: 180, activity: 'desk', weightKg: 90, targetDeficitKcal: 700 });
    const g = await get(app);
    expect(g).toMatchObject({ profile_complete: true, bmr: 1880, formula: 2256, suggestion: { maintenance: 2256, source: 'formula', goal: 1556 } });
    expect(g.current.pace).toEqual({ days_per_kg: 11, kg_per_week: 0.64 });
  });
  it('uses measured maintenance once 3 weeks of meals and weigh-ins exist', async () => {
    const { app, db } = makeApp();
    updateSettings(db, { sex: 'male', age: 30, heightCm: 180, activity: 'desk', targetDeficitKcal: 500 });
    for (let i = 1; i <= 21; i++) meal(db, addDays(TODAY, -i), 2000);
    for (let i = 0; i <= 22; i++) upsertWeight(db, addDays(TODAY, -22 + i), 92 - i * 0.05);
    const g = await get(app);
    expect(g.measured.kcal).toBeGreaterThan(2000);
    expect(g.measured.logged_days).toBe(21);
    expect(g.suggestion).toMatchObject({ source: 'measured', maintenance: g.measured.kcal, goal: g.measured.kcal - 500 });
  });
  it('is due for a check-in 21 days after the goal was set', async () => {
    const { app, db } = makeApp();
    updateSettings(db, { goalSetOn: addDays(TODAY, -20), goalStartKg: 92, maintenanceKcal: 2400 });
    upsertWeight(db, TODAY, 90);
    expect((await get(app)).check_in_due).toBe(false);
    updateSettings(db, { goalSetOn: addDays(TODAY, -21) });
    const g = await get(app);
    expect(g.check_in_due).toBe(true);
    expect(g.current).toMatchObject({ days_since: 21, start_kg: 92, change_kg: -2 });
  });
});

describe('POST /api/goal/apply', () => {
  it('sets the daily goal, the maintenance used, the date and the start weight', async () => {
    const { app, db } = makeApp();
    upsertWeight(db, TODAY, 90);
    const r = await app.request('/api/goal/apply', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ maintenance: 2450, mode: 'cut', amount: 700, today: TODAY }) });
    expect(r.status).toBe(200);
    expect(getSettings(db)).toMatchObject({ dailyCalorieGoal: 1750, maintenanceKcal: 2450, goalMode: 'cut', targetDeficitKcal: 700, goalSetOn: TODAY, goalStartKg: 90 });
    expect((await r.json()).current.goal).toBe(1750);
  });
  it('handles gain and refuses a goal out of range', async () => {
    const { app, db } = makeApp();
    const post = (b: object) => app.request('/api/goal/apply', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ today: TODAY, ...b }) });
    expect((await post({ maintenance: 2450, mode: 'gain', amount: 300 })).status).toBe(200);
    expect(getSettings(db).dailyCalorieGoal).toBe(2750);
    expect((await post({ maintenance: 1500, mode: 'cut', amount: 1000 })).status).toBe(400);
    expect((await post({ maintenance: 2450, mode: 'cut', amount: -5 })).status).toBe(400);
  });
});

describe('review fixes', () => {
  const apply = (app: any, b: object) => app.request('/api/goal/apply', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  it('gets the true burn from steady daily weigh-ins that start inside the window', async () => {
    const { app, db } = makeApp();
    for (let i = 1; i <= 21; i++) meal(db, addDays(TODAY, -i), 2000);
    for (let i = 15; i >= 2; i--) upsertWeight(db, addDays(TODAY, -i), 90 - 0.1 * (15 - i));
    expect((await get(app)).measured.kcal).toBe(2770);
  });
  it('refuses two weigh-ins a day apart', async () => {
    const { app, db } = makeApp();
    for (let i = 1; i <= 21; i++) meal(db, addDays(TODAY, -i), 2000);
    upsertWeight(db, addDays(TODAY, -21), 90);
    upsertWeight(db, addDays(TODAY, -20), 89);
    expect((await get(app)).measured.reason).toMatch(/weigh/i);
  });
  it('says when the weight is not from a weigh-in, and does not store it as the start weight', async () => {
    const { app, db } = makeApp();
    expect((await get(app)).weight_source).toBe('settings');
    await apply(app, { maintenance: 2450, mode: 'cut', amount: 500, today: TODAY });
    expect(getSettings(db).goalStartKg).toBeNull();
    upsertWeight(db, TODAY, 92);
    const g = await get(app);
    expect(g.weight_source).toBe('trend');
    expect(g.current.change_kg).toBeNull();
  });
  it('keeps past days on the plan they were eaten under', async () => {
    const { app, db } = makeApp();
    const cal = async () => (await (await app.request('/api/calendar/2026/12')).json()).days;
    meal(db, '2026-11-30', 2000);
    meal(db, '2026-12-05', 2000);
    meal(db, '2026-12-11', 1700);
    await apply(app, { maintenance: 2600, mode: 'cut', amount: 700, today: '2026-12-01' });
    let days = await cal();
    expect(days[4]).toMatchObject({ deficit: 600, status: 'hit' });
    await apply(app, { maintenance: 2400, mode: 'cut', amount: 700, today: '2026-12-10' });
    days = await cal();
    expect(days[4]).toMatchObject({ deficit: 600, status: 'hit', allowance: 1900 });
    expect(days[10]).toMatchObject({ deficit: 700, allowance: 1700 });
    const nov = (await (await app.request('/api/calendar/2026/11')).json()).days;
    expect(nov[29].deficit).toBeNull();
  });
});
