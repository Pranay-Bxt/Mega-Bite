import { z } from 'zod';
import type { Db } from './open.js';

export const ACTIVITY_TYPES = ['football', 'gym', 'running', 'walking', 'custom'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const DEFAULT_CHIPS = [
  { label: '+1 tsp oil (4.5g)', text: '4.5g olive oil' },
  { label: '+1 spray oil (1g)', text: '1g cooking spray oil' },
  { label: '+10g butter', text: '10g butter' },
  { label: '+150g chicken', text: '150g chicken breast' },
  { label: '+200g cooked rice', text: '200g cooked rice' },
  { label: 'dry weight', text: 'weights are dry/raw' },
];
export const DEFAULT_MET = { football: 8.5, gym: 4.5, running: 9.5, walking: 3.8 };

const ChipSchema = z.object({ label: z.string().min(1).max(40), text: z.string().min(1).max(120) });

export const SettingsInputSchema = z
  .object({
    weightKg: z.number().min(20).max(300),
    dailyCalorieGoal: z.number().int().min(800).max(6000),
    dailyProteinGoal: z.number().int().min(0).max(500),
    eatBackPct: z.union([z.literal(0), z.literal(50), z.literal(100)]),
    ollamaModel: z.string().min(1).max(100),
    chips: z.array(ChipSchema).max(20),
    metDefaults: z.object({
      football: z.number().positive(),
      gym: z.number().positive(),
      running: z.number().positive(),
      walking: z.number().positive(),
    }),
    targetDeficitKcal: z.number().int().min(0).max(1500),
    sex: z.enum(['male', 'female']).nullable(),
    age: z.number().int().min(14).max(100).nullable(),
    heightCm: z.number().min(120).max(230).nullable(),
    activity: z.enum(['desk', 'feet', 'physical']).nullable(),
    goalMode: z.enum(['cut', 'maintain', 'gain']),
    maintenanceKcal: z.number().int().min(1000).max(6000).nullable(),
    goalSetOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    goalStartKg: z.number().min(20).max(300).nullable(),
    growthDailyMinutes: z.number().int().min(5).max(600),
    challengeStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    challengeDays: z.number().int().min(1).max(365),
    hideWeightHome: z.boolean(),
    gymMinutes: z.number().int().min(1).max(600),
    footballMinutes: z.number().int().min(1).max(600),
  })
  .strict();

export type Settings = z.infer<typeof SettingsInputSchema>;
export type SettingsInput = Settings;

export function getSettings(db: Db): Settings {
  const r: any = db.sqlite.prepare('SELECT * FROM user_settings WHERE id = 1').get();
  return {
    weightKg: r.weight_kg,
    dailyCalorieGoal: r.daily_calorie_goal,
    dailyProteinGoal: r.daily_protein_goal,
    eatBackPct: r.eat_back_exercise_pct,
    ollamaModel: r.ollama_model,
    chips: JSON.parse(r.chips_json),
    metDefaults: JSON.parse(r.met_defaults_json),
    targetDeficitKcal: r.target_deficit_kcal,
    sex: r.sex ?? null,
    age: r.age ?? null,
    heightCm: r.height_cm ?? null,
    activity: r.activity ?? null,
    goalMode: r.goal_mode,
    maintenanceKcal: r.maintenance_kcal ?? null,
    goalSetOn: r.goal_set_on ?? null,
    goalStartKg: r.goal_start_kg ?? null,
    growthDailyMinutes: r.growth_daily_minutes,
    challengeStart: r.challenge_start ?? null,
    challengeDays: r.challenge_days,
    hideWeightHome: !!r.hide_weight_home,
    gymMinutes: r.gym_minutes,
    footballMinutes: r.football_minutes,
  };
}

export function updateSettings(db: Db, patch: Partial<SettingsInput>): Settings {
  const next = SettingsInputSchema.parse({ ...getSettings(db), ...patch });
  db.sqlite
    .prepare(
      `UPDATE user_settings SET weight_kg=?, daily_calorie_goal=?, daily_protein_goal=?, eat_back_exercise_pct=?,
       ollama_model=?, chips_json=?, met_defaults_json=?, target_deficit_kcal=?,
       sex=?, age=?, height_cm=?, activity=?, goal_mode=?, maintenance_kcal=?, goal_set_on=?, goal_start_kg=?,
       growth_daily_minutes=?, challenge_start=?, challenge_days=?, hide_weight_home=?, gym_minutes=?, football_minutes=?, updated_at=? WHERE id=1`,
    )
    .run(
      next.weightKg, next.dailyCalorieGoal, next.dailyProteinGoal, next.eatBackPct, next.ollamaModel,
      JSON.stringify(next.chips), JSON.stringify(next.metDefaults), next.targetDeficitKcal,
      next.sex, next.age, next.heightCm, next.activity, next.goalMode, next.maintenanceKcal, next.goalSetOn, next.goalStartKg,
      next.growthDailyMinutes, next.challengeStart, next.challengeDays, next.hideWeightHome ? 1 : 0, next.gymMinutes, next.footballMinutes,
      new Date().toISOString(),
    );
  return next;
}
