import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db/open.js';
import { insertPendingMeal, getMeal } from '../src/meals/repo.js';
import { enqueueJob, resetRunningJobs } from '../src/jobs/repo.js';
import { processNextJob } from '../src/jobs/worker.js';
import { OllamaUnavailableError, createOllamaClient, type OllamaClient } from '../src/ai/ollama.js';

const NOW = new Date('2026-12-12T12:00:00Z');

function setup() {
  const db = openDb(':memory:');
  const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cos-up-'));
  return { db, uploadsDir };
}

let n = 0;
function addMeal(db: any, o: { image_path?: string | null; note?: string } = {}) {
  const id = insertPendingMeal(db, {
    client_id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, date_str: '2026-12-12',
    logged_at: '2026-12-12T13:00:00+01:00', meal_type: 'lunch', entry_mode: o.image_path ? 'photo' : 'text',
    image_path: o.image_path ?? null, user_note: o.note ?? '150g chicken',
  });
  enqueueJob(db, id, 'meal', NOW);
  return id;
}

const goodItem = (o: object = {}) => ({
  name: 'chicken breast', display_label: 'Chicken breast (150g)', state: 'cooked', grams: 150, source: 'user_note',
  calories: 300, protein_g: 46, carbs_g: 0, fat_g: 13, ...o,
});
const goodResponse = (items: object[] = [goodItem(), goodItem({ name: 'rice', calories: 200, protein_g: 4, carbs_g: 45, fat_g: 0.4, source: 'ai_visual_estimate' })]) =>
  JSON.stringify({ food_summary: 'Chicken and rice', confidence: 'high', items, totals: { calories: 9999, protein_g: 0, carbs_g: 0, fat_g: 0 } });

function fake(responses: (string | Error)[]) {
  const calls: any[] = [];
  const client: OllamaClient = {
    async chat(req) {
      calls.push(req);
      const r = responses.shift();
      if (r instanceof Error) throw r;
      if (r === undefined) throw new Error('no more responses');
      return r;
    },
    async ping() { return true; },
  };
  return { client, calls };
}

describe('processNextJob', () => {
  it('valid response makes meal ready with summed totals', async () => {
    const { db, uploadsDir } = setup();
    const id = addMeal(db);
    const { client } = fake([goodResponse()]);
    expect(await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW })).toBe('done');
    const m = getMeal(db, id)!;
    expect(m).toMatchObject({ status: 'ready', food_summary: 'Chicken and rice', ai_confidence: 'high', calories: 500, protein_g: 50 });
    expect(m.items[1].source).toBe('ai_visual_estimate');
    expect(db.sqlite.prepare('select status from jobs').get()).toEqual({ status: 'done' });
  });

  it('string numbers are coerced', async () => {
    const { db, uploadsDir } = setup();
    const id = addMeal(db);
    const { client } = fake([goodResponse([goodItem({ grams: '150', calories: '300' })])]);
    await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW });
    expect(getMeal(db, id)!.items[0]).toMatchObject({ grams: 150, calories: 300 });
  });

  it('applies the Atwater fix to model items', async () => {
    const { db, uploadsDir } = setup();
    const id = addMeal(db);
    const { client } = fake([goodResponse([goodItem({ calories: 900, protein_g: 10, carbs_g: 10, fat_g: 10 })])]);
    await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW });
    expect(getMeal(db, id)!.calories).toBe(170);
  });

  it('invalid json twice marks meal failed with error', async () => {
    const { db, uploadsDir } = setup();
    const id = addMeal(db);
    const { client, calls } = fake(['not json', '{"items": "nope"}']);
    expect(await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW })).toBe('failed');
    expect(calls).toHaveLength(2);
    const m = getMeal(db, id)!;
    expect(m.status).toBe('failed');
    expect(m.error).toBeTruthy();
    expect(m.calories).toBe(0);
    expect((db.sqlite.prepare('select status, last_error from jobs').get() as any).status).toBe('failed');
  });

  it('invalid then valid succeeds', async () => {
    const { db, uploadsDir } = setup();
    const id = addMeal(db);
    const { client, calls } = fake(['garbage', goodResponse()]);
    expect(await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW })).toBe('done');
    expect(calls).toHaveLength(2);
    expect(getMeal(db, id)!.status).toBe('ready');
  });

  it('negative grams or empty items count as invalid', async () => {
    const { db, uploadsDir } = setup();
    const id = addMeal(db);
    const { client } = fake([goodResponse([goodItem({ grams: -10 })]), goodResponse([])]);
    expect(await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW })).toBe('failed');
    expect(getMeal(db, id)!.status).toBe('failed');
  });

  it('ollama unavailable defers job with backoff', async () => {
    const { db, uploadsDir } = setup();
    const id = addMeal(db);
    const { client } = fake([new OllamaUnavailableError('down')]);
    expect(await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW })).toBe('deferred');
    const job: any = db.sqlite.prepare('select * from jobs').get();
    expect(job.status).toBe('queued');
    expect(job.not_before).toBe(new Date(NOW.getTime() + 30_000).toISOString());
    expect(getMeal(db, id)!.status).toBe('analyzing');
    const early = new Date(NOW.getTime() + 10_000);
    expect(await processNextJob({ db, ollama: client, uploadsDir, now: () => early })).toBe('idle');
  });

  it('backoff doubles and caps at 300 s', async () => {
    const { db, uploadsDir } = setup();
    addMeal(db);
    const { client } = fake(Array.from({ length: 6 }, () => new OllamaUnavailableError('down')));
    let t = NOW;
    const gaps: number[] = [];
    for (let i = 0; i < 6; i++) {
      await processNextJob({ db, ollama: client, uploadsDir, now: () => t });
      const nb = new Date((db.sqlite.prepare('select not_before from jobs').get() as any).not_before);
      gaps.push((nb.getTime() - t.getTime()) / 1000);
      t = nb;
    }
    expect(gaps).toEqual([30, 60, 120, 240, 300, 300]);
  });

  it('resetRunningJobs requeues running jobs at startup', () => {
    const { db } = setup();
    addMeal(db);
    db.sqlite.prepare("update jobs set status='running'").run();
    resetRunningJobs(db);
    expect(db.sqlite.prepare('select status from jobs').get()).toEqual({ status: 'queued' });
  });

  it('jobs processed oldest first, one at a time', async () => {
    const { db, uploadsDir } = setup();
    addMeal(db, { note: 'first meal' });
    addMeal(db, { note: 'second meal' });
    const { client, calls } = fake([goodResponse(), goodResponse()]);
    await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW });
    expect(calls).toHaveLength(1);
    await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW });
    expect(calls[0].prompt).toContain('first meal');
    expect(calls[1].prompt).toContain('second meal');
  });

  it('sends the photo as base64 and the model from settings', async () => {
    const { db, uploadsDir } = setup();
    fs.mkdirSync(path.join(uploadsDir, '2026-12-12'));
    fs.writeFileSync(path.join(uploadsDir, '2026-12-12/a.jpg'), Buffer.from([1, 2, 3]));
    addMeal(db, { image_path: '2026-12-12/a.jpg' });
    const { client, calls } = fake([goodResponse()]);
    await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW });
    expect(calls[0]).toMatchObject({ model: 'qwen2.5vl:7b', imageBase64: 'AQID' });
  });

  it('meal deleted while queued is skipped', async () => {
    const { db, uploadsDir } = setup();
    const id = addMeal(db);
    db.sqlite.pragma('foreign_keys = OFF');
    db.sqlite.prepare('delete from meal_logs where id=?').run(id);
    const { client, calls } = fake([]);
    expect(await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW })).toBe('failed');
    expect(calls).toHaveLength(0);
  });
});

