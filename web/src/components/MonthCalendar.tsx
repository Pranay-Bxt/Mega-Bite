import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCalendar, type DayBrief } from '../api';
import { leadingBlanks } from '../lib/charts';
import { kcalShort } from '../lib/home';

const HEAD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const LABEL = { hit: 'on target', miss: 'off target', none: 'no meals' } as const;

type Props = { year: number; month: number; today: string; onMonth: (y: number, m: number) => void; onOpenDay: (date: string) => void };

/** Month grid: kcal per day, a bar for on target (within 150 kcal) / off target, a dot for a workout, and the month's deficit. */
export function MonthCalendar({ year, month, today, onMonth, onOpenDay }: Props) {
  const cal = useCalendar(year, month, today);
  const title = new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const atCurrent = `${year}-${String(month).padStart(2, '0')}` >= today.slice(0, 7);
  const step = (n: number) => { const d = new Date(year, month - 1 + n, 1); onMonth(d.getFullYear(), d.getMonth() + 1); };
  const days: DayBrief[] = cal.data?.days ?? [];

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button className="btn-quiet !px-2" onClick={() => step(-1)} aria-label="Previous month"><ChevronLeft size={20} strokeWidth={1.75} /></button>
        <h3 className="text-[15px] font-semibold">{title}</h3>
        <button className="btn-quiet !px-2" onClick={() => step(1)} disabled={atCurrent} aria-label="Next month"><ChevronRight size={20} strokeWidth={1.75} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {HEAD.map((h, i) => <div key={i} className="pb-1 text-[11px] font-medium text-faint" aria-hidden>{h}</div>)}
        {Array.from({ length: leadingBlanks(year, month) }, (_, i) => <div key={`b${i}`} />)}
        {days.map((d) => {
          const future = d.date > today;
          const n = Number(d.date.slice(8));
          return (
            <button
              key={d.date}
              disabled={future}
              onClick={() => onOpenDay(d.date)}
              className={`relative flex h-14 flex-col items-center justify-center rounded-[12px] transition-colors ${d.date === today ? 'bg-track font-semibold' : 'hover:bg-track'} disabled:opacity-35`}
              aria-label={`${new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}: ${LABEL[d.status]}${d.status !== 'none' ? `, ${d.calories.toLocaleString()} kcal` : ''}${d.workouts ? ', workout' : ''}`}
            >
              <span className="num text-[14px] leading-none">{n}</span>
              <span className="num mt-1 text-[10px] leading-none text-muted">{d.status === 'none' ? '' : kcalShort(d.calories)}</span>
              <span
                className="mt-1 h-[4px] w-5 rounded-full"
                style={{ background: d.date === today || d.status === 'none' ? 'transparent' : d.status === 'hit' ? 'var(--chart-hit)' : 'var(--chart-miss)' }}
                aria-hidden
              />
              {d.workouts > 0 && <span className="absolute right-1.5 top-1.5 size-[6px] rounded-full bg-ink/70" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
        <span className="flex items-center gap-1.5"><span className="h-[4px] w-4 rounded-full" style={{ background: 'var(--chart-hit)' }} aria-hidden />On target</span>
        <span className="flex items-center gap-1.5"><span className="h-[4px] w-4 rounded-full" style={{ background: 'var(--chart-miss)' }} aria-hidden />Off target</span>
        <span className="flex items-center gap-1.5"><span className="size-[6px] rounded-full bg-ink/70" aria-hidden />Workout</span>
        <span>Blank = no meals logged</span>
      </div>
      {cal.data && (
        <p className="mt-3 border-t border-line pt-3 text-[13px] text-muted">
          {cal.data.total_deficit === null
            ? 'Set your maintenance in Settings → Your goal to see your deficit here.'
            : <>Deficit this month <span className="num font-semibold text-ink">{cal.data.total_deficit.toLocaleString()} kcal</span> ≈ <span className="num font-semibold text-ink">{cal.data.fat_kg!.toFixed(2)} kg</span> of fat, over {cal.data.logged_days} finished days (today isn’t counted yet).</>}
        </p>
      )}
    </div>
  );
}
