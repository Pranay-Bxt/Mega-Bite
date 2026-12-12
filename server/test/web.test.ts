import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { openDb } from '../src/db/open.js';

function appWithWeb() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cos-web-'));
  fs.mkdirSync(path.join(root, 'web/dist/assets'), { recursive: true });
  fs.writeFileSync(path.join(root, 'web/dist/index.html'), '<html>app</html>');
  fs.writeFileSync(path.join(root, 'web/dist/assets/app-abc.js'), 'console.log(1)');
  return createApp({ config: loadConfig({ APP_ROOT: root }), db: openDb(':memory:'), ollamaPing: async () => false });
}

describe('web app serving', () => {
  it('serves built assets with a long cache', async () => {
    const res = await appWithWeb().request('/assets/app-abc.js');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/javascript/);
    expect(res.headers.get('cache-control')).toMatch(/immutable/);
  });

  it('falls back to index.html for app routes', async () => {
    const res = await appWithWeb().request('/day/2026-12-12');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<html>app</html>');
    expect(res.headers.get('cache-control')).toBe('no-cache');
  });

  it('unknown api routes stay 404 json, not index.html', async () => {
    const res = await appWithWeb().request('/api/nope');
    expect(res.status).toBe(404);
  });

  it('does not escape web/dist', async () => {
    const res = await appWithWeb().request('/..%2F..%2Fpackage.json');
    expect(await res.text()).toBe('<html>app</html>');
  });
});
