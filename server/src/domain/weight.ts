export const EMA_ALPHA = 0.25; // 2 / (7 + 1)

export type WeighIn = { date_str: string; weight_kg: number };

export function emaSeries(entries: WeighIn[]): (WeighIn & { ema_kg: number })[] {
  const sorted = [...entries].sort((a, b) => a.date_str.localeCompare(b.date_str));
  let ema: number | null = null;
  return sorted.map((e) => {
    ema = ema === null ? e.weight_kg : ema + EMA_ALPHA * (e.weight_kg - ema);
    return { ...e, ema_kg: ema };
  });
}
