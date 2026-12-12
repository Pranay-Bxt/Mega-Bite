import type { Db } from '../db/open.js';

export type JobKind = 'meal' | 'label';
export type JobStatus = 'queued' | 'running' | 'done' | 'failed';
export type Job = {
  id: number; meal_id: number; kind: JobKind; status: JobStatus; attempts: number;
  last_error: string | null; not_before: string | null; created_at: string; updated_at: string;
};

const iso = (d: Date) => d.toISOString();

export function enqueueJob(db: Db, mealId: number, kind: JobKind = 'meal', now = new Date()): number {
  const r = db.sqlite
    .prepare("INSERT INTO jobs (meal_id, kind, status, created_at, updated_at) VALUES (?, ?, 'queued', ?, ?)")
    .run(mealId, kind, iso(now), iso(now));
  return Number(r.lastInsertRowid);
}

/** Atomically takes the oldest due queued job and marks it running (attempts + 1). */
export function claimNextJob(db: Db, now = new Date()): Job | null {
  return db.sqlite.transaction(() => {
    const job = db.sqlite
      .prepare("SELECT * FROM jobs WHERE status = 'queued' AND (not_before IS NULL OR not_before <= ?) ORDER BY id LIMIT 1")
      .get(iso(now)) as Job | undefined;
    if (!job) return null;
    db.sqlite.prepare("UPDATE jobs SET status='running', attempts=attempts+1, updated_at=? WHERE id=?").run(iso(now), job.id);
    return { ...job, status: 'running' as const, attempts: job.attempts + 1 };
  })();
}

export function completeJob(db: Db, id: number, now = new Date()) {
  db.sqlite.prepare("UPDATE jobs SET status='done', last_error=NULL, updated_at=? WHERE id=?").run(iso(now), id);
}

export function failJob(db: Db, id: number, error: string, now = new Date()) {
  db.sqlite.prepare("UPDATE jobs SET status='failed', last_error=?, updated_at=? WHERE id=?").run(error, iso(now), id);
}

export function requeueJob(db: Db, id: number, notBefore: string, error: string | null = null, now = new Date()) {
  db.sqlite
    .prepare("UPDATE jobs SET status='queued', not_before=?, last_error=?, updated_at=? WHERE id=?")
    .run(notBefore, error, iso(now), id);
}

/** Used at boot: anything left running by a crash goes back to the queue. */
export function resetRunningJobs(db: Db) {
  db.sqlite.prepare("UPDATE jobs SET status='queued' WHERE status='running'").run();
}

export function resetJobForRetry(db: Db, mealId: number, now = new Date()) {
  const r = db.sqlite
    .prepare("UPDATE jobs SET status='queued', attempts=0, last_error=NULL, not_before=NULL, updated_at=? WHERE meal_id=?")
    .run(iso(now), mealId);
  if (r.changes === 0) enqueueJob(db, mealId, 'meal', now);
}

export function pendingJobs(db: Db) {
  return db.sqlite
    .prepare("SELECT meal_id, status, attempts, last_error FROM jobs WHERE status IN ('queued','running') ORDER BY id")
    .all() as Pick<Job, 'meal_id' | 'status' | 'attempts' | 'last_error'>[];
}
