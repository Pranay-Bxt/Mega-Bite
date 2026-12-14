import { describe, it, expect } from 'vitest';
import { countAt } from './countup';

describe('countAt', () => {
  it('starts at the old number and ends exactly on the new one', () => {
    expect(countAt(100, 712, 0)).toBe(100);
    expect(countAt(100, 712, 1)).toBe(712);
    expect(countAt(100, 712, 1.4)).toBe(712);
  });
  it('eases out: past halfway by the midpoint, always whole numbers', () => {
    const mid = countAt(0, 1000, 0.5);
    expect(mid).toBeGreaterThan(500);
    expect(Number.isInteger(mid)).toBe(true);
  });
  it('counts down too', () => {
    expect(countAt(500, 200, 1)).toBe(200);
    expect(countAt(500, 200, 0.5)).toBeLessThan(350);
  });
});
