import { z } from 'zod';

export const DateStr = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
export const IsoWithOffset = z.string().refine((s) => /T.*(Z|[+-]\d{2}:\d{2})$/.test(s) && !Number.isNaN(Date.parse(s)), 'ISO time with offset');
export const Uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
export const MealType = z.enum(['breakfast', 'lunch', 'dinner', 'snack']);
export const PositiveGrams = z.number().finite().positive().max(5000);

export const MealItemSchema = z.object({
  name: z.string().min(1).max(120),
  display_label: z.string().min(1).max(160),
  state: z.enum(['cooked', 'raw', 'packaged']),
  grams: PositiveGrams,
  source: z.enum(['user_note', 'ai_visual_estimate', 'db', 'ai_fallback', 'manual']),
  food_ref: z.string().optional(),
  match_name: z.string().optional(),
  count: z.number().finite().positive().max(100).optional(),
  unit: z.string().max(40).optional(),
  calories: z.number().finite().min(0).max(10000),
  protein_g: z.number().finite().min(0).max(1000),
  carbs_g: z.number().finite().min(0).max(1000),
  fat_g: z.number().finite().min(0).max(1000),
});
