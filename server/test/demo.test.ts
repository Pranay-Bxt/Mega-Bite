import { describe, it, expect } from 'vitest';
import { openDb } from '../src/db/open.js';
import { seedDemo, clearDemo } from '../src/demo/demo.js';
import { insertReadyMeal } from './helpers.js';
import { getSettings } from '../src/db/settings.js';

const count = (db: any, t: string) => (db.sqlite.prepare(`select count(*) n from ${t}`).get() as any).n;
const TODAY = '2026-12-13';

describe('demo data', () => {
  it('adds 22 days of ready meals, workouts, and weigh-ins ending today at exactly 90 kg', () => {
    const db = openDb(':memory:');
    const r = seedDemo(db, TODAY);
    const days = db.sqlite.prepare("select distinct date_str d from meal_logs where status='ready' order by d").all().map((x: any) => x.d);
    expect(days).toHaveLength(22);
    expect(days[0]).toBe('2026-11-22');
    expect(days[21]).toBe(TODAY);
    expect(count(db, 'workout_logs')).toBeGreaterThanOrEqual(12);
    const types = db.sqlite.prepare('select distinct activity_type t from workout_logs').all().map((x: any) => x.t).sort();
    expect(types).toEqual(['football', 'gym', 'running']);
    const w = db.sqlite.prepare('select date_str, weight_kg from weight_logs order by date_str').all() as any[];
    expect(w).toHaveLength(22);
    expect(w[21]).toEqual({ date_str: TODAY, weight_kg: 90 });
    expect(w[0].weight_kg).toBeGreaterThan(90);
    expect(getSettings(db).weightKg).toBe(90);
    expect(r.meals).toBe(count(db, 'meal_logs'));
    for (const m of db.sqlite.prepare('select calories, items_json from meal_logs').all() as any[]) {
      expect(JSON.parse(m.items_json).reduce((a: number, i: any) => a + i.calories, 0)).toBe(m.calories);
    }
  });

  it('can be run twice without duplicating anything', () => {
    const db = openDb(':memory:');
    seedDemo(db, TODAY);
    const before = [count(db, 'meal_logs'), count(db, 'workout_logs'), count(db, 'weight_logs')];
    seedDemo(db, TODAY);
    expect([count(db, 'meal_logs'), count(db, 'workout_logs'), count(db, 'weight_logs')]).toEqual(before);
  });

  it('never overwrites or removes real data', () => {
    const db = openDb(':memory:');
    const real = insertReadyMeal(db, { date_str: '2026-12-12' });
    db.sqlite.prepare("insert into weight_logs (date_str, weight_kg, logged_at) values ('2026-12-10', 88.8, 'x')").run();
    seedDemo(db, TODAY);
    expect((db.sqlite.prepare("select weight_kg from weight_logs where date_str='2026-12-10'").get() as any).weight_kg).toBe(88.8);
    const r = clearDemo(db);
    expect(r.meals).toBeGreaterThan(0);
    expect(count(db, 'meal_logs')).toBe(1);
    expect((db.sqlite.prepare('select id from meal_logs').get() as any).id).toBe(real);
    expect(db.sqlite.prepare('select date_str, weight_kg from weight_logs').all()).toEqual([{ date_str: '2026-12-10', weight_kg: 88.8 }]);
    expect(count(db, 'workout_logs')).toBe(0);
  });
});

describe('demo realism', () => {
  it('includes at least one day over target', async () => {
    const { weekSummary } = await import('../src/day/summary.js');
    const db = openDb(':memory:');
    seedDemo(db, TODAY);
    expect(weekSummary(db, TODAY).days.some((d) => d.status === 'miss')).toBe(true);
  });
});