describe('createOllamaClient', () => {
  it('sends temperature 0.1, keep_alive 10m, stream false, images array', async () => {
    let seen: any;
    const fetchImpl = (async (url: string, init: any) => {
      seen = { url, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ message: { content: '{"ok":1}' } }), { status: 200 });
    }) as any;
    const c = createOllamaClient('http://127.0.0.1:11434', fetchImpl);
    const out = await c.chat({ model: 'm', prompt: 'p', imageBase64: 'AQID', format: { type: 'object' } });
    expect(out).toBe('{"ok":1}');
    expect(seen.url).toBe('http://127.0.0.1:11434/api/chat');
    expect(seen.body).toMatchObject({
      model: 'm', stream: false, keep_alive: '10m', options: { temperature: 0.1 }, format: { type: 'object' },
      messages: [{ role: 'user', content: 'p', images: ['AQID'] }],
    });
  });

  it('connection refused becomes OllamaUnavailableError', async () => {
    const c = createOllamaClient('http://x', (async () => { throw new TypeError('fetch failed'); }) as any);
    await expect(c.chat({ model: 'm', prompt: 'p', format: {} })).rejects.toBeInstanceOf(OllamaUnavailableError);
    expect(await c.ping()).toBe(false);
  });

  it('missing model gives a helpful error', async () => {
    const c = createOllamaClient('http://x', (async () => new Response('{"error":"model \\"m\\" not found"}', { status: 404 })) as any);
    await expect(c.chat({ model: 'm', prompt: 'p', format: {} })).rejects.toThrow(/ollama pull m/);
  });
});

describe('unexpected worker errors', () => {
  it('an unreadable photo fails the meal instead of leaving it analyzing', async () => {
    const { db, uploadsDir } = setup();
    fs.mkdirSync(path.join(uploadsDir, '2026-12-12', 'locked.jpg'), { recursive: true }); // a directory: readFileSync throws EISDIR
    const id = addMeal(db, { image_path: '2026-12-12/locked.jpg' });
    const { client } = fake([goodResponse()]);
    expect(await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW })).toBe('failed');
    expect(getMeal(db, id)!.status).toBe('failed');
    expect((db.sqlite.prepare('select status from jobs').get() as any).status).toBe('failed');
  });
});

describe('worker with USDA data', () => {
  it('meal ends ready with db-sourced items when USDA data is seeded', async () => {
    const { db, uploadsDir } = setup();
    const { loadUsdaFoods, seedNutrition } = await import('../src/nutrition/usda.js');
    const { FIXTURE } = await import('./helpers.js');
    seedNutrition(db, loadUsdaFoods(FIXTURE));
    const id = addMeal(db);
    const analysis = goodResponse([goodItem({ name: 'chicken breast', grams: 180 })]);
    const { client, calls } = fake([analysis, JSON.stringify({ choices: [{ item: 1, candidate: 1 }] })]);
    expect(await processNextJob({ db, ollama: client, uploadsDir, now: () => NOW })).toBe('done');
    expect(calls).toHaveLength(2);
    expect(getMeal(db, id)!).toMatchObject({ status: 'ready', calories: 297 });
    expect(getMeal(db, id)!.items[0].source).toBe('db');
  });
});

describe('meal prompt', () => {
  it('says grams are a weight, never a count', async () => {
    const { mealPrompt } = await import('../src/ai/prompts.js');
    expect(mealPrompt('2 eggs', 'breakfast', true)).toMatch(/weight in grams, never a count/i);
  });
});

describe('meal prompt state rule', () => {
  it('tells the model fresh fruit, dairy and drinks are raw, not cooked', async () => {
    const { mealPrompt } = await import('../src/ai/prompts.js');
    expect(mealPrompt('banana', 'snack', true)).toMatch(/fresh fruit[^.]*"raw"/i);
  });
});
