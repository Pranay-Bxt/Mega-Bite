import { BookOpen, Dumbbell, Footprints, Utensils, Volleyball, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useGrowth, useHome, useSettings, useWeek, useWeightSeries, type ActivityType } from '../api';
import { addDays } from '../lib/dates';
import { weekEnd } from '../lib/home';
import { sparkPath, weightLine } from '../lib/story';

const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const mins = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

function ActIcon({ t }: { t: ActivityType }) {
  if (t === 'gym') return <Dumbbell size={14} strokeWidth={2} />;
  if (t === 'football') return <Volleyball size={14} strokeWidth={2} />;
  return <Footprints size={14} strokeWidth={2} />;
}

/**
 * One phone screen made for an Instagram story: the challenge, today's three checks,
 * growth goals, weight trend and this week's training. No tab bar; the close button
 * fades out after a moment so it stays out of the screenshot (tap anywhere to bring it back).
 */
export function StoryView({ today, open, onClose }: { today: string; open: boolean; onClose: () => void }) {
  const home = useHome(today);
  const growth = useGrowth(today);
  const week = useWeek(weekEnd(today));
  const weights = useWeightSeries(30);
  const { data: settings } = useSettings();
  const [chrome, setChrome] = useState(true);

  useEffect(() => {
    if (!open) return;
    setChrome(true);
    const t = setTimeout(() => setChrome(false), 2200);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', esc);
    return () => { clearTimeout(t); removeEventListener('keydown', esc); };
  }, [open, onClose]);

  if (!open) return null;
  const c = home.data?.challenge ?? null;
  const t = home.data?.today;
  const goals = (growth.data?.goals ?? []).filter((g) => !g.done).slice(0, 3);
  const w = weights.data ?? [];
  const line = weightLine(w);
  const showWeight = settings && !settings.hideWeightHome && line;
  const days = week.data?.days ?? [];
  const trained = days.filter((d) => d.workout_types.length).length;
  const mon = addDays(weekEnd(today), -6);
  const cells = c ? Array.from({ length: c.days }, (_, i) => c.grid[i] ?? null) : [];
  const date = new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return createPortal(
    <div className="story" role="dialog" aria-modal="true" aria-label="Story view" onClick={() => setChrome(true)}>
      <div className="story-inner">
        <header className="flex items-start justify-between">
          <div>
            <p className="text-[13px] font-medium text-muted">{date}</p>
            <p className="text-[13px] font-semibold tracking-tight text-faint">Mega-Bite</p>
          </div>
          <button
            className={`story-close ${chrome ? '' : 'story-close-hidden'}`}
            onClick={(e) => { e.stopPropagation(); onClose(); }}
            aria-label="Close story view"
          >
            <X size={18} strokeWidth={1.75} />
          </button>
        </header>

        <section aria-label="Challenge">
          {c ? (
            <>
              <h1 className="display story-day">
                {c.status === 'upcoming' ? 'Starting soon' : c.status === 'done' ? `${c.days} days done` : <>Day {c.day}<span className="text-muted"> of {c.days}</span></>}
              </h1>
              <p className="mt-1 text-[14px] text-muted"><span className="num font-semibold text-ink">{c.full_days}</span> full day{c.full_days === 1 ? '' : 's'} with all 3 checks green</p>
              <div className="story-grid mt-3">
                {cells.map((d, i) => (
                  <span key={i} className={`aspect-square rounded-[5px] ${d ? '' : 'border border-line'} ${d?.date === today ? 'ring-1 ring-[var(--ink)]/50' : ''}`}
                    style={d ? { background: d.greens ? 'var(--chart-hit)' : 'var(--track)', opacity: d.greens ? [0, 0.4, 0.7, 1][d.greens] : 1 } : undefined}
                    aria-label={d ? `Day ${i + 1}: ${d.greens} of 3` : `Day ${i + 1}: to come`} role="img" />
                ))}
              </div>
            </>
          ) : (
            <h1 className="display story-day">My progress</h1>
          )}
        </section>

        {t && (
          <section className="story-checks" aria-label="Today">
            {[
              { icon: <Utensils size={18} strokeWidth={1.75} />, label: 'Nutrition', done: t.nutrition.status === 'green', value: t.nutrition.status === 'none' ? '—' : `${t.nutrition.kcal.toLocaleString()} kcal` },
              { icon: <Dumbbell size={18} strokeWidth={1.75} />, label: 'Training', done: t.training.done, value: t.training.done ? t.training.types.map((x) => x[0].toUpperCase() + x.slice(1)).join(' + ') : 'Rest' },
              { icon: <BookOpen size={18} strokeWidth={1.75} />, label: 'Upskilling', done: t.upskilling.done, value: mins(t.upskilling.minutes) },
            ].map((k) => (
              <div key={k.label} className={`glass story-check ${k.done ? 'story-check-on' : ''}`}>
                <span className="grid size-8 place-items-center rounded-full" style={{ background: k.done ? 'var(--chart-hit)' : 'var(--track)', color: k.done ? 'var(--paper)' : 'var(--muted)' }} aria-hidden>{k.icon}</span>
                <span className="mt-2 block text-[12px] text-muted">{k.label} <span className="sr-only">{k.done ? 'done' : 'not done'}</span></span>
                <span className="num block truncate text-[14px] font-semibold">{k.value}</span>
              </div>
            ))}
          </section>
        )}

        {goals.length > 0 && (
          <section className="glass card story-card" aria-label="Growth">
            <ul className="space-y-2.5">
              {goals.map((g) => (
                <li key={g.id}>
                  <div className="mb-1 flex items-baseline justify-between gap-3 text-[14px]">
                    <span className="min-w-0 truncate font-semibold">{g.name}</span>
                    <span className="num shrink-0 text-muted"><span className="font-semibold text-ink">{g.pct}%</span> · {g.hours_left} h to go</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-track" role="progressbar" aria-label={`${g.name} progress`} aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full" style={{ width: `${g.pct}%`, background: 'linear-gradient(90deg, var(--accent), var(--accent-2))' }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="story-row">
          {showWeight && (
            <section className="glass card story-card min-w-0 flex-1" aria-label="Weight">
              <p className="text-[12px] text-muted">Weight, 30 days</p>
              <p className="num text-[18px] font-semibold leading-tight">{line.change}</p>
              <svg viewBox="0 0 120 34" className="mt-1 block h-[34px] w-full" aria-hidden preserveAspectRatio="none">
                <path d={sparkPath(w.map((p) => p.ema_kg), 120, 30)} transform="translate(0 2)" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </svg>
              <p className="num text-[12px] text-muted">{line.from} → {line.to} kg</p>
            </section>
          )}
          <section className="glass card story-card min-w-0 flex-1" aria-label="Training this week">
            <p className="text-[12px] text-muted">This week</p>
            <p className="num text-[18px] font-semibold leading-tight">{trained} session{trained === 1 ? '' : 's'}</p>
            <div className="mt-2 grid grid-cols-7 gap-1 text-center">
              {Array.from({ length: 7 }, (_, i) => {
                const date = addDays(mon, i);
                const d = days.find((x) => x.date === date);
                const types = d?.workout_types ?? [];
                return (
                  <div key={date} className="flex flex-col items-center gap-1">
                    <span className="text-[10px] text-faint" aria-hidden>{DOW[i]}</span>
                    <span className={`grid size-6 place-items-center rounded-full ${date === today ? 'ring-1 ring-[var(--ink)]/40' : ''}`}
                      style={types.length ? { background: 'color-mix(in oklab, var(--chart-hit) 25%, transparent)', color: 'var(--chart-hit)' } : { opacity: date > today ? 0.35 : 1 }}
                      aria-label={`${date}: ${types.length ? types.join(' and ') : 'rest'}`} role="img">
                      {types[0] ? <ActIcon t={types[0]} /> : <span className="size-1 rounded-full bg-faint" />}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}
