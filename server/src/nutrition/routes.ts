import type { Hono } from 'hono';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { getSettings } from '../db/settings.js';
import { OllamaUnavailableError } from '../ai/ollama.js';
import { LABEL_FORMAT, LABEL_PROMPT, LabelError, parseLabel } from '../ai/label.js';
import { MAX_IMAGE_BYTES } from '../meals/routes.js';
import { normalizeFoodName, searchFoods, type FoodRef } from './match.js';

const per100 = z.number().finite().min(0).max(100);
const SavedFoodBody = z.object({
  name: z.string().trim().min(1).max(120),
  brand: z.string().trim().max(80).nullable().optional(),
  default_serving_g: z.number().finite().positive().max(5000),
  kcal_per_100g: z.number().finite().min(0).max(950),
  protein_per_100g: per100, carbs_per_100g: per100, fat_per_100g: per100,
}).strict();

export function registerFoodRoutes(app: Hono, { db, ollama }: AppDeps) {
  app.get('/api/foods/search', (c) => {
    const q = (c.req.query('q') ?? '').slice(0, 100);
    const words = normalizeFoodName(q).split(' ').filter(Boolean);
    if (!words.length) return c.json({ foods: [] });
    const saved: FoodRef[] = (db.sqlite.prepare('SELECT * FROM saved_foods ORDER BY name').all() as any[])
      .filter((r) => { const n = normalizeFoodName(`${r.brand ?? ''} ${r.name}`); return words.every((w) => n.includes(w)); })
      .slice(0, 10)
      .map((r) => ({ food_ref: `saved:${r.id}`, name: r.name, kcal: r.kcal_per_100g, protein: r.protein_per_100g, carbs: r.carbs_per_100g, fat: r.fat_per_100g }));
    const usda = searchFoods(db, q, 20).map(({ state: _s, ...f }) => f);
    return c.json({ foods: [...saved, ...usda] });
  });

  /** Reads a nutrition label with the local model and returns per-100 g values for the user to check. Saves nothing. */
  app.post('/api/foods/scan-label', async (c) => {
    const body = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    const image = body.image instanceof File ? body.image : null;
    if (!image) return c.json({ error: 'photo required' }, 400);
    if (image.size > MAX_IMAGE_BYTES) return c.json({ error: 'image too large' }, 413);
    if (!ollama) return c.json({ error: 'The model is not available.' }, 503);
    try {
      const raw = await ollama.chat({
        model: getSettings(db).ollamaModel, prompt: LABEL_PROMPT, format: LABEL_FORMAT, temperature: 0,
        imageBase64: Buffer.from(await image.arrayBuffer()).toString('base64'),
      });
      return c.json({ draft: parseLabel(raw) });
    } catch (e: any) {
      if (e instanceof LabelError) return c.json({ error: e.message }, 422);
      if (e instanceof OllamaUnavailableError) return c.json({ error: "Can't reach the model on your laptop. Check Ollama is running." }, 503);
      return c.json({ error: "Couldn't read the label. Try again." }, 502);
    }
  });

  app.post('/api/foods', async (c) => {
    const p = SavedFoodBody.safeParse(await c.req.json().catch(() => null));
    if (!p.success) return c.json({ error: 'invalid food', issues: p.error.issues }, 400);
    const f = p.data;
    const r = db.sqlite.prepare(
      `INSERT INTO saved_foods (name, brand, default_serving_g, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(f.name, f.brand || null, f.default_serving_g, f.kcal_per_100g, f.protein_per_100g, f.carbs_per_100g, f.fat_per_100g, new Date().toISOString());
    return c.json({ food: db.sqlite.prepare('SELECT * FROM saved_foods WHERE id = ?').get(Number(r.lastInsertRowid)) }, 201);
  });

  app.get('/api/foods/saved', (c) => c.json({ foods: db.sqlite.prepare('SELECT * FROM saved_foods ORDER BY name COLLATE NOCASE').all() }));

  app.delete('/api/foods/saved/:id', (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id)) return c.json({ error: 'not found' }, 404);
    const r = db.sqlite.prepare('DELETE FROM saved_foods WHERE id = ?').run(id);
    return r.changes ? c.body(null, 204) : c.json({ error: 'not found' }, 404);
  });
}
