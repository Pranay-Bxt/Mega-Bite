import type { Db } from '../db/open.js';
import { emaSeries } from '../domain/weight.js';

export function upsertWeight(db: Db, dateStr: string, weightKg: number) {
  db.sqlite
    .prepare(`INSERT INTO weight_logs (date_str, weight_kg, logged_at) VALUES (?, ?, ?)
      ON CONFLICT(date_str) DO UPDATE SET weight_kg = excluded.weight_kg, logged_at = excluded.logged_at`)
    .run(dateStr, weightKg, new Date().toISOString());
}

export function allWeighIns(db: Db) {
  return db.sqlite.prepare('SELECT date_str, weight_kg FROM weight_logs ORDER BY date_str').all() as { date_str: string; weight_kg: number }[];
}

export function latestWeightOnOrBefore(db: Db, dateStr: string): number | null {
  const r = db.sqlite.prepare('SELECT weight_kg FROM weight_logs WHERE date_str <= ? ORDER BY date_str DESC LIMIT 1').get(dateStr) as any;
  return r ? r.weight_kg : null;
}

export function latestWeighInDate(db: Db): string | null {
  const r = db.sqlite.prepare('SELECT max(date_str) d FROM weight_logs').get() as any;
  return r?.d ?? null;
}

/** EMA is computed on read over every weigh-in up to and including the date. */
export function weightForDate(db: Db, dateStr: string): { weight_kg: number; ema_kg: number } | null {
  const series = emaSeries(allWeighIns(db).filter((w) => w.date_str <= dateStr));
  const last = series[series.length - 1];
  return last && last.date_str === dateStr ? { weight_kg: last.weight_kg, ema_kg: last.ema_kg } : null;
}

/** Trend (EMA) weight as of a date: the last weigh-in on or before it, carried forward. */
export function trendOnOrBefore(db: Db, dateStr: string): { date_str: string; ema_kg: number } | null {
  const series = emaSeries(allWeighIns(db).filter((w) => w.date_str <= dateStr));
  const last = series[series.length - 1];
  return last ? { date_str: last.date_str, ema_kg: last.ema_kg } : null;
}
