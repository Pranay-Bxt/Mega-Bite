import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { openDb } from '../db/open.js';
import { seedFromDir } from './usda.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const config = loadConfig({ APP_ROOT: repoRoot, ...process.env });
const dir = path.resolve(repoRoot, process.argv[2] ?? 'data/usda');
const db = openDb(path.join(config.dataDir, 'tracker.db'));
const t = Date.now();
let n: number;
try {
  n = seedFromDir(db, dir);
} catch (e: any) {
  console.error(e.message);
  process.exit(1);
}
console.log(`Seeded ${n} USDA foods from ${dir} in ${((Date.now() - t) / 1000).toFixed(1)} s`);
db.sqlite.close();
