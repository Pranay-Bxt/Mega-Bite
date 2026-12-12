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
  };
}

export function updateSettings(db: Db, patch: Partial<SettingsInput>): Settings {
  const next = SettingsInputSchema.parse({ ...getSettings(db), ...patch });
  db.sqlite
    .prepare(
      `UPDATE user_settings SET weight_kg=?, daily_calorie_goal=?, daily_protein_goal=?, eat_back_exercise_pct=?,
       ollama_model=?, chips_json=?, met_defaults_json=?, target_deficit_kcal=?, updated_at=? WHERE id=1`,
    )
    .run(
      next.weightKg, next.dailyCalorieGoal, next.dailyProteinGoal, next.eatBackPct, next.ollamaModel,
      JSON.stringify(next.chips), JSON.stringify(next.metDefaults), next.targetDeficitKcal, new Date().toISOString(),
    );
  return next;
}
