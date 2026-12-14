import { describe, it, expect } from 'vitest';
import { kcalCell, kcalLine, learnCell, learnLine, trainLine } from './weekdetail';

const n = (o: object) => ({ status: 'green', kcal: 1850, allowance: 2100, deficit: 500, ...o }) as any;

describe('calories', () => {
  it('shows the deficit as minus, a surplus as plus', () => {
    expect(kcalCell(n({}))).toBe('−500');
    expect(kcalCell(n({ deficit: -230 }))).toBe('+230');
    expect(kcalCell(n({ deficit: 1896 }))).toBe('−1.9k');
    expect(kcalLine(n({}))).toBe('500 kcal under maintenance · 1,850 eaten');
    expect(kcalLine(n({ deficit: -230 }))).toBe('230 kcal over maintenance · 1,850 eaten');
  });
  it('falls back to eaten kcal without a maintenance, and a dash with no meals', () => {
    expect(kcalCell(n({ deficit: null }))).toBe('1.9k');
    expect(kcalLine(n({ deficit: null }))).toBe('1,850 of 2,100 kcal');
    expect(kcalCell(n({ status: 'none', kcal: 0, deficit: null }))).toBe('—');
    expect(kcalLine(n({ status: 'none', kcal: 0, deficit: null }))).toBe('No meals logged');
  });
});

describe('learning and training', () => {
  it('names the goals with their time', () => {
    const l = { minutes: 270, target: 60, done: true, goals: [{ name: 'Portfolio website', minutes: 240 }, { name: 'Rust', minutes: 30 }] };
    expect(learnCell(l)).toBe('4.5h');
    expect(learnLine(l)).toBe('4 h Portfolio website, 30 min Rust');
    expect(learnCell({ ...l, minutes: 45 })).toBe('45m');
    expect(learnLine({ ...l, minutes: 0, goals: [] })).toBe('No learning logged');
  });
  it('describes training sessions', () => {
    expect(trainLine({ done: true, types: ['gym'], sessions: 1, minutes: 60 })).toBe('1 gym session');
    expect(trainLine({ done: true, types: ['football'], sessions: 1, minutes: 90 })).toBe('Football');
    expect(trainLine({ done: true, types: ['gym', 'running'], sessions: 2, minutes: 90 })).toBe('2 sessions: gym and running');
    expect(trainLine({ done: false, types: [], sessions: 0, minutes: 0 })).toBe('Rest day');
  });
});
