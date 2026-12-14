import { describe, it, expect } from 'vitest';
import { learnPct, learnTone, kcalPct, kcalTone, trainPct, trainTone } from './weektone';

const day = (o: any = {}) => ({
  date: o.date ?? '2026-12-10', future: false,
  nutrition: { status: 'green', kcal: 1800, allowance: 1850, deficit: 480, ...o.nutrition },
  learning: { minutes: 60, target: 60, done: true, goals: [], ...o.learning },
  training: { done: true, types: ['gym'], sessions: 1, minutes: 60, ...o.training },
}) as any;
const cut = { mode: 'cut' as const, target: 500, usualMinutes: 60, today: '2026-12-14' };

describe('calories colour', () => {
  it('green on target, orange for a smaller deficit than planned, red over maintenance', () => {
    expect(kcalTone(day(), cut)).toBe('good');
    expect(kcalTone(day({ nutrition: { status: 'off', deficit: 200 } }), cut)).toBe('part');
    expect(kcalTone(day({ nutrition: { status: 'off', deficit: -150 } }), cut)).toBe('bad');
  });
  it('without a maintenance: orange if close to the allowance, red if far off', () => {
    expect(kcalTone(day({ nutrition: { status: 'off', deficit: null, kcal: 2050, allowance: 1850 } }), cut)).toBe('part');
    expect(kcalTone(day({ nutrition: { status: 'off', deficit: null, kcal: 2600, allowance: 1850 } }), cut)).toBe('bad');
  });
  it('no colour when nothing was logged, or for today until it is on target', () => {
    expect(kcalTone(day({ nutrition: { status: 'none', deficit: null } }), cut)).toBe('none');
    expect(kcalTone(day({ date: '2026-12-14', nutrition: { status: 'off', deficit: 1500 } }), cut)).toBe('none');
    expect(kcalTone(day({ date: '2026-12-14' }), cut)).toBe('good');
  });
});

describe('learning and training colour', () => {
  it('learning: green at target, orange for some, red for none', () => {
    expect(learnTone(day(), cut)).toBe('good');
    expect(learnTone(day({ learning: { minutes: 30, done: false } }), cut)).toBe('part');
    expect(learnTone(day({ learning: { minutes: 0, done: false } }), cut)).toBe('bad');
  });
  it('training: green when trained, red when not; today stays uncoloured until done', () => {
    expect(trainTone(day(), cut)).toBe('good');
    expect(trainTone(day({ training: { done: false, sessions: 0, minutes: 0, types: [] } }), cut)).toBe('bad');
    expect(trainTone(day({ date: '2026-12-14', training: { done: false, sessions: 0, minutes: 0, types: [] } }), cut)).toBe('none');
  });
});

describe('% of goal for the graph', () => {
  it('calories: the deficit against the planned deficit, never below 0 or above 150', () => {
    expect(kcalPct(day(), cut)).toBe(96);
    expect(kcalPct(day({ nutrition: { deficit: -300 } }), cut)).toBe(0);
    expect(kcalPct(day({ nutrition: { deficit: 2000 } }), cut)).toBe(150);
    expect(kcalPct(day({ nutrition: { status: 'none', deficit: null } }), cut)).toBeNull();
    // today's deficit isn't final until the day ends, so it only shows once on target
    expect(kcalPct(day({ date: '2026-12-14', nutrition: { status: 'off', deficit: 1500 } }), cut)).toBeNull();
    expect(kcalPct(day({ date: '2026-12-14' }), cut)).toBe(96);
  });
  it('calories without a deficit plan: 100 when eating the allowance, less the further off', () => {
    expect(kcalPct(day({ nutrition: { deficit: null, kcal: 1850, allowance: 1850 } }), { ...cut, mode: 'maintain', target: 0 })).toBe(100);
    expect(kcalPct(day({ nutrition: { deficit: null, kcal: 2035, allowance: 1850 } }), { ...cut, mode: 'maintain', target: 0 })).toBe(80);
  });
  it('learning and training: minutes against the daily target and the usual session', () => {
    expect(learnPct(day({ learning: { minutes: 45 } }))).toBe(75);
    expect(trainPct(day({ training: { minutes: 90 } }), cut)).toBe(150);
    expect(trainPct(day({ training: { minutes: 0 } }), cut)).toBe(0);
  });
});
