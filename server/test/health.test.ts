import { describe, it, expect } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

describe('health', () => {
  it('GET /api/health returns ok and ollama status', async () => {
    const app = createApp({ config: loadConfig({}), ollamaPing: async () => false });
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, ollama: false, model: 'qwen2.5vl:7b' });
  });
});
