import { describe, it, expect } from 'vitest';
import { insertReadyMeal, makeApp } from './helpers.js';
import { updateSettings } from '../src/db/settings.js';

const TODAY = '2026-12-13';
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const home = async (app: any, today = TODAY) => (await app.request(`/api/home?today=${today}`)).json();
const workout = (app: any, date: string, activity_type: string) =>
  app.request('/api/workouts', json('POST', { date_str: date, logged_at: `${date}T18:00:00+01:00`, activity_type, duration_mins: 60 }));
const learn = async (app: any, date: string, minutes: number) => {
  const g = (await (await app.request('/api/growth/goals', json('POST', { name: 'Rust', target_hours: 100 }))).json()).goal;
  await app.request('/api/growth/sessions', json('POST', { goal_id: g.id, date_str: date, minutes, logged_at: `${date}T21:00:00+01:00` }));
};

describe('daily checks', () => {
  it('are all grey with nothing logged', async () => {
    const { app } = makeApp();
    expect((await home(app)).today).toMatchObject({
      nutrition: { status: 'none', kcal: 0 }, training: { done: false, types: [] },
      upskilling: { minutes: 0, target: 60, done: false }, greens: 0,
    });
  });
  it('go green: on-target eating, any workout, learning time reaching the daily target', async () => {
    const { app, db } = makeApp();
    insertReadyMeal(db, { date_str: TODAY, calories: 2200 }); // allowance 2100 + half of a 263 kcal gym session = 2232
    await workout(app, TODAY, 'gym');
    await learn(app, TODAY, 60);
    const t = (await home(app)).today;
    expect(t.training).toEqual({ done: true, types: ['gym'] });
    expect(t.upskilling).toEqual({ minutes: 60, target: 60, done: true });
    expect(t.nutrition).toEqual({ status: 'green', kcal: 2200, allowance: 2232 });
    expect(t.greens).toBe(3);
  });
  it('learning logged on another day counts for that day only', async () => {
    const { app } = makeApp();
    await learn(app, '2026-12-12', 90);
    expect((await home(app)).today.upskilling.minutes).toBe(0);
    expect((await home(app, '2026-12-12')).today.upskilling.done).toBe(true);
  });
});

describe('30-day challenge', () => {
  it('is null until a start date is set', async () => {
    const { app } = makeApp();
    expect((await home(app)).challenge).toBeNull();
  });
  it('counts the day, fills the grid up to today and counts full days', async () => {
    const { app, db } = makeApp();
    updateSettings(db, { challengeStart: '2026-12-11', challengeDays: 30, growthDailyMinutes: 30 });
    insertReadyMeal(db, { date_str: '2026-12-11', calories: 2350 }); // allowance 2100 + half of football 562 = 2381
    await workout(app, '2026-12-11', 'football');
    await learn(app, '2026-12-11', 30);
    const c = (await home(app)).challenge;
    expect(c).toMatchObject({ start: '2026-12-11', days: 30, day: 3, status: 'active', full_days: 1 });
    expect(c.grid.map((d: any) => [d.date, d.greens])).toEqual([['2026-12-11', 3], ['2026-12-12', 0], ['2026-12-13', 0]]);
  });
  it('before the start and after the end', async () => {
    const { app, db } = makeApp();
    updateSettings(db, { challengeStart: '2026-12-20' });
    expect((await home(app)).challenge).toMatchObject({ status: 'upcoming', day: 0, grid: [] });
    updateSettings(db, { challengeStart: '2026-11-01', challengeDays: 30 });
    const c = (await home(app)).challenge;
    expect(c).toMatchObject({ status: 'done', day: 30 });
    expect(c.grid).toHaveLength(30);
  });
});

describe('training calendar data', () => {
  it('lists the workout types on each calendar day', async () => {
    const { app } = makeApp();
    await workout(app, '2026-12-02', 'gym');
    await workout(app, '2026-12-02', 'football');
    const days = (await (await app.request('/api/calendar/2026/12')).json()).days;
    expect(days[1].workout_types).toEqual(['gym', 'football']);
    expect(days[2].workout_types).toEqual([]);
  });
});

describe('this week, day by day', () => {
  it('lists the last 7 days, each with its deficit, learning by goal and training', async () => {
    const { app, db } = makeApp();
    updateSettings(db, { maintenanceKcal: 2600, goalSetOn: '2026-12-01' } as any);
    db.sqlite.prepare("insert into goal_history (set_on, maintenance_kcal, goal_kcal) values ('2026-12-01', 2600, 2100)").run();
    insertReadyMeal(db, { date_str: '2026-12-08', calories: 2100 });
    const g = (await (await app.request('/api/growth/goals', json('POST', { name: 'Portfolio website', target_hours: 80 }))).json()).goal;
    const r = (await (await app.request('/api/growth/goals', json('POST', { name: 'Rust', target_hours: 100 }))).json()).goal;
    for (const [id, m] of [[g.id, 180], [r.id, 60]]) {
      await app.request('/api/growth/sessions', json('POST', { goal_id: id, date_str: '2026-12-08', minutes: m, logged_at: '2026-12-08T21:00:00+01:00' }));
    }
    await workout(app, '2026-12-08', 'gym');
    const w = (await home(app)).week;
    expect(w.map((d: any) => d.date)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    const mon = w[1];
    expect(mon.nutrition).toMatchObject({ status: 'green', kcal: 2100, deficit: 500 + Math.round(mon.nutrition.allowance - 2100) });
    expect(mon.learning).toEqual({ minutes: 240, target: 60, done: true, goals: [{ name: 'Portfolio website', minutes: 180 }, { name: 'Rust', minutes: 60 }] });
    expect(mon.training).toEqual({ done: true, types: ['gym'], sessions: 1, minutes: 60 });
    expect(w[0]).toMatchObject({ future: false, nutrition: { status: 'none', deficit: null }, learning: { minutes: 0, goals: [] }, training: { sessions: 0 } });
  });

  it('is always the 7 days ending today, so a Monday still shows a full week', async () => {
    const { app } = makeApp();
    const w = (await home(app, '2026-12-14')).week;
    expect(w.map((d: any) => d.date)).toEqual(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14']);
    expect(w.every((d: any) => d.future === false)).toBe(true);
  });
});
