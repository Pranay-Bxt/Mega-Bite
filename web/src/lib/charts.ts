/** Y range for the weight chart: whole half-kilos around the data, never narrower than 2 kg. */
export function weightDomain(values: number[]): [number, number] {
  if (!values.length) return [0, 1];
  const lo0 = Math.floor(Math.min(...values) * 2) / 2;
  const hi0 = Math.ceil(Math.max(...values) * 2) / 2;
  let lo = lo0, hi = hi0;
  while (hi - lo < 2) { lo -= 0.5; hi += 0.5; }
  return [lo, hi];
}

/** Empty cells before the 1st in a Monday-first month grid. */
export const leadingBlanks = (year: number, month: number) => (new Date(year, month - 1, 1).getDay() + 6) % 7;

export const weekdayLetter = (date: string) => 'SMTWTFS'[new Date(`${date}T12:00:00`).getDay()];

/** Whole-kilo gridlines; the step grows so there are never more than 6. */
export function weightTicks([lo, hi]: [number, number]): number[] {
  const span = Math.ceil(hi) - Math.floor(lo);
  const step = [1, 2, 5, 10, 20].find((s) => span / s <= 5) ?? 50;
  const out: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(t);
  return out;
}
