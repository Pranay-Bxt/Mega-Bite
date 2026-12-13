import { useRef, useState } from 'react';
import type { WeightPoint } from '../api';
import { weightDomain, weightTicks } from '../lib/charts';

const W = 340, H0 = 170, L = 34, R = 10, T = 12, B = 24;
const short = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** Morning weigh-ins as faint dots, the 7-day trend (EMA) as the accent line. Tap or hover for values. */
export function WeightChart({ series, height = H0 }: { series: WeightPoint[]; height?: number }) {
  const H = height;
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [lo, hi] = weightDomain(series.flatMap((p) => [p.weight_kg, p.ema_kg]));
  const t0 = new Date(`${series[0].date_str}T12:00:00`).getTime();
  const t1 = new Date(`${series[series.length - 1].date_str}T12:00:00`).getTime();
  const x = (d: string) => L + (t1 === t0 ? (W - L - R) / 2 : ((new Date(`${d}T12:00:00`).getTime() - t0) / (t1 - t0)) * (W - L - R));
  const y = (kg: number) => T + ((hi - kg) / (hi - lo)) * (H - T - B);
  const ticks = weightTicks([lo, hi]);
  const trend = series.map((p, i) => `${i ? 'L' : 'M'}${x(p.date_str).toFixed(1)},${y(p.ema_kg).toFixed(1)}`).join(' ');
  const h = hover === null ? null : series[hover];

  const onMove = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    series.forEach((p, i) => { if (Math.abs(x(p.date_str) - px) < Math.abs(x(series[best].date_str) - px)) best = i; });
    setHover(best);
  };

  return (
    <div className="relative">
      <svg
        ref={svg} viewBox={`0 0 ${W} ${H}`} className="block w-full touch-pan-y select-none" role="img"
        aria-label={`Weight over ${series.length} weigh-ins, from ${series[0].weight_kg} to ${series[series.length - 1].weight_kg} kg`}
        onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--faint)" className="num">{t}</text>
          </g>
        ))}
        <text x={L} y={H - 6} fontSize="10" fill="var(--faint)">{short(series[0].date_str)}</text>
        <text x={W - R} y={H - 6} fontSize="10" fill="var(--faint)" textAnchor="end">{short(series[series.length - 1].date_str)}</text>
        {h && <line x1={x(h.date_str)} x2={x(h.date_str)} y1={T} y2={H - B} stroke="var(--faint)" strokeDasharray="3 3" />}
        {series.map((p) => <circle key={p.date_str} cx={x(p.date_str)} cy={y(p.weight_kg)} r={4} fill="var(--faint)" stroke="var(--paper)" strokeWidth={2} />)}
        <path d={trend} fill="none" stroke="var(--chart-hit)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {h && <circle cx={x(h.date_str)} cy={y(h.ema_kg)} r={5} fill="var(--chart-hit)" stroke="var(--paper)" strokeWidth={2} />}
      </svg>
      {h && (
        <div
          className="num pointer-events-none absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink px-2.5 py-1 text-[12px] font-medium text-paper"
          style={{ left: `${Math.min(85, Math.max(15, (x(h.date_str) / W) * 100))}%` }}
        >
          {short(h.date_str)} · {h.weight_kg.toFixed(1)} kg · trend {h.ema_kg.toFixed(1)}
        </div>
      )}
      <div className="mt-2 flex items-center gap-4 text-[12px] text-muted">
        <span className="flex items-center gap-1.5"><span className="inline-block size-2 rounded-full bg-faint" aria-hidden />Weigh-in</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-[2px] w-4 rounded-full" style={{ background: 'var(--chart-hit)' }} aria-hidden />7-day trend</span>
      </div>
    </div>
  );
}
