import { describe, it, expect } from 'vitest';
import { openDb } from '../src/db/open.js';
import { seedDemo, clearDemo } from '../src/demo/demo.js';
import { insertReadyMeal } from './helpers.js';
import { getSettings } from '../src/db/settings.js';

const count = (db: any, t: string) => (db.sqlite.prepare(`select count(*) n from ${t}`).get() as any).n;
const TODAY = '2026-12-13';

describe('demo data', () => {
  it('adds 7 days of ready meals, some workouts, and weigh-ins ending today at exactly 90 kg', () => {
    const db = openDb(':memory:');
    const r = seedDemo(db, TODAY);
    const days = db.sqlite.prepare("select distinct date_str d from meal_logs where status='ready' order by d").all().map((x: any) => x.d);
    expect(days).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(count(db, 'workout_logs')).toBeGreaterThanOrEqual(3);
    const w = db.sqlite.prepare('select date_str, weight_kg from weight_logs order by date_str').all() as any[];
    expect(w).toHaveLength(7);
    expect(w[6]).toEqual({ date_str: TODAY, weight_kg: 90 });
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
