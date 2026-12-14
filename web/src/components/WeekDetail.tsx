import { BookOpen, Dumbbell, Footprints, Utensils, Volleyball } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSettings, type ActivityType, type WeekDay } from '../api';
import { kcalCell, kcalLine, learnCell, learnLine, trainLine } from '../lib/weekdetail';
import { kcalPct, kcalTone, learnPct, learnTone, trainPct, trainTone, type Tone, type ToneCtx } from '../lib/weektone';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dowOf = (d: string) => DOW[new Date(`${d}T12:00:00Z`).getUTCDay()];

function ActIcon({ t, size = 13 }: { t: ActivityType; size?: number }) {
  if (t === 'gym') return <Dumbbell size={size} strokeWidth={2} />;
  if (t === 'football') return <Volleyball size={size} strokeWidth={2} />;
  return <Footprints size={size} strokeWidth={2} />;
}

/** One value inside a day's box, outlined green / orange / red by how that goal went. */
function Cell({ tone, label, children }: { tone: Tone; label: string; children: ReactNode }) {
  return (
    <span className={`wk-cell wk-${tone}`} title={label} aria-label={label}>
      <span className="num truncate">{children}</span>
    </span>
  );
}

const SERIES = [
  { key: 'kcal', name: 'Calories', color: 'var(--line-kcal)' },
  { key: 'learn', name: 'Learning', color: 'var(--line-learn)' },
  { key: 'train', name: 'Training', color: 'var(--line-train)' },
] as const;

/**
 * The last 7 days in one box: each day's date with its calorie deficit, learning
 * time and training underneath, outlined by how each went. Below, one line per goal
 * shows how much of it was met each day (100% = the day's goal).
 */
export function WeekDetail({ days, today, compact = false }: { days: WeekDay[]; today: string; compact?: boolean }) {
  const s = useSettings().data;
  const [picked, setPicked] = useState(today);
  if (!days.length) return null;
  const ctx: ToneCtx = { mode: s?.goalMode ?? 'cut', target: s?.targetDeficitKcal ?? 500, usualMinutes: s?.gymMinutes ?? 60, today };
  const sel = days.find((d) => d.date === picked) ?? days[days.length - 1];
  const pcts = days.map((d) => ({ kcal: kcalPct(d, ctx), learn: learnPct(d), train: trainPct(d, ctx) }));
  const selPct = pcts[days.indexOf(sel)];

  return (
    <div className="wk">
      <div className="wk-grid">
        <span className="wk-keys" aria-hidden>
          <Utensils size={12} strokeWidth={1.75} />
          <BookOpen size={12} strokeWidth={1.75} />
          <Dumbbell size={12} strokeWidth={1.75} />
        </span>
        {days.map((d) => {
          const on = !compact && d.date === sel.date;
          const Tag = compact ? 'div' : 'button';
          return (
            <Tag
              key={d.date}
              {...(compact ? {} : { type: 'button' as const, onClick: () => setPicked(d.date), 'aria-pressed': on })}
              className={`wk-day ${d.date === today ? 'wk-today' : ''} ${on ? 'wk-day-on' : ''}`}
              aria-label={`${dowOf(d.date)} ${Number(d.date.slice(8))}`}
            >
              <span className="text-[10.5px] leading-none text-muted">{dowOf(d.date)}</span>
              <span className="num mt-0.5 text-[15px] font-semibold leading-tight">{Number(d.date.slice(8))}</span>
              <span className="mt-1.5 flex w-full flex-col gap-1">
                <Cell tone={kcalTone(d, ctx)} label={kcalLine(d.nutrition)}>{kcalCell(d.nutrition)}</Cell>
                <Cell tone={learnTone(d, ctx)} label={learnLine(d.learning)}>{learnCell(d.learning)}</Cell>
                <Cell tone={trainTone(d, ctx)} label={trainLine(d.training)}>
                  {d.training.types[0] ? <span className="inline-flex"><ActIcon t={d.training.types[0]} /></span> : '—'}
                </Cell>
              </span>
            </Tag>
          );
        })}

        <GoalLines pcts={pcts} selIndex={compact ? -1 : days.indexOf(sel)} onPick={compact ? undefined : (i) => setPicked(days[i].date)} compact={compact} />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-5 text-[11.5px] text-muted">
        {!compact && <span className="font-medium text-ink">{dowOf(sel.date)} {Number(sel.date.slice(8))}</span>}
        {SERIES.map((x) => {
          const v = compact ? null : selPct[x.key];
          return (
            <span key={x.key} className="inline-flex items-center gap-1.5">
              <span className="inline-block h-[2px] w-3 rounded-full" style={{ background: x.color }} aria-hidden />
              {x.name}
              {!compact && <span className="num text-ink">{v === null ? '—' : `${v}%`}</span>}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Three lines, one per goal, as % of that day's goal; the dashed line is 100%. */
function GoalLines({ pcts, selIndex, onPick, compact }: {
  pcts: { kcal: number | null; learn: number; train: number }[];
  selIndex: number; onPick?: (i: number) => void; compact: boolean;
}) {
  const W = 700, H = compact ? 70 : 100, MAX = 150, PAD = 7;
  const n = pcts.length;
  const x = (i: number) => ((i + 0.5) / n) * W;
  const y = (v: number) => PAD + (1 - v / MAX) * (H - 2 * PAD);
  const path = (vals: (number | null)[]) => {
    let d = '', pen = false;
    vals.forEach((v, i) => {
      if (v === null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  const series = SERIES.map((sr) => ({ ...sr, vals: pcts.map((p) => p[sr.key]) }));
  const summary = series.map((sr) => `${sr.name}: ${sr.vals.map((v) => (v === null ? 'none' : `${v}%`)).join(', ')}`).join('. ');

  return (
    <div className="wk-chart">
      <svg
        viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={H}
        role="img" aria-label={`Share of each daily goal met, oldest day first. ${summary}`}
        onPointerMove={onPick ? (e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          onPick(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n))));
        } : undefined}
      >
        <line x1={0} x2={W} y1={y(100)} y2={y(100)} stroke="var(--faint)" strokeWidth={1} strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
        {selIndex >= 0 && (
          <line x1={x(selIndex)} x2={x(selIndex)} y1={0} y2={H} stroke="var(--line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        )}
        {series.map((sr) => (
          <path key={sr.key} d={path(sr.vals)} fill="none" stroke={sr.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {/* Dots are HTML so they stay round while the line stretches to the width. */}
      {series.map((sr) => sr.vals.map((v, i) => v === null ? null : (
        <span key={`${sr.key}${i}`} className={`wk-dot ${i === selIndex ? 'wk-dot-on' : ''}`}
          style={{ left: `${((i + 0.5) / n) * 100}%`, top: y(v), background: sr.color }} aria-hidden />
      )))}
      <span className="wk-goal" style={{ top: y(100) }} aria-hidden>goal</span>
    </div>
  );
}
