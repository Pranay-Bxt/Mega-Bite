import fs from 'node:fs';
import path from 'node:path';

export function saveImage(uploadsDir: string, dateStr: string, clientId: string, bytes: Uint8Array): string {
  const rel = `${dateStr}/${clientId}.jpg`;
  fs.mkdirSync(path.join(uploadsDir, dateStr), { recursive: true });
  fs.writeFileSync(path.join(uploadsDir, rel), bytes);
  return rel;
}

/** Resolves a relative upload path, refusing anything that escapes uploadsDir. */
export function resolveUpload(uploadsDir: string, rel: string): string | null {
  const root = path.resolve(uploadsDir);
  const full = path.resolve(root, rel);
  return full.startsWith(root + path.sep) ? full : null;
}

export function deleteImage(uploadsDir: string, rel: string | null) {
  if (!rel) return;
  const full = resolveUpload(uploadsDir, rel);
  if (full) fs.rmSync(full, { force: true });
}
