import { Hono } from 'hono';
import type { Config } from './config.js';

export type AppDeps = { config: Config; ollamaPing: () => Promise<boolean> };

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.get('/api/health', async (c) => {
    const ollama = await deps.ollamaPing().catch(() => false);
    return c.json({ ok: true, ollama, model: 'qwen2.5vl:7b' });
  });
  return app;
}
