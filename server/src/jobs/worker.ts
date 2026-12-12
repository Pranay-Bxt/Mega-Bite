import fs from 'node:fs';
import type { Db } from '../db/open.js';
import { getSettings } from '../db/settings.js';
import type { MealItem } from '../domain/nutrition.js';
import { groundItems } from '../nutrition/ground.js';
import { OllamaUnavailableError, type OllamaClient } from '../ai/ollama.js';
import { MEAL_FORMAT, mealPrompt } from '../ai/prompts.js';
import { parseMealAnalysis, type MealAnalysis } from '../ai/schemas.js';
import { getMeal, setMealFailed, setMealReady } from '../meals/repo.js';
import { resolveUpload } from '../storage/images.js';
import { claimNextJob, completeJob, failJob, requeueJob, resetRunningJobs, type Job } from './repo.js';

export type WorkerDeps = { db: Db; ollama: OllamaClient; uploadsDir: string; now?: () => Date; log?: (msg: string) => void };
export type WorkResult = 'idle' | 'done' | 'failed' | 'deferred';

export const backoffSeconds = (attempts: number) => Math.min(300, 30 * 2 ** Math.max(0, attempts - 1));

export async function processNextJob(deps: WorkerDeps): Promise<WorkResult> {
  const now = deps.now ?? (() => new Date());
  const { db } = deps;
  const job = claimNextJob(db, now());
  if (!job) return 'idle';

  try {
    return await runJob(deps, job, now);
  } catch (e: any) {
    // Anything unexpected (file lock, disk error…) must not strand the meal in 'analyzing'.
    const msg = `Unexpected error: ${e?.message ?? e}`;
    deps.log?.(`job ${job.id} crashed: ${e?.stack ?? e}`);
    try {
      setMealFailed(db, job.meal_id, msg);
      failJob(db, job.id, msg, now());
    } catch {
      /* database itself is failing; the job stays 'running' and is requeued at next boot */
    }
    return 'failed';
  }
}

async function runJob(deps: WorkerDeps, job: Job, now: () => Date): Promise<WorkResult> {
  const { db } = deps;
  const meal = getMeal(db, job.meal_id);
  if (!meal || job.kind !== 'meal') {
    failJob(db, job.id, meal ? `unsupported job kind ${job.kind}` : 'meal no longer exists', now());
    return 'failed';
  }

  const model = getSettings(db).ollamaModel;
  let imageBase64: string | undefined;
  if (meal.image_path) {
    const file = resolveUpload(deps.uploadsDir, meal.image_path);
    if (!file || !fs.existsSync(file)) {
      setMealFailed(db, meal.id, 'Photo file is missing');
      failJob(db, job.id, 'photo missing', now());
      return 'failed';
    }
    imageBase64 = fs.readFileSync(file).toString('base64');
  }
  const prompt = mealPrompt(meal.user_note, meal.meal_type, !meal.image_path);

  let analysis: MealAnalysis | null = null;
  let lastError = '';
  try {
    for (let attempt = 0; attempt < 2 && !analysis; attempt++) {
      try {
        analysis = parseMealAnalysis(await deps.ollama.chat({ model, prompt, imageBase64, format: MEAL_FORMAT }));
      } catch (e: any) {
        if (e instanceof OllamaUnavailableError) throw e;
        lastError = e?.message ?? String(e);
        deps.log?.(`meal ${meal.id} attempt ${attempt + 1} failed: ${lastError}`);
      }
    }
  } catch (e: any) {
    const notBefore = new Date(now().getTime() + backoffSeconds(job.attempts) * 1000).toISOString();
    requeueJob(db, job.id, notBefore, e.message, now());
    deps.log?.(`ollama unavailable, meal ${meal.id} deferred until ${notBefore}`);
    return 'deferred';
  }

  if (!analysis) {
    setMealFailed(db, meal.id, lastError);
    failJob(db, job.id, lastError, now());
    return 'failed';
  }

  const items: MealItem[] = await groundItems(
    { db, ollama: deps.ollama, model, log: deps.log },
    analysis.items.map((i) => ({ ...i, display_label: i.display_label || i.name })),
  );
  setMealReady(db, meal.id, { food_summary: analysis.food_summary, ai_confidence: analysis.confidence, items });
  completeJob(db, job.id, now());
  deps.log?.(`meal ${meal.id} analyzed: ${analysis.food_summary}`);
  return 'done';
}

export function startWorker(deps: WorkerDeps, idleMs = 2000): { stop(): void } {
  resetRunningJobs(deps.db);
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const tick = async () => {
    if (stopped) return;
    let result: WorkResult = 'idle';
    try {
      result = await processNextJob(deps);
    } catch (e: any) {
      deps.log?.(`worker error: ${e?.stack ?? e}`);
    }
    if (!stopped) timer = setTimeout(tick, result === 'done' || result === 'failed' ? 0 : idleMs);
  };
  void tick();
  return {
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
    },
  };
}
