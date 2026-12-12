import type { Hono } from 'hono';
import type { AppDeps } from '../app.js';
import { normalizeFoodName, searchFoods, type FoodRef } from './match.js';

export function registerFoodRoutes(app: Hono, { db }: AppDeps) {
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
}
