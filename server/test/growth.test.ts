import { describe, it, expect } from 'vitest';
import { makeApp } from './helpers.js';
import { getSettings, updateSettings } from '../src/db/settings.js';

const TODAY = '2026-12-13';
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const growth = async (app: any) => (await app.request(`/api/growth?today=${TODAY}`)).json();
const goal = async (app: any, name: string, target_hours: number) => (await (await app.request('/api/growth/goals', json('POST', { name, target_hours }))).json()).goal;
const session = (app: any, goal_id: number, date_str: string, minutes: number, note?: string) =>
  app.request('/api/growth/sessions', json('POST', { goal_id, date_str, minutes, note, logged_at: `${date_str}T20:00:00+01:00` }));

describe('growth goals', () => {
  it('shows hours, percent, hours to go and a finish date at the last 14 days pace', async () => {
    const { app } = makeApp();
    const rust = await goal(app, 'Rust', 100);
    expect(rust).toMatchObject({ name: 'Rust', target_hours: 100 });
    expect((await session(app, rust.id, TODAY, 0)).status).toBe(400);
    for (let i = 0; i < 14; i++) await session(app, rust.id, i < 13 ? `2026-11-${30 - i}` : TODAY, 60);
    // 14 h logged; within the last 14 days (30 Nov..13 Dec) only 30 Nov and 13 Dec count = 2 h → pace 1/7 h a day
    const g = await growth(app);
    expect(g.goals[0]).toMatchObject({ name: 'Rust', hours: 14, pct: 14, hours_left: 86, done: false });
    expect(g.goals[0].eta).toBe('2028-08-06'); // 86 h ÷ (2 h / 14 days) = 602 days
    expect(g).toMatchObject({ today_minutes: 60, daily_target_minutes: 60 });
    expect(g.sessions_today).toHaveLength(1);
  });
  it('a lowered target finishes the goal without negative hours', async () => {
    const { app } = makeApp();
    const p = await goal(app, 'Portfolio', 10);
    await session(app, p.id, TODAY, 120);
    expect((await app.request(`/api/growth/goals/${p.id}`, json('PATCH', { target_hours: 1.5 }))).status).toBe(200);
    expect((await growth(app)).goals[0]).toMatchObject({ hours: 2, pct: 100, hours_left: 0, done: true, eta: null });
  });
  it('no recent time means no finish date', async () => {
    const { app } = makeApp();
    const p = await goal(app, 'Guitar', 50);
    await session(app, p.id, '2026-10-01', 90);
    expect((await growth(app)).goals[0]).toMatchObject({ hours: 1.5, eta: null });
  });
  it('deleting a goal deletes its sessions; deleting a session works', async () => {
    const { app, db } = makeApp();
    const a = await goal(app, 'A', 10);
    const r = await (await session(app, a.id, TODAY, 30)).json();
    expect((await app.request(`/api/growth/sessions/${r.session.id}`, { method: 'DELETE' })).status).toBe(204);
    await session(app, a.id, TODAY, 30);
    expect((await app.request(`/api/growth/goals/${a.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((db.sqlite.prepare('select count(*) n from growth_sessions').get() as any).n).toBe(0);
    expect((await app.request('/api/growth/goals/999', { method: 'DELETE' })).status).toBe(404);
  });
  it('refuses bad input', async () => {
    const { app } = makeApp();
    expect((await app.request('/api/growth/goals', json('POST', { name: '', target_hours: 10 }))).status).toBe(400);
    expect((await app.request('/api/growth/goals', json('POST', { name: 'X', target_hours: 0 }))).status).toBe(400);
    expect((await session(app, 12345, TODAY, 30)).status).toBe(404);
  });
});

describe('growth and challenge settings', () => {
  it('has defaults and can be changed', () => {
    const { db } = makeApp();
    expect(getSettings(db)).toMatchObject({ growthDailyMinutes: 60, challengeStart: null, challengeDays: 30, hideWeightHome: false, gymMinutes: 60, footballMinutes: 90 });
    updateSettings(db, { growthDailyMinutes: 90, challengeStart: '2026-12-01', challengeDays: 30, hideWeightHome: true, gymMinutes: 75, footballMinutes: 100 });
    expect(getSettings(db)).toMatchObject({ growthDailyMinutes: 90, challengeStart: '2026-12-01', hideWeightHome: true, gymMinutes: 75 });
  });
});

describe('recent sessions', () => {
  it('lists the last 7 days of logged time, newest first, so a mistake on another day can be deleted', async () => {
    const { app } = makeApp();
    const r = await goal(app, 'Rust', 100);
    await session(app, r.id, '2026-12-06', 30); // 8 days ago: not listed
    await session(app, r.id, '2026-12-12', 900);
    await session(app, r.id, TODAY, 45);
    const g = await growth(app);
    expect(g.sessions_recent.map((s: any) => [s.date_str, s.minutes, s.goal_name])).toEqual([[TODAY, 45, 'Rust'], ['2026-12-12', 900, 'Rust']]);
  });
});
