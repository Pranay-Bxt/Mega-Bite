import { CalendarDays } from 'lucide-react';
import { useWeek } from '../api';
import { kcalShort, weekEnd } from '../lib/home';

type Props = { date: string; today: string; setDate: (d: string) => void; onMonth: () => void };

const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

/** Mon–Sun of the shown day's week: date, kcal eaten, green when within 150 kcal of the allowance. */
export function WeekStrip({ date, today, setDate, onMonth }: Props) {
  const week = useWeek(weekEnd(date));
  const days = week.data?.days ?? [];
  return (
    <section className="mb-4" aria-label="This week">
      <div className="mb-1.5 flex items-center justify-between">
        <h2 className="text-[13px] font-semibold text-muted">This week</h2>
        <button className="btn-quiet !min-h-[36px] !px-2.5 text-[13px]" onClick={onMonth}>
          <CalendarDays size={16} strokeWidth={1.75} className="mr-1" />Month
        </button>
      </div>
      <div className="grid min-h-[72px] grid-cols-7 gap-1">
        {days.map((d) => {
          const future = d.date > today;
          const open = d.date === today; // still being eaten: no colour yet
          const colour = open || d.status === 'none' ? 'transparent' : d.status === 'hit' ? 'var(--chart-hit)' : 'var(--chart-miss)';
          return (
            <button
              key={d.date}
              disabled={future}
              onClick={() => setDate(d.date)}
              aria-current={d.date === date ? 'date' : undefined}
              aria-label={`${dayLabel(d.date)}: ${d.status === 'none' ? 'no meals' : `${d.calories.toLocaleString()} kcal, ${open ? 'today' : d.status === 'hit' ? 'on target' : 'off target'}`}`}
              className={`flex flex-col items-center gap-0.5 rounded-[14px] py-1.5 transition-colors disabled:opacity-35 ${d.date === date ? 'bg-track' : 'hover:bg-track'}`}
            >
              <span className="text-[11px] font-medium text-faint">{new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
              <span className={`num text-[15px] leading-tight ${d.date === today ? 'font-semibold' : ''}`}>{Number(d.date.slice(8))}</span>
              <span className="num text-[11px] text-muted">{d.status === 'none' ? '–' : kcalShort(d.calories)}</span>
              <span className={`h-[4px] w-5 rounded-full ${open && d.status !== 'none' ? 'border border-line' : ''}`} style={{ background: colour }} aria-hidden />
            </button>
          );
        })}
      </div>
    </section>
  );
}
