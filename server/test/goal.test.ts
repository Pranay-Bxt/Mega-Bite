import { describe, it, expect } from 'vitest';
import { bmr, formulaMaintenance, goalFor, pace, measuredMaintenance, weightSlope, type Profile } from '../src/domain/goal.js';
import { openDb } from '../src/db/open.js';
import { getSettings, updateSettings } from '../src/db/settings.js';

const MALE: Profile = { sex: 'male', age: 30, heightCm: 180, activity: 'desk' };

describe('maintenance formula', () => {
  it('uses Mifflin-St Jeor times the activity factor', () => {
    expect(bmr(MALE, 90)).toBe(1880);
    expect(formulaMaintenance(MALE, 90)).toBe(2256);
    expect(formulaMaintenance({ ...MALE, activity: 'feet' }, 90)).toBe(2585);
    expect(bmr({ ...MALE, sex: 'female' }, 90)).toBe(1714);
  });
  it('returns null while the profile is incomplete', () => {
    expect(bmr({ ...MALE, age: null }, 90)).toBeNull();
    expect(formulaMaintenance({ ...MALE, activity: null }, 90)).toBeNull();
  });
});

describe('plan', () => {
  it('sets the goal from the mode and amount', () => {
    expect(goalFor(2450, 'cut', 700)).toBe(1750);
    expect(goalFor(2450, 'gain', 300)).toBe(2750);
    expect(goalFor(2450, 'maintain', 700)).toBe(2450);
  });
  it('gives the pace: 700 a day is 1 kg of fat about every 11 days', () => {
    expect(pace('cut', 700)).toEqual({ days_per_kg: 11, kg_per_week: 0.64 });
    expect(pace('gain', 350)).toEqual({ days_per_kg: 22, kg_per_week: 0.32 });
    expect(pace('maintain', 700)).toBeNull();
    expect(pace('cut', 0)).toBeNull();
  });
});

const days = (n: number, kcal: number | null, ex = 0) => Array.from({ length: n }, () => ({ calories: kcal, exercise: ex }));
describe('measured maintenance', () => {
  it('adds back what the weight loss says you burned, minus logged workouts', () => {
    const r = measuredMaintenance(days(21, 2000, 210), -0.03);
    expect(r).toEqual({ kcal: 2021, tdee: 2231, logged_days: 21 });
  });
  it('averages only days with meals logged', () => {
    const r = measuredMaintenance([...days(15, 2000), ...days(6, null)], 0);
    expect(r).toEqual({ kcal: 2000, tdee: 2000, logged_days: 15 });
  });
  it('waits for 14 logged days and a trend weight at both ends', () => {
    expect(measuredMaintenance(days(13, 2000), -0.02)).toEqual({ reason: expect.stringMatching(/14 days/), logged_days: 13 });
    expect(measuredMaintenance(days(21, 2000), null)).toEqual({ reason: expect.stringMatching(/weigh/i), logged_days: 21 });
  });
  it('reads the weight trend as a straight line through the weigh-ins, not the lagging average', () => {
    const w = (d: string, kg: number) => ({ date_str: d, weight_kg: kg });
    const steady = Array.from({ length: 14 }, (_, i) => w(`2026-12-${String(i + 1).padStart(2, '0')}`, 90 - 0.1 * i));
    expect(weightSlope(steady)).toBeCloseTo(-0.1, 6);
    expect(weightSlope([w('2026-12-01', 90), w('2026-12-02', 89)])).toBeNull(); // too few, too close
    expect(weightSlope([w('2026-12-01', 90), w('2026-12-03', 89.8), w('2026-12-06', 89.7), w('2026-12-09', 89.5)])).toBeNull(); // only 8 days apart
  });
});

describe('profile settings', () => {
  it('stores the profile and plan, empty by default', () => {
    const db = openDb(':memory:');
    expect(getSettings(db)).toMatchObject({ sex: null, age: null, heightCm: null, activity: null, goalMode: 'cut', maintenanceKcal: null, goalSetOn: null, goalStartKg: null });
    updateSettings(db, { sex: 'male', age: 30, heightCm: 180, activity: 'feet', goalMode: 'cut', maintenanceKcal: 2450, goalSetOn: '2026-12-13', goalStartKg: 90 });
    expect(getSettings(db)).toMatchObject({ sex: 'male', age: 30, heightCm: 180, activity: 'feet', maintenanceKcal: 2450, goalSetOn: '2026-12-13', goalStartKg: 90 });
    expect(() => updateSettings(db, { age: 9 })).toThrow();
  });
});
