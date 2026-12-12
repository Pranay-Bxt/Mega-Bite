import { Hono } from 'hono';
import type { Config } from './config.js';
import type { Db } from './db/open.js';
import { getSettings } from './db/settings.js';

export type AppDeps = { config: Config; db: Db; ollamaPing: () => Promise<boolean> };

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.get('/api/health', async (c) => {
    const ollama = await deps.ollamaPing().catch(() => false);
    return c.json({ ok: true, ollama, model: getSettings(deps.db).ollamaModel });
  });
  return app;
}
