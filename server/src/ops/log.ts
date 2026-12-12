import fs from 'node:fs';
import path from 'node:path';

export const KEEP_LOGS = 14;

export function createLogger(logsDir: string) {
  fs.mkdirSync(logsDir, { recursive: true });
  let lastDay = '';
  return (msg: string) => {
    const now = new Date();
    const day = now.toLocaleDateString('en-CA');
    const line = `${now.toISOString()} ${msg}\n`;
    process.stdout.write(line);
    try {
      fs.appendFileSync(path.join(logsDir, `server-${day}.log`), line);
      if (day !== lastDay) {
        lastDay = day;
        const logs = fs.readdirSync(logsDir).filter((f) => /^server-\d{4}-\d{2}-\d{2}\.log$/.test(f)).sort();
        for (const f of logs.slice(0, Math.max(0, logs.length - KEEP_LOGS))) fs.rmSync(path.join(logsDir, f));
      }
    } catch {
      /* logging must never crash the server */
    }
  };
}
