import { describe, it, expect } from 'vitest';
import { defaultMealType } from './mealType';
import { addDays, localDateStr, localIsoWithOffset, prettyDay } from './dates';

const at = (h: number, m = 0) => new Date(2026, 11, 12, h, m);

describe('defaultMealType', () => {
  it('follows the time-of-day boundaries', () => {
    expect(defaultMealType(at(7))).toBe('breakfast');
    expect(defaultMealType(at(10, 29))).toBe('breakfast');
    expect(defaultMealType(at(10, 30))).toBe('lunch');
    expect(defaultMealType(at(14, 59))).toBe('lunch');
    expect(defaultMealType(at(15))).toBe('snack');
    expect(defaultMealType(at(17, 30))).toBe('dinner');
    expect(defaultMealType(at(21, 59))).toBe('dinner');
    expect(defaultMealType(at(22))).toBe('snack');
    expect(defaultMealType(at(2))).toBe('snack');
    expect(defaultMealType(at(4, 59))).toBe('snack');
    expect(defaultMealType(at(5))).toBe('breakfast');
  });
});

describe('dates', () => {
  it('localDateStr uses the local day, not UTC', () => {
    expect(localDateStr(new Date(2026, 11, 12, 23, 30))).toBe('2026-12-12');
    expect(localDateStr(new Date(2026, 0, 5, 0, 10))).toBe('2026-01-05');
  });
  it('localIsoWithOffset ends with ±HH:MM and round-trips', () => {
    const d = new Date(2026, 11, 12, 23, 30, 15);
    const s = localIsoWithOffset(d);
    expect(s).toMatch(/^2026-12-12T23:30:15[+-]\d{2}:\d{2}$/);
    expect(new Date(s).getTime()).toBe(d.getTime());
  });
  it('addDays crosses months', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('prettyDay names today and yesterday', () => {
    expect(prettyDay('2026-12-12', '2026-12-12')).toBe('Today');
    expect(prettyDay('2026-12-11', '2026-12-12')).toBe('Yesterday');
    expect(prettyDay('2026-12-02', '2026-12-12')).toBe('Wed 2 Dec');
  });
});
