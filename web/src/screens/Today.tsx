import { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { ChevronLeft, ChevronRight, Dumbbell, Scale, Trash2 } from 'lucide-react';
import { api, useApiMutation, useDay, useWeightSeries, type Meal, type Workout } from '../api';
import { CalorieRing } from '../components/CalorieRing';
import { MacroBars } from '../components/MacroBars';
import { MealCard } from '../components/MealCard';
import { MonthSheet } from '../components/MonthSheet';
import { WeekStrip } from '../components/WeekStrip';
import { WeightChart } from '../components/WeightChart';
import { groupMeals } from '../lib/home';
import { addDays, prettyDay } from '../lib/dates';

type Props = {
  date: string;
  today: string;
  setDate: (d: string) => void;
  onOpenMeal: (m: Meal) => void;
  onAddWorkout: () => void;
  onWeight: () => void;
};

const ACTIVITY_LABEL: Record<Workout['activity_type'], string> = {
  football: 'Football', gym: 'Gym', running: 'Running', walking: 'Walking', custom: 'Workout',
};

export function Today({ date, today, setDate, onOpenMeal, onAddWorkout, onWeight }: Props) {
  const day = useDay(date);
  const retry = useApiMutation((id: number) => api.retryMeal(id));
  const removeWorkout = useApiMutation((id: number) => api.deleteWorkout(id));
  const d = day.data;
  const weights = useWeightSeries(30);
  const [monthOpen, setMonthOpen] = useState(false);
  const groups = d ? groupMeals(d.meals, date === today) : [];

  return (
    <div className="view-inner lg:max-w-[1100px]">
      <header className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button className="btn-quiet !px-2" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
            <ChevronLeft size={22} strokeWidth={1.75} />
          </button>
          <h1 className="display min-w-[7.5rem] text-center text-[clamp(1.5rem,6vw,1.9rem)]">{prettyDay(date, today)}</h1>
          <button className="btn-quiet !px-2" onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label="Next day">
            <ChevronRight size={22} strokeWidth={1.75} className={date >= today ? 'opacity-30' : ''} />
          </button>
        </div>
        <button className="chip" onClick={onWeight}>
          <Scale size={16} strokeWidth={1.75} className="mr-1.5 text-muted" />
          {d?.weight ? <span className="num">{d.weight.weight_kg.toFixed(1)} kg</span> : <span className="text-muted">Log weight</span>}
        </button>
      </header>

      <WeekStrip date={date} today={today} setDate={setDate} onMonth={() => setMonthOpen(true)} />
      <MonthSheet open={monthOpen} onClose={() => setMonthOpen(false)} date={date} today={today} onOpenDay={setDate} />

      {day.isError && (
        <div className="glass card mb-4 p-5 text-center">
          <p className="mb-3 font-medium">Can’t reach your laptop right now.</p>
          <button className="btn-primary" onClick={() => day.refetch()}>Try again</button>
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,420px)_1fr] lg:gap-6">
        <div className="lg:self-start">
        <section className="glass card mb-5 p-5" aria-label="Today's totals">
          {d ? (
            <>
              <CalorieRing eaten={d.totals.calories} allowance={d.allowance} />
              <div className="my-4 grid grid-cols-3 text-center text-[13px]">
                <Figure label="Eaten" value={d.totals.calories} />
                <Figure label="Exercise" value={d.exerciseKcal} prefix="+" />
                <Figure label="Allowance" value={d.allowance} />
              </div>
              <MacroBars totals={d.totals} proteinGoal={d.settings.dailyProteinGoal} />
              {d.weight && (
                <p className="mt-4 text-[13px] text-muted">
                  Trend weight <span className="num font-semibold text-ink">{d.weight.ema_kg.toFixed(1)} kg</span>
                </p>
              )}
            </>
          ) : (
            <div className="h-[340px]" aria-busy="true" />
          )}
        </section>

          <section className="glass card mb-5 p-5" aria-label="Weight trend">
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="text-[17px] font-semibold">Weight</h2>
              <span className="text-[13px] text-muted">Last 30 days</span>
            </div>
            {weights.data && weights.data.length > 0
              ? <WeightChart series={weights.data} />
              : <p className="text-muted">Log your morning weight to see your trend here.</p>}
          </section>
        </div>

        <div>
          <section className="mb-5" aria-label="Meals">
            <h2 className="mb-2 text-[17px] font-semibold">Meals</h2>
            {d && d.meals.length === 0 && date !== today && (
              <p className="row p-5 text-center text-muted">Nothing logged this day.</p>
            )}
            <div className="space-y-4">
              {groups.map((g) => (
                <div key={g.type}>
                  <div className="mb-1.5 flex items-baseline justify-between px-1">
                    <h3 className="text-[15px] font-semibold">{g.label}</h3>
                    <span className="num text-[13px] text-muted">{g.meals.length ? `${g.calories.toLocaleString()} kcal` : '—'}</span>
                  </div>
                  {g.meals.length > 0 && (
                    <ul className="space-y-2">
                      <AnimatePresence initial={false}>
                        {g.meals.map((m) => (
                          <MealCard key={m.id} meal={m} onOpen={() => onOpenMeal(m)} onRetry={() => retry.mutate(m.id)} />
                        ))}
                      </AnimatePresence>
                    </ul>
                  )}
                </div>
              ))}
            </div>
            {d && d.meals.length === 0 && date === today && (
              <p className="mt-2 px-1 text-[13px] text-muted">Tap the camera to add your first meal.</p>
            )}
          </section>

          <section aria-label="Workouts">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[17px] font-semibold">Exercise</h2>
              <button className="btn-quiet" onClick={onAddWorkout}>Add</button>
            </div>
            {d && d.workouts.length === 0 && (
              <p className="row p-5 text-center text-muted">No exercise today. Add a session to raise today’s allowance.</p>
            )}
            <ul className="space-y-2">
              {d?.workouts.map((w) => (
                <li key={w.id} className="row flex items-center gap-3 p-2.5 pr-2">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl bg-track text-muted">
                    <Dumbbell size={20} strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{ACTIVITY_LABEL[w.activity_type]}</div>
                    <div className="num text-[13px] text-muted">
                      {w.duration_mins} min{w.is_manual_override ? ' · from watch' : ''}
                    </div>
                  </div>
                  <div className="num font-semibold">{w.calories_burned}</div>
                  <button className="btn-quiet !px-2.5" onClick={() => removeWorkout.mutate(w.id)} aria-label={`Delete ${ACTIVITY_LABEL[w.activity_type]}`}>
                    <Trash2 size={18} strokeWidth={1.75} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function Figure({ label, value, prefix = '' }: { label: string; value: number; prefix?: string }) {
  return (
    <div>
      <div className="num text-[17px] font-semibold">{prefix}{value.toLocaleString()}</div>
      <div className="text-faint">{label}</div>
    </div>
  );
}
