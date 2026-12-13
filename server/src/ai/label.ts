import { z } from 'zod';

export class LabelError extends Error {}

/** Prompt B (spec appendix), reworked after real runs: the model reads each column separately and the server cross-checks them. */
export const LABEL_PROMPT = [
  'Read the nutrition table on this product packaging photo. Return ONLY valid JSON.',
  'Labels often have two columns: one "per 100 g" (or per 100 ml) and one per serving or per pack. Copy each column separately:',
  '"per_100g" = the numbers from the per-100 g column, or null if there is none.',
  '"per_serving" = the numbers from the per-serving / per-pack column, or null if there is none.',
  '"serving_g" = the serving or pack size in grams printed on the label (e.g. 200 for "per pot (200 g)"), or null.',
  '"name" is what the product is (e.g. "Skyr natural"); "brand" is the company that makes it, or null.',
  'If the photo is not a nutrition label, set "is_label" to false.',
].join('\n');

const column = {
  type: ['object', 'null'], required: ['kcal', 'protein_g', 'carbs_g', 'fat_g'],
  properties: { kcal: { type: 'number' }, protein_g: { type: 'number' }, carbs_g: { type: 'number' }, fat_g: { type: 'number' } },
};
export const LABEL_FORMAT = {
  type: 'object',
  required: ['is_label', 'name', 'brand', 'serving_g', 'per_100g', 'per_serving'],
  properties: {
    is_label: { type: 'boolean' }, name: { type: 'string' }, brand: { type: ['string', 'null'] },
    serving_g: { type: ['number', 'null'] }, per_100g: column, per_serving: column,
  },
};

const toNum = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v);
const amount = z.preprocess(toNum, z.number().finite().min(0));
const Col = z.object({ kcal: amount, protein_g: amount, carbs_g: amount, fat_g: amount }).nullable().catch(null);
const Raw = z.object({
  is_label: z.boolean().catch(true),
  name: z.string().trim().max(120).catch(''),
  brand: z.string().trim().max(80).nullable().catch(null),
  serving_g: z.preprocess(toNum, z.number().finite().positive().max(5000)).nullable().catch(null),
  per_100g: Col.optional(), per_serving: Col.optional(),
});
type Column = NonNullable<z.infer<typeof Col>>;

export type LabelDraft = {
  name: string; brand: string | null; default_serving_g: number;
  /** Something the user should check against the pack before saving. */
  warning?: string;
  kcal_per_100g: number; protein_per_100g: number; carbs_per_100g: number; fat_per_100g: number;
};

const r1 = (n: number) => Math.round(n * 10) / 10;

const scale = (c: Column, f: number): Column => ({ kcal: c.kcal * f, protein_g: c.protein_g * f, carbs_g: c.carbs_g * f, fat_g: c.fat_g * f });
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(5, 0.15 * Math.max(a, b));
const UNREADABLE = "Couldn't read the label. Try a sharper, straight-on photo.";

/** Model JSON → per-100 g values for the confirm sheet. Throws LabelError with a message for the user. */
export function parseLabel(raw: string): LabelDraft {
  let json: unknown;
  try { json = JSON.parse(raw); } catch { throw new LabelError(UNREADABLE); }
  const p = Raw.safeParse(json);
  if (!p.success) throw new LabelError(UNREADABLE);
  const l = p.data;
  if (!l.is_label) throw new LabelError("That doesn't look like a nutrition label. Photograph the nutrition table on the pack.");
  const fromServing = l.per_serving && l.serving_g ? scale(l.per_serving, 100 / l.serving_g) : null;
  let v = l.per_100g ?? fromServing;
  const warnings: string[] = [];
  // Identical columns mean one was copied, and the photo can't tell us which: keep per 100 g and ask.
  if (l.per_100g && l.per_serving && l.serving_g && l.serving_g !== 100 && close(l.per_100g.kcal, l.per_serving.kcal)) {
    warnings.push('Both columns read the same, so check these per-100 g numbers against the pack.');
  }
  if (!v) {
    throw new LabelError(l.per_serving
      ? 'The label shows values per serving but no serving size. Enter the values per 100 g yourself.'
      : UNREADABLE);
  }
  // EU labels print kJ first; kJ read as kcal is about 4.2 times what the macros add up to.
  const atwater = 4 * v.protein_g + 4 * v.carbs_g + 9 * v.fat_g;
  if (atwater >= 20 && v.kcal / atwater >= 3.6 && v.kcal / atwater <= 4.9) {
    v = { ...v, kcal: v.kcal / 4.184 };
    warnings.push('The energy looked like kJ, so it was converted to kcal. Check it against the pack.');
  }
  if (v.kcal > 950 || v.protein_g > 100 || v.carbs_g > 100 || v.fat_g > 100) throw new LabelError("Those numbers can't be right for 100 g. Check the photo and try again.");
  return {
    name: l.name || 'Scanned food', brand: l.brand || null, default_serving_g: l.serving_g ?? 100,
    kcal_per_100g: Math.round(v.kcal), protein_per_100g: r1(v.protein_g), carbs_per_100g: r1(v.carbs_g), fat_per_100g: r1(v.fat_g),
    ...(warnings.length ? { warning: warnings.join(' ') } : {}),
  };
}
