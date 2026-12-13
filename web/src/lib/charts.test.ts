import { describe, it, expect } from 'vitest';
import { leadingBlanks, weightDomain, weekdayLetter } from './charts';

describe('weightDomain', () => {
  it('pads to whole half-kilos with at least a 2 kg span', () => {
    expect(weightDomain([90, 91.4])).toEqual([89.5, 92]);
    expect(weightDomain([90])).toEqual([89, 91]);
  });
  it('falls back for no data', () => expect(weightDomain([])).toEqual([0, 1]));
});

describe('calendar layout (weeks start on Monday)', () => {
  it('counts the blank cells before the 1st', () => {
    expect(leadingBlanks(2026, 12)).toBe(1); // 1 Dec 2026 is a Tuesday
    expect(leadingBlanks(2026, 2)).toBe(6); // 1 Feb 2026 is a Sunday
    expect(leadingBlanks(2026, 6)).toBe(0); // 1 Jun 2026 is a Monday
  });
  it('labels weekdays', () => expect(weekdayLetter('2026-12-13')).toBe('S'));
});

describe('weightTicks', () => {
  it('puts ticks on whole kilos inside the range', async () => {
    const { weightTicks } = await import('./charts');
    expect(weightTicks([89.5, 92])).toEqual([90, 91, 92]);
    expect(weightTicks([70, 80])).toEqual([70, 72, 74, 76, 78, 80]);
  });
});
