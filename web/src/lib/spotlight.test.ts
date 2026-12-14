import { describe, it, expect } from 'vitest';
import { spotFor } from './spotlight';

describe('spotFor', () => {
  const rect = { left: 100, top: 200, width: 300, height: 150 };
  it('places the glow where the pointer is, relative to the card', () => {
    expect(spotFor(rect, 160, 230)).toEqual({ x: 60, y: 30, near: true });
  });
  it('still tracks a pointer just outside the card, so the edge facing it lights up', () => {
    expect(spotFor(rect, 90, 220)).toEqual({ x: -10, y: 20, near: true });
  });
  it('ignores cards far from the pointer', () => {
    expect(spotFor(rect, 900, 900).near).toBe(false);
  });
});
