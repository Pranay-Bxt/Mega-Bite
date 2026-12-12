import type { Hono } from 'hono';
import { ZodError } from 'zod';
import type { AppDeps } from '../app.js';
import { SettingsInputSchema, getSettings, updateSettings } from '../db/settings.js';

export function registerSettingsRoutes(app: Hono, { db }: AppDeps) {
  app.get('/api/settings', (c) => c.json({ settings: getSettings(db) }));
  app.put('/api/settings', async (c) => {
    const patch = SettingsInputSchema.partial().strict().safeParse(await c.req.json().catch(() => null));
    if (!patch.success) return c.json({ error: 'invalid settings', issues: patch.error.issues }, 400);
    try {
      return c.json({ settings: updateSettings(db, patch.data) });
    } catch (e) {
      if (e instanceof ZodError) return c.json({ error: 'invalid settings', issues: e.issues }, 400);
      throw e;
    }
  });
}
