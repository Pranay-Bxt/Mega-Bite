import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDb } from './db/open.js';
import { createOllamaClient } from './ai/ollama.js';
import { startWorker } from './jobs/worker.js';
import { runBackupIfDue } from './ops/backup.js';
import { createLogger } from './ops/log.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const envFile = path.join(repoRoot, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const config = loadConfig({ APP_ROOT: repoRoot, ...process.env });
const log = createLogger(path.join(config.dataDir, 'logs'));
const db = openDb(path.join(config.dataDir, 'tracker.db'));
const ollama = createOllamaClient(config.ollamaUrl);
const app = createApp({ config, db, ollamaPing: () => ollama.ping(), ollama });

const server = serve({ fetch: app.fetch, hostname: config.host, port: config.port }, (info) =>
  log(`Mega-Bite listening on http://${config.host}:${info.port}${config.host === '127.0.0.1' ? '' : ' (home network too)'}`),
);
const worker = startWorker({ db, ollama, uploadsDir: config.uploadsDir, log });

const backupsDir = path.join(config.dataDir, 'backups');
const backup = () =>
  runBackupIfDue(db, backupsDir, new Date())
    .then((f) => f && log(`backup written: ${f}`))
    .catch((e) => log(`backup failed: ${e?.message ?? e}`));
void backup();
const backupTimer = setInterval(backup, 60 * 60 * 1000);

const shutdown = () => {
  log('shutting down');
  worker.stop();
  clearInterval(backupTimer);
  server.close();
  db.sqlite.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('uncaughtException', (e) => {
  log(`uncaught: ${e.stack ?? e}`);
  process.exit(1);
});
