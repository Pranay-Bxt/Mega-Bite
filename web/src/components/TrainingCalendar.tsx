import { ChevronLeft, ChevronRight, Dumbbell, Footprints, Volleyball } from 'lucide-react';
import { useState } from 'react';
import { useCalendar, type ActivityType } from '../api';
import { leadingBlanks } from '../lib/charts';

const HEAD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const NAME: Record<ActivityType, string> = { gym: 'gym', football: 'football', running: 'run', walking: 'walk', custom: 'workout' };

function Icon({ t }: { t: ActivityType }) {
  if (t === 'gym') return <Dumbbell size={13} strokeWidth={2} />;
  if (t === 'football') return <Volleyball size={13} strokeWidth={2} />;
  if (t === 'running' || t === 'walking') return <Footprints size={13} strokeWidth={2} />;
  return <span className="size-[6px] rounded-full bg-current" />;
}

/** Which days you trained this month: a dumbbell for gym, a ball for football. */
export function TrainingCalendar({ today, onOpenDay }: { today: string; onOpenDay: (d: string) => void }) {
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }));
  const cal = useCalendar(ym.y, ym.m, today);
  const days = cal.data?.days ?? [];
  const count = (t: ActivityType) => days.filter((d) => d.workout_types.includes(t)).length;
  const step = (n: number) => { const d = new Date(ym.y, ym.m - 1 + n, 1); setYm({ y: d.getFullYear(), m: d.getMonth() + 1 }); };
  const atCurrent = `${ym.y}-${String(ym.m).padStart(2, '0')}` >= today.slice(0, 7);
  const title = new Date(ym.y, ym.m - 1, 1).toLocaleDateString(undefined, { month: 'long' });

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-[17px] font-bold">Training</h2>
        <div className="flex items-center">
          <button className="btn-quiet !min-h-[36px] !px-1.5" onClick={() => step(-1)} aria-label="Previous month"><ChevronLeft size={18} strokeWidth={1.75} /></button>
          <span className="w-[5.5rem] text-center text-[14px] font-semibold">{title}</span>
          <button className="btn-quiet !min-h-[36px] !px-1.5" onClick={() => step(1)} disabled={atCurrent} aria-label="Next month"><ChevronRight size={18} strokeWidth={1.75} className={atCurrent ? 'opacity-30' : ''} /></button>
        </div>
      </div>
      <p className="num mb-3 text-[13px] text-muted">
        <span className="font-bold text-ink">{count('gym')}</span> gym · <span className="font-bold text-ink">{count('football')}</span> football
        {days.some((d) => d.workout_types.some((t) => t !== 'gym' && t !== 'football')) && <> · others</>}
      </p>
      <div className="grid grid-cols-7 gap-1 text-center">
        {HEAD.map((h, i) => <div key={i} className="pb-1 text-[11px] font-medium text-faint" aria-hidden>{h}</div>)}
        {Array.from({ length: leadingBlanks(ym.y, ym.m) }, (_, i) => <div key={`b${i}`} />)}
        {days.map((d) => {
          const trained = d.workout_types.length > 0;
          return (
            <button
              key={d.date}
              disabled={d.date > today}
              onClick={() => onOpenDay(d.date)}
              className={`flex h-9 flex-col items-center justify-center gap-0.5 rounded-[12px] disabled:opacity-35 ${d.date === today ? 'ring-1 ring-[var(--ink)]/30' : ''}`}
              style={trained ? { background: 'color-mix(in oklab, var(--chart-hit) 22%, transparent)' } : undefined}
              aria-label={`${new Date(`${d.date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}: ${trained ? d.workout_types.map((t) => NAME[t]).join(' and ') : 'rest day'}`}
            >
              <span className={`num text-[12px] leading-none ${trained ? 'font-bold' : 'text-muted'}`}>{Number(d.date.slice(8))}</span>
              {trained && <span className="flex items-center gap-0.5" style={{ color: 'var(--chart-hit)' }} aria-hidden>{d.workout_types.slice(0, 2).map((t) => <Icon key={t} t={t} />)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
