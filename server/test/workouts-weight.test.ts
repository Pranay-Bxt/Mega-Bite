import { describe, it, expect } from 'vitest';
import { makeApp } from './helpers.js';

const json = (app: any, method: string, url: string, body?: unknown) =>
  app.request(url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

const workout = (o: object = {}) => ({
  date_str: '2026-12-12', logged_at: '2026-12-12T18:00:00+01:00', activity_type: 'football', duration_mins: 90, ...o,
});

describe('workouts', () => {
  it('football 90 min at 80 kg burns 900 (net MET)', async () => {
    const { app } = makeApp();
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-11', weight_kg: 80 });
    const res = await json(app, 'POST', '/api/workouts', workout());
    expect(res.status).toBe(201);
    expect((await res.json()).workout).toMatchObject({ calories_burned: 900, met_value: 8.5, is_manual_override: false });
  });

  it('uses settings weight when there are no weigh-ins', async () => {
    const { app } = makeApp();
    const { workout: w } = await (await json(app, 'POST', '/api/workouts', workout({ activity_type: 'gym', duration_mins: 60 }))).json();
    expect(w.calories_burned).toBe(263); // (4.5-1) * 75 * 1
  });

  it('uses the weigh-in on or before the workout date, not a later one', async () => {
    const { app } = makeApp();
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-10', weight_kg: 80 });
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-20', weight_kg: 60 });
    const { workout: w } = await (await json(app, 'POST', '/api/workouts', workout())).json();
    expect(w.calories_burned).toBe(900);
  });

  it('override stores is_manual_override and exact kcal', async () => {
    const { app } = makeApp();
    const { workout: w } = await (await json(app, 'POST', '/api/workouts', workout({ calories_override: 612 }))).json();
    expect(w).toMatchObject({ calories_burned: 612, is_manual_override: true });
  });

  it('custom without met_value returns 400', async () => {
    const { app } = makeApp();
    expect((await json(app, 'POST', '/api/workouts', workout({ activity_type: 'custom' }))).status).toBe(400);
  });

  it('custom with met_value works', async () => {
    const { app } = makeApp();
    const { workout: w } = await (await json(app, 'POST', '/api/workouts', workout({ activity_type: 'custom', met_value: 7, duration_mins: 30 }))).json();
    expect(w.calories_burned).toBe(225); // 6 * 75 * 0.5
  });

  it('rejects zero duration', async () => {
    const { app } = makeApp();
    expect((await json(app, 'POST', '/api/workouts', workout({ duration_mins: 0 }))).status).toBe(400);
  });

  it('delete removes the workout', async () => {
    const { app } = makeApp();
    const { workout: w } = await (await json(app, 'POST', '/api/workouts', workout())).json();
    expect((await app.request(`/api/workouts/${w.id}`, { method: 'DELETE' })).status).toBe(204);
    expect((await (await app.request('/api/day/2026-12-12')).json()).workouts).toHaveLength(0);
    expect((await app.request(`/api/workouts/${w.id}`, { method: 'DELETE' })).status).toBe(404);
  });

  it('day allowance includes 50% of exercise', async () => {
    const { app } = makeApp();
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-12', weight_kg: 80 });
    await json(app, 'POST', '/api/workouts', workout());
    const d = await (await app.request('/api/day/2026-12-12')).json();
    expect(d.exerciseKcal).toBe(900);
    expect(d.allowance).toBe(2550);
    expect(d.workouts).toHaveLength(1);
  });
});

describe('weight', () => {
  it('weight upsert replaces same date', async () => {
    const { app, db } = makeApp();
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-12', weight_kg: 80 });
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-12', weight_kg: 79.4 });
    expect(db.sqlite.prepare('select weight_kg from weight_logs').all()).toEqual([{ weight_kg: 79.4 }]);
  });

  it('weight 10 kg returns 400', async () => {
    const { app } = makeApp();
    expect((await json(app, 'POST', '/api/weight', { date_str: '2026-12-12', weight_kg: 10 })).status).toBe(400);
  });

  it('latest weigh-in updates settings weight, older one does not', async () => {
    const { app } = makeApp();
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-12', weight_kg: 80 });
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-01', weight_kg: 83 });
    expect((await (await app.request('/api/settings')).json()).settings.weightKg).toBe(80);
  });

  it('day weight includes ema', async () => {
    const { app } = makeApp();
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-11', weight_kg: 80 });
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-12', weight_kg: 81 });
    const d = await (await app.request('/api/day/2026-12-12')).json();
    expect(d.weight).toEqual({ weight_kg: 81, ema_kg: 80.25 });
    expect((await (await app.request('/api/day/2026-12-13')).json()).weight).toBeNull();
  });

  it('GET /api/weight returns series with ema', async () => {
    const { app } = makeApp();
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-11', weight_kg: 80 });
    await json(app, 'POST', '/api/weight', { date_str: '2026-12-12', weight_kg: 81 });
    const { series } = await (await app.request('/api/weight?days=90')).json();
    expect(series.map((s: any) => s.ema_kg)).toEqual([80, 80.25]);
  });
});

describe('settings', () => {
  it('PUT settings eatBackPct 100 then day allowance uses it', async () => {
    const { app } = makeApp();
    expect((await json(app, 'PUT', '/api/settings', { eatBackPct: 100 })).status).toBe(200);
    await json(app, 'POST', '/api/workouts', workout({ calories_override: 400 }));
    expect((await (await app.request('/api/day/2026-12-12')).json()).allowance).toBe(2500);
  });

  it('PUT settings rejects invalid values', async () => {
    const { app } = makeApp();
    expect((await json(app, 'PUT', '/api/settings', { eatBackPct: 30 })).status).toBe(400);
    expect((await json(app, 'PUT', '/api/settings', { bogus: 1 })).status).toBe(400);
  });
});
