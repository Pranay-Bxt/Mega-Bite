import { describe, it, expect } from 'vitest';
import type { OllamaClient, ChatRequest } from '../src/ai/ollama.js';
import { PICK_FORMAT, pickFoods, pickPrompt, type PickItem } from '../src/nutrition/pick.js';

const cand = (name: string, kcal: number) => ({ food_ref: `fdc:${kcal}`, name, kcal, protein: 1, carbs: 1, fat: 1 });
const items: PickItem[] = [
  { name: 'chicken breast', display_label: 'Chicken breast (180g)', state: 'cooked',
    candidates: [cand('Chicken, broilers or fryers, breast, meat only, cooked, roasted', 165), cand('Chicken, breast, meat and skin, cooked, roasted', 197)] },
  { name: 'cooked rice', display_label: 'Rice (150g)', state: 'cooked', candidates: [cand('Rice, white, long-grain, regular, enriched, cooked', 130)] },
];

function fake(content: string) {
  const calls: ChatRequest[] = [];
  const client: OllamaClient = { async chat(req) { calls.push(req); return content; }, async ping() { return true; } };
  return { client, calls };
}

describe('pickFoods', () => {
  it('maps 1-based choices to indexes', async () => {
    const { client } = fake(JSON.stringify({ choices: [{ item: 1, candidate: 2 }, { item: 2, candidate: null }] }));
    expect(await pickFoods(client, 'm', items)).toEqual([1, null]);
  });

  it('out-of-range or non-integer choices become null', async () => {
    for (const bad of [9, 0, 1.5, '2', -1]) {
      const { client } = fake(JSON.stringify({ choices: [{ item: 1, candidate: bad }, { item: 2, candidate: 1 }] }));
      expect(await pickFoods(client, 'm', items), String(bad)).toEqual([null, 0]);
    }
  });

  it('missing items default to null', async () => {
    const { client } = fake(JSON.stringify({ choices: [{ item: 2, candidate: 1 }] }));
    expect(await pickFoods(client, 'm', items)).toEqual([null, 0]);
  });

  it('throws on non-JSON so the caller can fall back', async () => {
    const { client } = fake('sorry');
    await expect(pickFoods(client, 'm', items)).rejects.toThrow();
  });

  it('sends temperature 0 and the PICK_FORMAT schema', async () => {
    const { client, calls } = fake(JSON.stringify({ choices: [] }));
    await pickFoods(client, 'qwen2.5vl:7b', items);
    expect(calls[0]).toMatchObject({ model: 'qwen2.5vl:7b', temperature: 0, format: PICK_FORMAT });
    expect(calls[0].imageBase64).toBeUndefined();
  });
});

describe('pickPrompt', () => {
  it('tells the model that oils and drinks have no cooking state', () => {
    expect(pickPrompt(items)).toMatch(/oils[^.]*no cooking state/i);
  });

  it('lists numbered candidates with kcal per 100 g', () => {
    const p = pickPrompt(items);
    expect(p).toContain('Item 1: Chicken breast (180g) [chicken breast, cooked]');
    expect(p).toContain('  1. Chicken, broilers or fryers, breast, meat only, cooked, roasted (165 kcal/100 g)');
    expect(p).toContain('  2. Chicken, breast, meat and skin, cooked, roasted (197 kcal/100 g)');
  });
});
