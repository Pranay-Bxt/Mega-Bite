import { describe, it, expect } from 'vitest';
import { atwaterFix, scaleItem, sumItems, isRuleOf10, type MealItem } from '../src/domain/nutrition.js';
import { exerciseKcal, allowance } from '../src/domain/exercise.js';
import { emaSeries } from '../src/domain/weight.js';

const item = (o: Partial<MealItem>): MealItem => ({
  name: 'x', display_label: 'x', state: 'cooked', grams: 100, source: 'ai_visual_estimate',
  calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, ...o,
});

describe('exercise', () => {
  it('uses net MET: 90 min football at 80 kg burns 900', () => expect(exerciseKcal(8.5, 80, 90)).toBe(900));
  it('MET 1 burns nothing extra', () => expect(exerciseKcal(1, 80, 60)).toBe(0));
  it('MET below 1 clamps to 0', () => expect(exerciseKcal(0.5, 80, 60)).toBe(0));
  it('allowance adds the eat-back share', () => {
    expect(allowance(2100, 900, 50)).toBe(2550);
    expect(allowance(2100, 900, 0)).toBe(2100);
    expect(allowance(2100, 900, 100)).toBe(3000);
  });
});

describe('nutrition', () => {
  it('atwaterFix recomputes kcal when off by more than 15%', () => {
    expect(atwaterFix(item({ calories: 500, protein_g: 10, carbs_g: 10, fat_g: 10 })).calories).toBe(170);
  });
  it('atwaterFix leaves kcal within 15%', () => {
    expect(atwaterFix(item({ calories: 180, protein_g: 10, carbs_g: 10, fat_g: 10 })).calories).toBe(180);
  });
  it('atwaterFix never touches db items', () => {
    expect(atwaterFix(item({ source: 'db', calories: 500, protein_g: 10, carbs_g: 10, fat_g: 10 })).calories).toBe(500);
  });
  it('scaleItem scales proportionally', () => {
    const s = scaleItem(item({ grams: 100, calories: 165, protein_g: 31, carbs_g: 0, fat_g: 3.6 }), 150);
    expect(s).toMatchObject({ grams: 150, calories: 248, protein_g: 46.5, carbs_g: 0, fat_g: 5.4 });
  });
  it('sumItems rounds kcal to int and macros to 1 decimal', () => {
    const t = sumItems([
      item({ calories: 100.4, protein_g: 10.04, carbs_g: 1.01, fat_g: 0.33 }),
      item({ calories: 200.4, protein_g: 5.02, carbs_g: 2.02, fat_g: 0.33 }),
    ]);
    expect(t).toEqual({ calories: 301, protein_g: 15.1, carbs_g: 3, fat_g: 0.7 });
  });
  it('rule of 10', () => {
    expect(isRuleOf10(40, 400)).toBe(true);
    expect(isRuleOf10(39, 400)).toBe(false);
    expect(isRuleOf10(0, 0)).toBe(false);
  });
});

describe('weight EMA', () => {
  it('computes alpha 0.25 EMA over sorted dates', () => {
    const s = emaSeries([
      { date_str: '2026-12-03', weight_kg: 79 },
      { date_str: '2026-12-01', weight_kg: 80 },
      { date_str: '2026-12-02', weight_kg: 81 },
    ]);
    expect(s.map((e) => e.ema_kg)).toEqual([80, 80.25, 79.9375]);
    expect(s.map((e) => e.date_str)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
  });
  it('empty input gives empty series', () => expect(emaSeries([])).toEqual([]));
});
