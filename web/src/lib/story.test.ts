import { describe, it, expect } from 'vitest';
import { weightLine, sparkPath } from './story';

describe('weightLine', () => {
  it('reads the trend from the first to the last point', () => {
    expect(weightLine([{ date_str: 'a', weight_kg: 92.3, ema_kg: 92.1 }, { date_str: 'b', weight_kg: 90, ema_kg: 90.4 }]))
      .toEqual({ from: '92.1', to: '90.4', change: '−1.7 kg' });
  });
  it('writes a gain with a plus sign and nothing for fewer than two points', () => {
    expect(weightLine([{ date_str: 'a', weight_kg: 70, ema_kg: 70 }, { date_str: 'b', weight_kg: 71, ema_kg: 70.5 }])?.change).toBe('+0.5 kg');
    expect(weightLine([{ date_str: 'a', weight_kg: 70, ema_kg: 70 }])).toBeNull();
  });
});

describe('sparkPath', () => {
  it('spans the box, highest value at the top', () => {
    expect(sparkPath([3, 1, 2], 100, 20)).toBe('M0,0 L50,20 L100,10');
  });
  it('draws a flat line through the middle when every value is the same', () => {
    expect(sparkPath([5, 5], 10, 20)).toBe('M0,10 L10,10');
  });
});
