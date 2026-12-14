import type { WeekDay } from '../api';

const fmt = (n: number) => n.toLocaleString('en-US');
const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

/** Short calorie text for a day column: the deficit (−500 / +230), else kcal eaten, else a dash. */
export function kcalCell(n: WeekDay['nutrition']): string {
  if (n.status === 'none') return '—';
  if (n.deficit !== null) {
    const v = Math.abs(n.deficit);
    return `${n.deficit >= 0 ? '−' : '+'}${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : fmt(v)}`;
  }
  return `${(n.kcal / 1000).toFixed(1)}k`;
}
export function kcalLine(n: WeekDay['nutrition']): string {
  if (n.status === 'none') return 'No meals logged';
  if (n.deficit !== null) return `${fmt(Math.abs(n.deficit))} kcal ${n.deficit >= 0 ? 'under' : 'over'} maintenance · ${fmt(n.kcal)} eaten`;
  return `${fmt(n.kcal)} of ${fmt(n.allowance)} kcal`;
}

/** Learning time for a day column: 4.5h, 45m or a dash. */
export function learnCell(l: WeekDay['learning']): string {
  if (!l.minutes) return '—';
  if (l.minutes < 60) return `${l.minutes}m`;
  const h = Math.round((l.minutes / 60) * 10) / 10;
  return `${h}h`;
}
export function learnLine(l: WeekDay['learning']): string {
  if (!l.goals.length) return 'No learning logged';
  return l.goals.map((g) => `${dur(g.minutes)} ${g.name}`).join(', ');
}

export function trainLine(t: WeekDay['training']): string {
  if (!t.sessions) return 'Rest day';
  if (t.sessions === 1) return t.types[0] === 'gym' ? '1 gym session' : t.types[0][0].toUpperCase() + t.types[0].slice(1);
  return `${t.sessions} sessions: ${t.types.join(' and ')}`;
}
