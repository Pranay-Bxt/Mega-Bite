import { useState } from 'react';
import type { DayBrief } from '../api';
import { weekdayLetter } from '../lib/charts';

const H = 132; // plot height in px
const fmt = (n: number) => n.toLocaleString();
const longDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** Seven thin calorie bars; the faint tick is that day's allowance. Tap a bar for its numbers. */
export function WeekBars({ days, today }: { days: DayBrief[]; today: string }) {
  const lastLogged = [...days].reverse().find((d) => d.status !== 'none')?.date ?? days[days.length - 1]?.date;
  const [sel, setSel] = useState<string | undefined>(lastLogged);
  const max = Math.max(1, ...days.map((d) => Math.max(d.calories, d.allowance))) * 1.08;
  const s = days.find((d) => d.date === sel);

  return (
    <div>
      <div className="relative flex items-end justify-between gap-0.5" style={{ height: H + 28 }} role="group" aria-label="Calories each day this week">
        {days.map((d) => {
          const on = d.date === sel;
          const h = d.status === 'none' ? 0 : Math.max(4, (d.calories / max) * H);
          const open = d.date === today; // still being eaten: neutral until the day is over
          const color = open ? 'var(--faint)' : d.status === 'miss' ? 'var(--chart-miss)' : 'var(--chart-hit)';
          return (
            <button
              key={d.date}
              className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-[14px] outline-offset-2"
              onClick={() => setSel(d.date)}
              aria-pressed={on}
              aria-label={`${longDay(d.date)}: ${d.status === 'none' ? 'no meals logged' : `${fmt(d.calories)} of ${fmt(d.allowance)} kcal, ${open ? 'today so far' : d.status === 'hit' ? 'on target' : 'off target'}`}`}
            >
              {on && d.status !== 'none' && (
                <span className="num absolute z-10 whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold text-paper" style={{ bottom: h + 30 }}>
                  {fmt(d.calories)}
                </span>
              )}
              <span className="absolute left-1/2 h-[2px] w-6 -translate-x-1/2 rounded-full bg-faint/60" style={{ bottom: 22 + (d.allowance / max) * H }} aria-hidden />
              <span
                className="w-[12px] rounded-t-[4px] transition-opacity duration-200"
                style={{
                  height: h || 3, background: d.status === 'none' ? 'var(--track)' : color,
                  opacity: d.status === 'none' || on ? 1 : 0.3,
                  boxShadow: on && d.status !== 'none' ? `0 -6px 18px -2px ${color}` : undefined,
                }}
                aria-hidden
              />
              <span className={`mt-2 h-[14px] text-[12px] leading-none ${d.date === today ? 'font-semibold text-ink' : 'text-faint'}`} aria-hidden>
                {weekdayLetter(d.date)}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 min-h-[20px] text-[13px] text-muted" aria-live="polite">
        {s
          ? s.status === 'none'
            ? `${longDay(s.date)} · no meals logged`
            : `${longDay(s.date)} · ${fmt(s.calories)} of ${fmt(s.allowance)} kcal · ${Math.round(s.protein_g)} g protein${s.workouts ? ' · workout' : ''}`
          : 'Tap a bar to see that day'}
      </p>
    </div>
  );
}
