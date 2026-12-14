import type { WeekDay } from '../api';

/** good = green border, part = orange, bad = red, none = no colour. */
export type Tone = 'good' | 'part' | 'bad' | 'none';
export type ToneCtx = { mode: 'cut' | 'maintain' | 'gain'; target: number; usualMinutes: number; today: string };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const onCut = (c: ToneCtx) => c.mode === 'cut' && c.target > 0;

/** Calories: green on target; orange for a smaller deficit than planned (or close to the allowance); red over maintenance or far off. */
export function kcalTone(d: WeekDay, c: ToneCtx): Tone {
  const n = d.nutrition;
  if (n.status === 'none') return 'none';
  if (n.status === 'green') return 'good';
  if (d.date === c.today) return 'none'; // the day isn't over yet
  if (onCut(c) && n.deficit !== null) return n.deficit < 0 ? 'bad' : 'part';
  return Math.abs(n.kcal - n.allowance) <= 300 ? 'part' : 'bad';
}

export function learnTone(d: WeekDay, c: ToneCtx): Tone {
  if (d.learning.done) return 'good';
  if (d.date === c.today) return d.learning.minutes > 0 ? 'part' : 'none';
  return d.learning.minutes > 0 ? 'part' : 'bad';
}

export function trainTone(d: WeekDay, c: ToneCtx): Tone {
  if (d.training.done) return 'good';
  return d.date === c.today ? 'none' : 'bad';
}

/** How much of the day's calorie goal was met, in %: the deficit against the planned one, or how close to the allowance. */
export function kcalPct(d: WeekDay, c: ToneCtx): number | null {
  const n = d.nutrition;
  if (n.status === 'none') return null;
  if (d.date === c.today && n.status !== 'green') return null; // the day isn't over yet
  if (onCut(c) && n.deficit !== null) return clamp(Math.round((n.deficit / c.target) * 100), 0, 150);
  return clamp(Math.round(100 - (200 * Math.abs(n.kcal - n.allowance)) / n.allowance), 0, 100);
}

export function learnPct(d: WeekDay): number {
  return clamp(Math.round((d.learning.minutes / Math.max(1, d.learning.target)) * 100), 0, 150);
}

export function trainPct(d: WeekDay, c: ToneCtx): number {
  return clamp(Math.round((d.training.minutes / Math.max(1, c.usualMinutes)) * 100), 0, 150);
}
