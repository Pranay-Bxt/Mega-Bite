import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { openDb } from '../src/db/open.js';
import { runBackupIfDue } from '../src/ops/backup.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cos-bk-'));
const at = (h: number, day = 12) => new Date(2026, 11, day, h, 0, 0);

describe('runBackupIfDue', () => {
  it('creates dated backup at 03:00', async () => {
    const dir = tmp();
    const out = await runBackupIfDue(openDb(':memory:'), dir, at(3));
    expect(out).toBe(path.join(dir, 'tracker-2026-12-12.db'));
    expect(fs.existsSync(out!)).toBe(true);
  });

  it('skips when today\'s exists', async () => {
    const dir = tmp();
    const db = openDb(':memory:');
    await runBackupIfDue(db, dir, at(3));
    expect(await runBackupIfDue(db, dir, at(15))).toBeNull();
  });

  it('waits until 03:00 when the last backup is recent', async () => {
    const dir = tmp();
    const db = openDb(':memory:');
    await runBackupIfDue(db, dir, at(4, 11));
    expect(await runBackupIfDue(db, dir, at(1, 12))).toBeNull();
    expect(await runBackupIfDue(db, dir, at(3, 12))).not.toBeNull();
  });

  it('backs up immediately when none exist', async () => {
    expect(await runBackupIfDue(openDb(':memory:'), tmp(), at(1))).not.toBeNull();
  });

  it('prunes to 30 newest', async () => {
    const dir = tmp();
    for (let i = 1; i <= 32; i++) {
      const d = new Date(2026, 9, i);
      fs.writeFileSync(path.join(dir, `tracker-${d.toLocaleDateString('en-CA')}.db`), '');
    }
    fs.writeFileSync(path.join(dir, 'notes.txt'), 'keep me');
    await runBackupIfDue(openDb(':memory:'), dir, at(3));
    const files = fs.readdirSync(dir).filter((f) => f.startsWith('tracker-')).sort();
    expect(files).toHaveLength(30);
    expect(files[files.length - 1]).toBe('tracker-2026-12-12.db');
    expect(fs.existsSync(path.join(dir, 'notes.txt'))).toBe(true);
  });

  it('backup file opens and contains meal_logs', async () => {
    const file = path.join(tmp(), 'live.db');
    const db = openDb(file);
    db.sqlite.prepare(`insert into meal_logs (client_id, date_str, logged_at, meal_type, food_summary, items_json, calories, protein_g, carbs_g, fat_g)
      values ('x', '2026-12-12', 't', 'lunch', 'Eggs', '[]', 140, 12, 1, 10)`).run();
    const out = await runBackupIfDue(db, tmp(), at(3));
    const copy = new Database(out!, { readonly: true });
    expect(copy.prepare('select food_summary from meal_logs').get()).toEqual({ food_summary: 'Eggs' });
    copy.close();
  });
});