describe('demo covers the whole app', () => {
  it('adds growth goals with logged time: one in progress, one at 75 %, one done', async () => {
    const { goalViews } = await import('../src/growth/routes.js');
    const db = openDb(':memory:');
    seedDemo(db, TODAY);
    const g = Object.fromEntries(goalViews(db, TODAY).map((x: any) => [x.name, x]));
    expect(g['Learn Rust'].pct).toBeGreaterThan(10);
    expect(g['Learn Rust'].done).toBe(false);
    expect(g['Portfolio website']).toMatchObject({ pct: 75, hours_left: 20 });
    expect(g['React Native course'].done).toBe(true);
  });

  it('starts a 30-day challenge 11 days ago, sets a cut plan 21 days ago, and fills in a profile', async () => {
    const { goalStatus } = await import('../src/goal/routes.js');
    const db = openDb(':memory:');
    seedDemo(db, TODAY);
    const s = getSettings(db);
    expect(s).toMatchObject({ challengeStart: '2026-12-02', challengeDays: 30, goalMode: 'cut', goalSetOn: '2026-11-22', sex: 'male' });
    const st = goalStatus(db, TODAY);
    expect(st.profile_complete).toBe(true);
    expect('kcal' in st.measured).toBe(true); // enough history for measured maintenance
    expect(st.check_in_due).toBe(true);
  });

  it('has days with all three checks green, and days that miss', async () => {
    const { challenge } = await import('../src/home/routes.js');
    const { dayBrief, addDays } = await import('../src/day/summary.js');
    const db = openDb(':memory:');
    seedDemo(db, TODAY);
    const c = challenge(db, TODAY)!;
    expect(c.full_days).toBeGreaterThanOrEqual(4);
    expect(c.full_days).toBeLessThan(c.grid.length);
    const past = Array.from({ length: 21 }, (_, i) => dayBrief(db, addDays(TODAY, i - 21)));
    expect(past.filter((d) => d.status === 'hit').length).toBeGreaterThanOrEqual(12);
  });

  it('adds saved foods and a starred meal', () => {
    const db = openDb(':memory:');
    seedDemo(db, TODAY);
    expect(count(db, 'saved_foods')).toBe(2);
    expect((db.sqlite.prepare('select count(*) n from meal_logs where is_favorite = 1').get() as any).n).toBeGreaterThan(0);
  });

  it('clear removes all of it and puts your settings back', () => {
    const db = openDb(':memory:');
    const before = getSettings(db);
    seedDemo(db, TODAY);
    seedDemo(db, TODAY); // twice: still one copy
    expect(count(db, 'growth_goals')).toBe(3);
    clearDemo(db);
    for (const t of ['meal_logs', 'workout_logs', 'weight_logs', 'growth_goals', 'growth_sessions', 'saved_foods', 'goal_history', 'demo_marks']) expect(count(db, t)).toBe(0);
    const after = getSettings(db);
    for (const k of ['sex', 'age', 'heightCm', 'activity', 'goalMode', 'maintenanceKcal', 'goalSetOn', 'goalStartKg', 'dailyCalorieGoal', 'challengeStart', 'challengeDays', 'targetDeficitKcal'] as const) {
      expect([k, after[k]]).toEqual([k, before[k]]);
    }
  });

  it('leaves a profile, plan and challenge you already set alone', () => {
    const db = openDb(':memory:');
    db.sqlite.prepare("update user_settings set sex='female', age=30, height_cm=170, activity='feet', goal_set_on='2026-12-01', maintenance_kcal=2300, daily_calorie_goal=1900, challenge_start='2026-12-10'").run();
    db.sqlite.prepare("insert into goal_history (set_on, maintenance_kcal, goal_kcal) values ('2026-12-01', 2300, 1900)").run();
    seedDemo(db, TODAY);
    expect(getSettings(db)).toMatchObject({ sex: 'female', age: 30, goalSetOn: '2026-12-01', dailyCalorieGoal: 1900, challengeStart: '2026-12-10' });
    expect(count(db, 'goal_history')).toBe(1);
    clearDemo(db);
    expect(getSettings(db)).toMatchObject({ sex: 'female', goalSetOn: '2026-12-01', dailyCalorieGoal: 1900, challengeStart: '2026-12-10' });
    expect(count(db, 'goal_history')).toBe(1);
  });
});
