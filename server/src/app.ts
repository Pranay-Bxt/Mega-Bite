import fs from 'node:fs';
import { Hono } from 'hono';
import type { Config } from './config.js';
import type { Db } from './db/open.js';
import { getSettings } from './db/settings.js';
import { registerDayRoutes } from './day/routes.js';
import { registerGoalRoutes } from './goal/routes.js';
import { registerGrowthRoutes } from './growth/routes.js';
import { registerHomeRoutes } from './home/routes.js';
import { registerMealRoutes } from './meals/routes.js';
import { registerFoodRoutes } from './nutrition/routes.js';
import type { OllamaClient } from './ai/ollama.js';
import { registerSettingsRoutes } from './settings/routes.js';
import { registerWeightRoutes } from './weight/routes.js';
import { registerWorkoutRoutes } from './workouts/routes.js';
import { mountWeb } from './ops/web.js';
import { resolveUpload } from './storage/images.js';

export type AppDeps = { config: Config; db: Db; ollamaPing: () => Promise<boolean>; ollama?: OllamaClient };

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.get('/api/health', async (c) => {
    const ollama = await deps.ollamaPing().catch(() => false);
    return c.json({ ok: true, ollama, model: getSettings(deps.db).ollamaModel });
  });
  registerMealRoutes(app, deps);
  registerDayRoutes(app, deps);
  registerGoalRoutes(app, deps);
  registerGrowthRoutes(app, deps);
  registerHomeRoutes(app, deps);
  registerWorkoutRoutes(app, deps);
  registerWeightRoutes(app, deps);
  registerSettingsRoutes(app, deps);
  registerFoodRoutes(app, deps);

  app.get('/uploads/*', (c) => {
    const rel = decodeURIComponent(c.req.path.slice('/uploads/'.length));
    const file = resolveUpload(deps.config.uploadsDir, rel);
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return c.notFound();
    return c.body(fs.readFileSync(file), 200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' });
  });
  mountWeb(app, deps.config.webDist);
  return app;
}
