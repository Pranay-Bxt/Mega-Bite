import type { OllamaClient } from '../ai/ollama.js';
import type { FoodRef } from './match.js';

export type PickItem = { name: string; display_label: string; state: string; candidates: FoodRef[] };

export const PICK_FORMAT = {
  type: 'object',
  required: ['choices'],
  properties: {
    choices: {
      type: 'array',
      items: {
        type: 'object',
        required: ['item', 'candidate'],
        properties: { item: { type: 'integer' }, candidate: { type: ['integer', 'null'] } },
      },
    },
  },
};

export function pickPrompt(items: PickItem[]): string {
  const blocks = items.map((it, i) => [
    `Item ${i + 1}: ${it.display_label} [${it.name}, ${it.state}]`,
    ...it.candidates.map((c, j) => `  ${j + 1}. ${c.name} (${Math.round(c.kcal)} kcal/100 g)`),
  ].join('\n'));
  return [
    'You match foods from a meal to entries in the USDA nutrition database.',
    'For each item, choose the candidate number that best describes that food as eaten (same food, same part, same cooking state).',
    'Prefer plain, home-style preparations (roasted, boiled, steamed, regular) over restaurant, branded or processed ones unless the item says otherwise.',
    'Oils, fats, sauces, drinks and packaged foods have no cooking state: match them by food alone.',
    'Choose null only if no candidate is the same food.',
    'Output ONLY JSON: {"choices":[{"item":<item number>,"candidate":<candidate number or null>}]}',
    '',
    ...blocks,
  ].join('\n');
}

/** Returns, per item, the chosen candidate index (0-based) or null. Throws on transport or JSON failure. */
export async function pickFoods(ollama: OllamaClient, model: string, items: PickItem[]): Promise<(number | null)[]> {
  const raw = await ollama.chat({ model, prompt: pickPrompt(items), format: PICK_FORMAT, temperature: 0 });
  const parsed: any = JSON.parse(raw);
  const result: (number | null)[] = items.map(() => null);
  for (const c of Array.isArray(parsed?.choices) ? parsed.choices : []) {
    const i = c?.item, k = c?.candidate;
    if (!Number.isInteger(i) || i < 1 || i > items.length) continue;
    result[i - 1] = Number.isInteger(k) && k >= 1 && k <= items[i - 1].candidates.length ? k - 1 : null;
  }
  return result;
}
