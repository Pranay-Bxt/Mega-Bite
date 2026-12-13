import { z } from 'zod';

const toNum = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v);
const nonNeg = z.preprocess(toNum, z.number().finite().min(0).max(10000));
const grams = z.preprocess(toNum, z.number().finite().positive().max(5000));
const optional = <T extends z.ZodTypeAny>(t: T) => z.preprocess((v) => (v === null || v === '' ? undefined : v), t.optional()).catch(undefined);

export const MealAnalysisSchema = z.object({
  food_summary: z.string().trim().min(1).max(80).catch('Meal'),
  confidence: z.enum(['high', 'medium', 'low']).catch('medium'),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        display_label: z.string().trim().max(160).optional(),
        state: z.enum(['cooked', 'raw', 'packaged']).catch('cooked'),
        grams,
        source: z.enum(['user_note', 'ai_visual_estimate']).catch('ai_visual_estimate'),
        count: optional(z.preprocess(toNum, z.number().finite().positive().max(100))),
        unit: optional(z.string().trim().min(1).max(40)),
        calories: nonNeg,
        protein_g: nonNeg,
        carbs_g: nonNeg,
        fat_g: nonNeg,
      }),
    )
    .min(1),
});
export type MealAnalysis = z.infer<typeof MealAnalysisSchema>;

export function parseMealAnalysis(raw: string): MealAnalysis {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error('Model did not return valid JSON');
  }
  const r = MealAnalysisSchema.safeParse(json);
  if (!r.success) throw new Error(`Model output did not match the schema: ${r.error.issues[0]?.path.join('.')} ${r.error.issues[0]?.message}`);
  return r.data;
}
