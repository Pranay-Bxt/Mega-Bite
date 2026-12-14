import type { WeightPoint } from '../api';

/** "92.1 → 90.4 kg, −1.7 kg" from the trend line, or null with too little data. */
export function weightLine(series: WeightPoint[]) {
  if (series.length < 2) return null;
  const a = series[0].ema_kg, b = series[series.length - 1].ema_kg;
  const d = Math.round((b - a) * 10) / 10;
  return { from: a.toFixed(1), to: b.toFixed(1), change: `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toFixed(1)} kg` };
}

/** An SVG path through the values, filling a w×h box (top = highest). */
export function sparkPath(values: number[], w: number, h: number): string {
  const hi = Math.max(...values), lo = Math.min(...values);
  const x = (i: number) => +(values.length < 2 ? 0 : (i / (values.length - 1)) * w).toFixed(1);
  const y = (v: number) => +(hi === lo ? h / 2 : ((hi - v) / (hi - lo)) * h).toFixed(1);
  return values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' ');
}
