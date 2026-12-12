import { describe, it, expect } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db/open.js';
import { updateSettings } from '../src/db/settings.js';

describe('health', () => {
  it('GET /api/health returns ok and ollama status', async () => {
    const app = createApp({ config: loadConfig({}), db: openDb(':memory:'), ollamaPing: async () => false });
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ollama: false, model: 'qwen2.5vl:7b' });
  });

  it('reports the model from settings', async () => {
    const db = openDb(':memory:');
    updateSettings(db, { ollamaModel: 'gemma3:4b' });
    const app = createApp({ config: loadConfig({}), db, ollamaPing: async () => true });
    expect(await (await app.request('/api/health')).json()).toEqual({ ok: true, ollama: true, model: 'gemma3:4b' });
  });
});
