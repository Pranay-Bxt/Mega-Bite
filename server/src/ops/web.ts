import fs from 'node:fs';
import path from 'node:path';
import type { Hono } from 'hono';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain',
};

/** Serves the built PWA from webDist with SPA fallback. Register after API routes. */
export function mountWeb(app: Hono, webDist: string) {
  const root = path.resolve(webDist);
  app.get('*', (c) => {
    const p = c.req.path;
    if (p.startsWith('/api/') || p.startsWith('/uploads/')) return c.json({ error: 'not found' }, 404);
    const index = path.join(root, 'index.html');
    let file = path.resolve(root, '.' + decodeURIComponent(p));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) file = index;
    if (!fs.existsSync(file)) return c.text('Web app not built yet. Run: npm run build', 503);
    const ext = path.extname(file);
    const cache = file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
    return c.body(fs.readFileSync(file), 200, { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': cache });
  });
}
