import { describe, it, expect } from 'vitest';
import type { OllamaClient } from '../src/ai/ollama.js';
import { OllamaUnavailableError } from '../src/ai/ollama.js';
import { parseLabel } from '../src/ai/label.js';
import { shortlist } from '../src/nutrition/match.js';
import { JPEG, makeApp } from './helpers.js';

const P100 = { kcal: 61, protein_g: 11, carbs_g: 4, fat_g: 0.2 };
const POT = { kcal: 122, protein_g: 22, carbs_g: 8, fat_g: 0.4 };
const LABEL = { is_label: true, name: 'Skyr natural', brand: 'Nordic Dairy', serving_g: 200, per_100g: P100, per_serving: POT };
const fake = (reply: unknown): OllamaClient => ({
  async chat() { if (reply instanceof Error) throw reply; return JSON.stringify(reply); },
  async ping() { return true; },
});
const scan = (app: any, withImage = true) => {
  const f = new FormData();
  if (withImage) f.append('image', new Blob([JPEG], { type: 'image/jpeg' }), 'label.jpg');
  return app.request('/api/foods/scan-label', { method: 'POST', body: f });
};
const json = (app: any, method: string, url: string, body?: unknown) =>
  app.request(url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

describe('parseLabel', () => {
  it('keeps per-100 g values', () => {
    expect(parseLabel(JSON.stringify(LABEL))).toEqual({
      name: 'Skyr natural', brand: 'Nordic Dairy', default_serving_g: 200, kcal_per_100g: 61, protein_per_100g: 11, carbs_per_100g: 4, fat_per_100g: 0.2,
    });
  });
  it('converts per-serving values to per 100 g', () => {
    const r = parseLabel(JSON.stringify({ ...LABEL, per_100g: null }));
    expect(r).toMatchObject({ kcal_per_100g: 61, protein_per_100g: 11, carbs_per_100g: 4, fat_per_100g: 0.2, default_serving_g: 200 });
  });
  it('flags identical columns instead of guessing which was copied', () => {
    expect(parseLabel(JSON.stringify({ ...LABEL, per_100g: POT }))).toMatchObject({ kcal_per_100g: 122, warning: expect.stringMatching(/both columns/i) });
  });
  it('refuses a photo that is not a label', () => {
    expect(() => parseLabel(JSON.stringify({ ...LABEL, is_label: false }))).toThrow(/nutrition label/i);
  });
  it('refuses per-serving values without a serving size, and impossible values', () => {
    expect(() => parseLabel(JSON.stringify({ ...LABEL, per_100g: null, serving_g: null }))).toThrow();
    expect(() => parseLabel(JSON.stringify({ ...LABEL, per_100g: null, per_serving: null }))).toThrow();
    expect(() => parseLabel(JSON.stringify({ ...LABEL, per_100g: { ...P100, kcal: 2000 }, per_serving: null }))).toThrow();
    expect(() => parseLabel('not json')).toThrow();
  });
  it('defaults a missing serving size to 100 g and a blank brand to null', () => {
    expect(parseLabel(JSON.stringify({ ...LABEL, serving_g: null, brand: ' ' }))).toMatchObject({ default_serving_g: 100, brand: null });
  });
});

describe('POST /api/foods/scan-label', () => {
  it('returns a draft for review and saves nothing', async () => {
    const { app, db } = makeApp({ ollama: fake(LABEL) });
    const res = await scan(app);
    expect(res.status).toBe(200);
    expect((await res.json()).draft).toMatchObject({ name: 'Skyr natural', kcal_per_100g: 61 });
    expect((db.sqlite.prepare('select count(*) n from saved_foods').get() as any).n).toBe(0);
  });
  it('says so when the photo is not a label', async () => {
    const res = await scan(makeApp({ ollama: fake({ ...LABEL, is_label: false }) }).app);
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/nutrition label/i);
  });
  it('needs a photo', async () => {
    expect((await scan(makeApp({ ollama: fake(LABEL) }).app, false)).status).toBe(400);
  });
  it('reports an unreachable model', async () => {
    expect((await scan(makeApp({ ollama: fake(new OllamaUnavailableError('down')) }).app)).status).toBe(503);
  });
});

describe('saved foods', () => {
  const body = { name: 'Skyr natural', brand: 'Nordic Dairy', default_serving_g: 200, kcal_per_100g: 61, protein_per_100g: 11, carbs_per_100g: 4, fat_per_100g: 0.2 };
  it('can be saved, listed and deleted', async () => {
    const { app } = makeApp();
    const res = await json(app, 'POST', '/api/foods', body);
    expect(res.status).toBe(201);
    const { food } = await res.json();
    expect(food).toMatchObject({ ...body, id: expect.any(Number) });
    expect((await (await app.request('/api/foods/saved')).json()).foods).toHaveLength(1);
    expect((await json(app, 'DELETE', `/api/foods/saved/${food.id}`)).status).toBe(204);
    expect((await (await app.request('/api/foods/saved')).json()).foods).toHaveLength(0);
    expect((await json(app, 'DELETE', `/api/foods/saved/${food.id}`)).status).toBe(404);
  });
  it('rejects bad values', async () => {
    const { app } = makeApp();
    expect((await json(app, 'POST', '/api/foods', { ...body, name: '' })).status).toBe(400);
    expect((await json(app, 'POST', '/api/foods', { ...body, kcal_per_100g: -1 })).status).toBe(400);
  });
  it('are offered first when a meal item shares a word with them', async () => {
    const { app, db } = makeApp();
    await json(app, 'POST', '/api/foods', body);
    expect(shortlist(db, 'skyr', 'raw')[0]).toMatchObject({ food_ref: expect.stringMatching(/^saved:/), name: 'Skyr natural' });
  });
});
