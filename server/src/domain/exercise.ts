/** Net MET: resting burn (1 MET) is already inside the daily calorie goal. */
export function exerciseKcal(met: number, weightKg: number, durationMins: number): number {
  return Math.round(Math.max(0, met - 1) * weightKg * (durationMins / 60));
}

export function allowance(calorieGoal: number, exerciseKcalTotal: number, eatBackPct: number): number {
  return calorieGoal + Math.round((exerciseKcalTotal * eatBackPct) / 100);
}
