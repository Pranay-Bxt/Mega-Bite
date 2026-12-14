import { BookOpen, Dumbbell, Smartphone, Utensils } from 'lucide-react';
import { useState } from 'react';
import { api, useApiMutation, useGrowth, useHome, useSettings, useWeightSeries, type ActivityType, type Challenge } from '../api';
import { StoryView } from '../components/StoryView';
import { TrainingCalendar } from '../components/TrainingCalendar';
import { WeightChart } from '../components/WeightChart';
import { localIsoWithOffset } from '../lib/dates';

type Props = { today: string; onOpenGrowth: () => void; onOpenSettings: () => void; onOpenDay: (d: string) => void };

const ACT: Partial<Record<ActivityType, string>> = { gym: 'Gym', football: 'Football', running: 'Running', walking: 'Walking', custom: 'Workout' };
const mins = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
const prettyToday = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

/** The overview you screenshot: challenge, today's three checks, weight, growth goals and training days. */
export function HomeScreen({ today, onOpenGrowth, onOpenSettings, onOpenDay }: Props) {
  const home = useHome(today);
  const growth = useGrowth(today);
  const { data: settings } = useSettings();
  const weights = useWeightSeries(30);
  const quick = useApiMutation((a: { type: 'gym' | 'football'; minutes: number }) =>
    api.createWorkout({ date_str: today, logged_at: localIsoWithOffset(new Date()), activity_type: a.type, duration_mins: a.minutes }));
  const undo = useApiMutation((id: number) => api.deleteWorkout(id));
  const [last, setLast] = useState<{ id: number; label: string } | null>(null);
  const [story, setStory] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  // Stay disabled until Home has refreshed, so a second tap can't log the session twice.
  const busy = quick.isPending || undo.isPending || home.isFetching;
  const logQuick = (type: 'gym' | 'football', minutes: number) => {
    setQuickError(null);
    quick.mutate({ type, minutes }, {
      onSuccess: (r) => setLast({ id: r.workout.id, label: `${type === 'gym' ? 'Gym' : 'Football'} · ${minutes} min logged` }),
      onError: (e) => setQuickError(e.message),
    });
  };
  const h = home.data;
  const t = h?.today;
  const goals = (growth.data?.goals ?? []).filter((g) => !g.done);
  const w = weights.data ?? [];

  return (
    <div className="view-inner space-y-3">
      <header>
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-medium text-muted">{prettyToday(today)}</p>
          <button className="btn-quiet !min-h-[36px] !px-2.5 text-[13px]" onClick={() => setStory(true)}>
            <Smartphone size={16} strokeWidth={1.75} />Story
          </button>
        </div>
        <ChallengeHeader c={h?.challenge ?? null} onOpenSettings={onOpenSettings} />
      </header>

      {home.isError && (
        <div className="glass card p-5 text-center">
          <p className="mb-3 font-medium">Can’t reach your laptop right now.</p>
          <button className="btn-primary" onClick={() => home.refetch()}>Try again</button>
        </div>
      )}

      {h?.challenge && h.challenge.status !== 'upcoming' && <ChallengeGrid c={h.challenge} today={today} />}

      {t && (
        <section className="glass card px-5 py-4" aria-label="Today's checks">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[17px] font-semibold">Today</h2>
            <span className="num text-[15px] font-semibold">{t.greens} of 3</span>
          </div>
          <ul className="space-y-2.5">
            <Check icon={<Utensils size={18} strokeWidth={1.75} />} label="Nutrition" done={t.nutrition.status === 'green'}
              value={t.nutrition.status === 'none' ? 'Nothing logged yet' : `${t.nutrition.kcal.toLocaleString()} / ${t.nutrition.allowance.toLocaleString()} kcal`} />
            <Check icon={<Dumbbell size={18} strokeWidth={1.75} />} label="Training" done={t.training.done}
              value={t.training.done ? t.training.types.map((x) => ACT[x] ?? x).join(' + ') : 'Not yet'}>
              {!t.training.done && settings && (
                <span className="flex gap-1.5">
                  <button className="chip !min-h-[34px] !px-3 text-[13px]" disabled={busy} onClick={() => logQuick('gym', settings.gymMinutes)}>Gym today</button>
                  <button className="chip !min-h-[34px] !px-3 text-[13px]" disabled={busy} onClick={() => logQuick('football', settings.footballMinutes)}>Football today</button>
                </span>
              )}
            </Check>
            <Check icon={<BookOpen size={18} strokeWidth={1.75} />} label="Upskilling" done={t.upskilling.done}
              value={`${mins(t.upskilling.minutes)} / ${mins(t.upskilling.target)}`} />
          </ul>
          {(last || quickError) && (
            <p className="mt-3 flex items-center gap-2 text-[13px] text-muted" role="status">
              {quickError ?? last!.label}
              {last && !quickError && (
                <button className="btn-quiet !min-h-[32px] !px-2" disabled={busy}
                  onClick={() => undo.mutate(last.id, { onSuccess: () => setLast(null), onError: (e) => setQuickError(e.message) })}>Undo</button>
              )}
            </p>
          )}
        </section>
      )}

      <section className="glass card px-5 py-4" aria-label="Growth">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[17px] font-semibold">Growth</h2>
          <button className="btn-quiet !min-h-[36px] !px-0" onClick={onOpenGrowth}>{goals.length ? 'See all' : 'Add a goal'}</button>
        </div>
        {goals.length === 0 && <p className="text-muted">Add a skill or project with the hours it needs.</p>}
        <ul className="space-y-3">
          {goals.slice(0, 4).map((g) => (
            <li key={g.id}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-[14px]">
                <span className="min-w-0 truncate font-semibold">{g.name}</span>
                <span className="num shrink-0 text-muted"><span className="font-semibold text-ink">{g.pct}%</span> · {g.hours_left} h to go</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-track" role="progressbar" aria-label={`${g.name} progress`} aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100}>
                <div className="bar-fill h-full rounded-full" style={{ width: `${g.pct}%`, background: 'var(--accent)' }} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      {settings && !settings.hideWeightHome && (
        <section className="glass card px-5 py-4" aria-label="Weight">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-[17px] font-semibold">Weight</h2>
            {w.length > 1 && (
              <span className="num text-[14px] text-muted">{w[0].ema_kg.toFixed(1)} → <span className="font-semibold text-ink">{w[w.length - 1].ema_kg.toFixed(1)} kg</span></span>
            )}
          </div>
          {w.length ? <WeightChart series={w} height={110} /> : <p className="text-muted">Log your morning weight in Fitness to see your trend.</p>}
        </section>
      )}

      <section className="glass card px-5 py-4" aria-label="Training days">
        <TrainingCalendar today={today} onOpenDay={onOpenDay} />
      </section>
      <StoryView today={today} open={story} onClose={() => setStory(false)} />
    </div>
  );
}

function ChallengeHeader({ c, onOpenSettings }: { c: Challenge | null; onOpenSettings: () => void }) {
  if (!c) {
    return (
      <div className="flex items-center justify-between gap-3">
        <h1 className="display text-[clamp(1.6rem,7vw,2.1rem)]">Mega-Bite</h1>
        <button className="btn-quiet !px-0" onClick={onOpenSettings}>Start a 30-day challenge</button>
      </div>
    );
  }
  const title = c.status === 'upcoming'
    ? `Challenge starts ${new Date(`${c.start}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
    : c.status === 'done' ? `${c.days}-day challenge done` : `Day ${c.day} of ${c.days}`;
  return (
    <h1 className="display text-[clamp(1.6rem,7vw,2.1rem)]">{title}</h1>
  );
}

function ChallengeGrid({ c, today }: { c: Challenge; today: string }) {
  const cells = Array.from({ length: c.days }, (_, i) => c.grid[i] ?? null);
  return (
    <section className="glass card px-5 py-4" aria-label="Challenge days">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-[17px] font-semibold">{c.full_days} full day{c.full_days === 1 ? '' : 's'}</h2>
        <span className="text-[13px] text-muted">all 3 checks green</span>
      </div>
      <div className="grid grid-cols-15 gap-1">
        {cells.map((d, i) => (
          <span
            key={i}
            className={`aspect-square rounded-[6px] ${d ? '' : 'border border-line'} ${d?.date === today ? 'ring-2 ring-[var(--ink)]/40' : ''}`}
            style={d ? { background: d.greens ? 'var(--chart-hit)' : 'var(--track)', opacity: d.greens ? [0, 0.35, 0.65, 1][d.greens] : 1 } : undefined}
            title={d ? `${d.date}: ${d.greens} of 3` : undefined}
            aria-label={d ? `Day ${i + 1}: ${d.greens} of 3 checks` : `Day ${i + 1}: still to come`}
            role="img"
          />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-[3px]" style={{ background: 'var(--chart-hit)' }} />3 of 3</span>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-[3px]" style={{ background: 'var(--chart-hit)', opacity: 0.35 }} />1–2</span>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-[3px] bg-track" />none</span>
      </div>
    </section>
  );
}

function Check({ icon, label, value, done, children }: { icon: React.ReactNode; label: string; value: string; done: boolean; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full" style={{ background: done ? 'var(--chart-hit)' : 'var(--track)', color: done ? 'var(--paper)' : 'var(--muted)' }} aria-hidden>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold">{label} <span className="sr-only">{done ? 'done' : 'not done'}</span></span>
        <span className="num block truncate text-[13px] text-muted">{value}</span>
      </span>
      {children}
    </li>
  );
}
