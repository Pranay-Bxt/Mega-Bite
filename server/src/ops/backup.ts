import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '../db/open.js';

export const KEEP_BACKUPS = 30;
const NAME = /^tracker-(\d{4}-\d{2}-\d{2})\.db$/;
const localDate = (d: Date) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD in the laptop's timezone

/**
 * One backup per local day, taken from 03:00 on — or straight away if the newest
 * backup is older than yesterday (laptop was off/asleep). Keeps the newest 30.
 */
export async function runBackupIfDue(db: Db, backupsDir: string, now: Date): Promise<string | null> {
  fs.mkdirSync(backupsDir, { recursive: true });
  const today = localDate(now);
  const yesterday = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const dates = fs.readdirSync(backupsDir).map((f) => NAME.exec(f)?.[1]).filter(Boolean).sort() as string[];
  if (dates.includes(today)) return null;
  const newest = dates[dates.length - 1];
  const stale = !newest || newest < yesterday;
  if (now.getHours() < 3 && !stale) return null;

  const out = path.join(backupsDir, `tracker-${today}.db`);
  await db.sqlite.backup(out);
  const all = fs.readdirSync(backupsDir).filter((f) => NAME.test(f)).sort();
  for (const f of all.slice(0, Math.max(0, all.length - KEEP_BACKUPS))) fs.rmSync(path.join(backupsDir, f));
  return out;
}
