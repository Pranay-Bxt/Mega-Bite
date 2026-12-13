/** Energy in 1 kg of body fat, used for every pace and deficit figure. */
export const KCAL_PER_KG = 7700;
export const ACTIVITY_FACTOR = { desk: 1.2, feet: 1.375, physical: 1.55 } as const;
export type Activity = keyof typeof ACTIVITY_FACTOR;
export type GoalMode = 'cut' | 'maintain' | 'gain';
export type Profile = { sex: 'male' | 'female' | null; age: number | null; heightCm: number | null; activity: Activity | null };

/** Mifflin-St Jeor resting burn; null until sex, age and height are set. */
export function bmr(p: Profile, weightKg: number): number | null {
  if (!p.sex || !p.age || !p.heightCm) return null;
  return Math.round(10 * weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161));
}

/** Daily-life maintenance without workouts (they are added on top through eat-back). */
export function formulaMaintenance(p: Profile, weightKg: number): number | null {
  const b = bmr(p, weightKg);
  return b === null || !p.activity ? null : Math.round(b * ACTIVITY_FACTOR[p.activity]);
}

export function goalFor(maintenance: number, mode: GoalMode, amount: number): number {
  return mode === 'cut' ? maintenance - amount : mode === 'gain' ? maintenance + amount : maintenance;
}

export function pace(mode: GoalMode, amount: number): { days_per_kg: number; kg_per_week: number } | null {
  if (mode === 'maintain' || amount <= 0) return null;
  return { days_per_kg: Math.round(KCAL_PER_KG / amount), kg_per_week: Math.round((amount * 7 / KCAL_PER_KG) * 100) / 100 };
}

export const MIN_LOGGED_DAYS = 14;
export const MIN_WEIGH_INS = 4;
export const MIN_WEIGH_SPAN_DAYS = 10;
export type MeasuredDay = { calories: number | null; exercise: number };
export type Measured = { kcal: number; tdee: number; logged_days: number } | { reason: string; logged_days: number };

/**
 * Weight change per day: a least-squares line through the raw weigh-ins. Unlike the 7-day average it has no
 * lag when weigh-ins start mid-window. Null with fewer than 4 weigh-ins or less than 10 days between first and last.
 */
export function weightSlope(weighIns: { date_str: string; weight_kg: number }[]): number | null {
  if (weighIns.length < MIN_WEIGH_INS) return null;
  const x = weighIns.map((w) => Date.parse(`${w.date_str}T00:00:00Z`) / 86_400_000);
  if (Math.max(...x) - Math.min(...x) < MIN_WEIGH_SPAN_DAYS) return null;
  const n = x.length, mx = x.reduce((a, b) => a + b, 0) / n, my = weighIns.reduce((a, w) => a + w.weight_kg, 0) / n;
  let num = 0, den = 0;
  x.forEach((xi, i) => { num += (xi - mx) * (weighIns[i].weight_kg - my); den += (xi - mx) ** 2; });
  return num / den;
}

/**
 * What you really burn: average intake on logged days plus the energy the weight change accounts for.
 * Workouts are taken back out so the figure compares with the formula's daily-life maintenance.
 */
export function measuredMaintenance(days: MeasuredDay[], kgPerDay: number | null): Measured {
  const logged = days.filter((d) => d.calories !== null);
  if (logged.length < MIN_LOGGED_DAYS) {
    return { reason: `Needs meals logged on ${MIN_LOGGED_DAYS} days of the last 3 weeks (${logged.length} so far).`, logged_days: logged.length };
  }
  if (kgPerDay === null) {
    return { reason: `Needs at least ${MIN_WEIGH_INS} weigh-ins spread over ${MIN_WEIGH_SPAN_DAYS}+ days of the last 3 weeks.`, logged_days: logged.length };
  }
  const intake = logged.reduce((a, d) => a + d.calories!, 0) / logged.length;
  const tdee = Math.round(intake - kgPerDay * KCAL_PER_KG);
  const workouts = days.reduce((a, d) => a + d.exercise, 0) / days.length;
  return { kcal: Math.round(tdee - workouts), tdee, logged_days: logged.length };
}
