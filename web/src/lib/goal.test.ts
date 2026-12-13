import { describe, it, expect } from 'vitest';
import { formulaMaintenance, goalFor, pace, paceText } from './goal';

describe('goal preview', () => {
  it('matches the server formula', () => {
    expect(formulaMaintenance({ sex: 'male', age: 30, heightCm: 180, activity: 'desk' }, 90)).toEqual({ bmr: 1880, maintenance: 2256 });
    expect(formulaMaintenance({ sex: 'male', age: null, heightCm: 180, activity: 'desk' }, 90)).toBeNull();
  });
  it('words the pace', () => {
    expect(goalFor(2450, 'cut', 700)).toBe(1750);
    expect(paceText('cut', pace('cut', 700))).toBe('Lose about 1 kg every 11 days (0.64 kg a week).');
    expect(paceText('maintain', pace('maintain', 700))).toBe('Your weight should hold steady.');
  });
});
