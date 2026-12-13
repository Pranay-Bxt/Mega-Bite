import type { Hono } from 'hono';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import type { Db } from '../db/open.js';
import { scaleItem, type MealItem } from '../domain/nutrition.js';
import { applyFood } from '../nutrition/ground.js';
import { lookupFood, rememberAlias } from '../nutrition/match.js';
import { pendingJobs, resetJobForRetry } from '../jobs/repo.js';
import { deleteImage, saveImage } from '../storage/images.js';
import { DateStr, IsoWithOffset, MealItemSchema, MealType, PositiveGrams, Uuid } from '../validation.js';
import {
  cloneMeal, createPendingMeal, deleteMeal, listUsuals, getMeal, getMealByClientId, setMealAnalyzing, setMealItems, updateMealMeta,
} from './repo.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const CreateFields = z.object({
  client_id: Uuid,
  entry_mode: z.enum(['photo', 'text']),
  meal_type: MealType,
  logged_at: IsoWithOffset,
  date_str: DateStr,
  user_note: z.string().max(1000).optional(),
});

const CloneBody = z.object({ client_id: Uuid, date_str: DateStr, logged_at: IsoWithOffset, meal_type: MealType }).strict();

const PatchBody = z
  .object({
    items: z.union([z.array(z.object({ index: z.number().int().min(0), grams: PositiveGrams }).strict()).min(1), z.array(MealItemSchema).min(1)]).optional(),
    meal_type: MealType.optional(),
    date_str: DateStr.optional(),
    is_favorite: z.boolean().optional(),
    replace: z.object({ index: z.number().int().min(0), food_ref: z.string().max(40) }).strict().optional(),
  })
  .strict();

/** Spec §5.5: an item matched to a food is recomputed from per-100g values, not by scaling rounded macros. */
function rescale(db: Db, item: MealItem, grams: number): MealItem {
  const food = item.food_ref ? lookupFood(db, item.food_ref) : null;
  return food ? applyFood({ ...item, grams }, food) : scaleItem(item, grams);
}
export function registerMealRoutes(app: Hono, deps: AppDeps) {
  const { db, config } = deps;

  app.post('/api/meals', async (c) => {
    const body = await c.req.parseBody();
    const parsed = CreateFields.safeParse({
      ...body, user_note: typeof body.user_note === 'string' ? body.user_note.trim() || undefined : undefined,
    });
    if (!parsed.success) return c.json({ error: 'invalid fields', issues: parsed.error.issues }, 400);
    const f = parsed.data;

    const existing = getMealByClientId(db, f.client_id);
    if (existing) return c.json({ meal: existing }, 200);

    const image = body.image instanceof File ? body.image : null;
    if (f.entry_mode === 'photo' && !image) return c.json({ error: 'photo required' }, 400);
    if (f.entry_mode === 'text' && !f.user_note) return c.json({ error: 'describe the meal' }, 400);
    if (image && image.size > MAX_IMAGE_BYTES) return c.json({ error: 'image too large' }, 413);

    const imagePath = image ? saveImage(config.uploadsDir, f.date_str, f.client_id, new Uint8Array(await image.arrayBuffer())) : null;
    const { meal, created } = createPendingMeal(db, { ...f, image_path: imagePath, user_note: f.user_note ?? null });
    return c.json({ meal }, created ? 202 : 200);
  });

  app.patch('/api/meals/:id', async (c) => {
    const meal = getMeal(db, Number(c.req.param('id')));
    if (!meal) return c.json({ error: 'not found' }, 404);
    const parsed = PatchBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'invalid edit', issues: parsed.error.issues }, 400);
    const p = parsed.data;

    let nextItems: MealItem[] | null = null;
    if (p.items) {
      if (meal.status !== 'ready') return c.json({ error: 'meal is not ready' }, 409);
      const first = p.items[0] as any;
      if ('index' in first) {
        nextItems = [...meal.items];
        for (const e of p.items as { index: number; grams: number }[]) {
          if (e.index >= nextItems.length) return c.json({ error: 'no such item' }, 400);
          nextItems[e.index] = rescale(db, nextItems[e.index], e.grams);
        }
      } else {
        // Matched items are recomputed from the food per 100 g; client macros are only trusted for unmatched ones.
        nextItems = (p.items as MealItem[]).map((i) => (i.food_ref ? rescale(db, i, i.grams) : i));
      }
    }
    let alias: { name: string; state: string; food_ref: string } | null = null;
    if (p.replace) {
      if (meal.status !== 'ready') return c.json({ error: 'meal is not ready' }, 409);
      const base = nextItems ?? [...meal.items];
      const food = lookupFood(db, p.replace.food_ref);
      if (!food || p.replace.index >= base.length) return c.json({ error: 'unknown food or item' }, 400);
      const target = base[p.replace.index];
      base[p.replace.index] = applyFood(target, food);
      nextItems = base;
      alias = { name: target.name, state: target.state, food_ref: food.food_ref };
    }
    db.sqlite.transaction(() => {
      if (nextItems) setMealItems(db, meal.id, nextItems);
      if (alias) rememberAlias(db, alias.name, alias.state, alias.food_ref);
      updateMealMeta(db, meal.id, p);
    })();
    return c.json({ meal: getMeal(db, meal.id) });
  });

  app.delete('/api/meals/:id', (c) => {
    const meal = getMeal(db, Number(c.req.param('id')));
    if (!meal) return c.json({ error: 'not found' }, 404);
    deleteMeal(db, meal.id);
    deleteImage(config.uploadsDir, meal.image_path);
    return c.body(null, 204);
  });

  app.post('/api/meals/:id/retry', (c) => {
    const meal = getMeal(db, Number(c.req.param('id')));
    if (!meal) return c.json({ error: 'not found' }, 404);
    if (meal.status !== 'failed') return c.json({ error: 'only failed meals can be retried' }, 409);
    db.sqlite.transaction(() => {
      setMealAnalyzing(db, meal.id);
      resetJobForRetry(db, meal.id);
    })();
    return c.json({ meal: getMeal(db, meal.id) }, 202);
  });

  app.get('/api/meals/usuals', (c) => {
    const today = DateStr.safeParse(c.req.query('today'));
    if (!today.success) return c.json({ error: 'today must be YYYY-MM-DD' }, 400);
    return c.json({ meals: listUsuals(db, today.data) });
  });

  app.post('/api/meals/:id/clone', async (c) => {
    const parsed = CloneBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'invalid fields', issues: parsed.error.issues }, 400);
    const r = cloneMeal(db, config.uploadsDir, Number(c.req.param('id')), parsed.data);
    if (r === 'not_found') return c.json({ error: 'not found' }, 404);
    if (r === 'not_ready') return c.json({ error: 'only analyzed meals can be logged again' }, 409);
    return c.json({ meal: r.meal }, r.created ? 201 : 200);
  });

  app.get('/api/jobs', (c) => c.json({ jobs: pendingJobs(db) }));
}
