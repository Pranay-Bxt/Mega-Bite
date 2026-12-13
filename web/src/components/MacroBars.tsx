import type { Totals } from '../api';

type Props = { totals: Totals; proteinGoal: number };

export function MacroBars({ totals, proteinGoal }: Props) {
  const pct = proteinGoal > 0 ? Math.min(100, (totals.protein_g / proteinGoal) * 100) : 0;
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
          <span className="font-medium">Protein</span>
          <span className="num text-muted">
            <span className="font-semibold text-ink">{Math.round(totals.protein_g)}</span> / {proteinGoal} g
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-track" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label="Protein goal">
          <div className="bar-fill h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--accent)', boxShadow: '0 0 10px var(--accent-glow)' }} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-[13px]">
        <Stat label="Carbs" value={totals.carbs_g} />
        <Stat label="Fat" value={totals.fat_g} />
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline justify-between rounded-2xl bg-track px-3 py-2">
      <span className="text-muted">{label}</span>
      <span className="num font-semibold">{Math.round(value)} g</span>
    </div>
  );
}
