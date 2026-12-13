import { useState } from 'react';
import { LineChart } from 'lucide-react';
import { useWeek, useWeightSeries } from '../api';
import { WeekBars } from '../components/WeekBars';
import { WeightChart } from '../components/WeightChart';
import { MonthCalendar } from '../components/MonthCalendar';
import { CheckInCard } from '../components/CheckInCard';

type Props = { today: string; onOpenDay: (date: string) => void; onOpenSettings: () => void; embedded?: boolean };

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[18px] bg-track/60 px-3.5 py-3">
      <div className="text-[12px] text-muted">{label}</div>
      <div className="num mt-0.5 text-[20px] font-semibold tracking-[-0.02em]">{value}</div>
      {hint && <div className="text-[11px] text-faint">{hint}</div>}
    </div>
  );
}

const signed = (n: number, unit: string) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString()}${unit}`;

export function Trends({ today, onOpenDay, onOpenSettings, embedded = false }: Props) {
  const week = useWeek(today);
  const [range, setRange] = useState<30 | 90>(30);
  const weight = useWeightSeries(range);
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }));
  const w = week.data;

  return (
    <div className="view-inner lg:max-w-[1100px]">
      {embedded
        ? <h2 className="display mb-4 mt-2 text-[clamp(1.3rem,5vw,1.6rem)]">Trends</h2>
        : <h1 className="display mb-4 text-[clamp(1.5rem,6vw,1.9rem)]">Trends</h1>}
      <CheckInCard today={today} onOpenSettings={onOpenSettings} />
      {week.isError && (
        <div className="glass card mb-4 p-5 text-center">
          <p className="mb-3 font-medium">Can’t reach your laptop right now.</p>
          <button className="btn-primary" onClick={() => { void week.refetch(); void weight.refetch(); }}>Try again</button>
        </div>
      )}
      <div className="lg:grid lg:grid-cols-2 lg:gap-6">
        <section className="glass card mb-5 p-5" aria-label="This week">
          <h2 className="mb-3 text-[17px] font-semibold">Last 7 days</h2>
          {w && (
            <>
              <div className="mb-5 grid grid-cols-2 gap-2">
                <Stat label="Average eaten" value={w.logged_days ? `${w.avg_calories.toLocaleString()} kcal` : '—'} hint={w.logged_days ? `${w.logged_days} full day${w.logged_days === 1 ? '' : 's'}, today not counted` : 'No finished days logged yet'} />
                <Stat label="Vs allowance" value={w.logged_days ? `${Math.abs(w.avg_under_allowance).toLocaleString()} kcal` : '—'} hint={w.logged_days ? (w.avg_under_allowance >= 0 ? 'under, per day' : 'over, per day') : undefined} />
                <Stat label="Average protein" value={w.logged_days ? `${Math.round(w.avg_protein_g)} g` : '—'} />
                <Stat label="Workouts" value={`${w.workout_days} day${w.workout_days === 1 ? '' : 's'}`} hint={w.weight_change_kg !== null ? `Weight trend ${signed(w.weight_change_kg, ' kg')}` : undefined} />
              </div>
              <WeekBars days={w.days} today={today} />
            </>
          )}
        </section>

        <section className="glass card mb-5 p-5" aria-label="Weight">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[17px] font-semibold">Weight</h2>
            <div className="segmented" role="group" aria-label="Range">
              {([30, 90] as const).map((r) => (
                <button key={r} aria-pressed={range === r} className="whitespace-nowrap px-3 text-[13px] !normal-case" onClick={() => setRange(r)}>{r} days</button>
              ))}
            </div>
          </div>
          {weight.data && weight.data.length > 0 ? (
            <WeightChart series={weight.data} />
          ) : (
            <div className="py-8 text-center">
              <LineChart size={26} strokeWidth={1.75} className="mx-auto mb-2 text-muted" />
              <p className="text-[14px] text-muted">Log your morning weight to start your trend line.</p>
            </div>
          )}
        </section>

        <section className="glass card mb-5 p-5 lg:col-span-2" aria-label="Calendar">
          <MonthCalendar year={ym.y} month={ym.m} today={today} onMonth={(y, m) => setYm({ y, m })} onOpenDay={onOpenDay} />
        </section>
      </div>
    </div>
  );
}
