import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { MIGRATIONS } from './migrations.js';
import { DEFAULT_CHIPS, DEFAULT_MET } from './settings.js';

export type Db = { sqlite: Database.Database };

export function openDb(file: string): Db {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec('CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
  const applied = new Set(sqlite.prepare('SELECT id FROM _migrations').all().map((r: any) => r.id as string));
  for (const m of MIGRATIONS) {
    if (applied.has(m.id)) continue;
    sqlite.transaction(() => {
      sqlite.exec(m.sql);
      sqlite.prepare('INSERT INTO _migrations (id, applied_at) VALUES (?, ?)').run(m.id, new Date().toISOString());
    })();
  }
  sqlite
    .prepare('INSERT OR IGNORE INTO user_settings (id, chips_json, met_defaults_json, updated_at) VALUES (1, ?, ?, ?)')
    .run(JSON.stringify(DEFAULT_CHIPS), JSON.stringify(DEFAULT_MET), new Date().toISOString());
  return { sqlite };
}
