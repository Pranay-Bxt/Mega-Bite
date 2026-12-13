import type { Activity, GoalMode, Pace } from '../api';

/** Same rules as the server (server/src/domain/goal.ts), for live previews while you type. */
export const KCAL_PER_KG = 7700;
export const ACTIVITY: { id: Activity; label: string; factor: number }[] = [
  { id: 'desk', label: 'Desk job', factor: 1.2 },
  { id: 'feet', label: 'On my feet', factor: 1.375 },
  { id: 'physical', label: 'Physical job', factor: 1.55 },
];

export function goalFor(maintenance: number, mode: GoalMode, amount: number): number {
  return mode === 'cut' ? maintenance - amount : mode === 'gain' ? maintenance + amount : maintenance;
}

export function pace(mode: GoalMode, amount: number): Pace | null {
  if (mode === 'maintain' || amount <= 0) return null;
  return { days_per_kg: Math.round(KCAL_PER_KG / amount), kg_per_week: Math.round((amount * 7 / KCAL_PER_KG) * 100) / 100 };
}

export type ProfileDraft = { sex: 'male' | 'female' | null; age: number | null; heightCm: number | null; activity: Activity | null };
export function formulaMaintenance(p: ProfileDraft, weightKg: number): { bmr: number; maintenance: number } | null {
  if (!p.sex || !p.age || !p.heightCm || !p.activity) return null;
  const bmr = Math.round(10 * weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161));
  return { bmr, maintenance: Math.round(bmr * ACTIVITY.find((a) => a.id === p.activity)!.factor) };
}

/** "1 kg of fat about every 11 days · 0.64 kg a week" */
export function paceText(mode: GoalMode, p: Pace | null): string {
  if (!p) return 'Your weight should hold steady.';
  const verb = mode === 'cut' ? 'Lose' : 'Gain';
  return `${verb} about 1 kg every ${p.days_per_kg} days (${p.kg_per_week.toFixed(2)} kg a week).`;
}
