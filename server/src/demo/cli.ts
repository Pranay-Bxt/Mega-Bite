import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { openDb } from '../db/open.js';
import { clearDemo, seedDemo } from './demo.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const config = loadConfig({ APP_ROOT: repoRoot, ...process.env });
const db = openDb(path.join(config.dataDir, 'tracker.db'));
const cmd = process.argv[2];
const d = new Date();
const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
if (cmd === 'seed') {
  const n = seedDemo(db, today);
  console.log(`Demo data added for the 3 weeks ending ${today}: ${n.meals} meals, ${n.workouts} workouts, ${n.weights} weigh-ins, plus 3 growth goals with logged time, a 30-day challenge, a cut plan, a profile and 2 saved foods. Remove it all with: npm run demo -w server -- clear`);
} else if (cmd === 'clear') {
  const n = clearDemo(db);
  console.log(`Demo data removed: ${n.meals} meals, ${n.workouts} workouts, ${n.weights} weigh-ins, plus the demo goals, saved foods and plan; your settings are back as they were. Your own entries were not touched.`);
} else {
  console.error('Usage: npm run demo -w server -- seed | clear');
  process.exitCode = 1;
}
db.sqlite.close();
