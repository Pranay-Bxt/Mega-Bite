import { useState } from 'react';
import { api, useApiMutation, useGoal } from '../api';
import { paceText, pace } from '../lib/goal';

const fmt = (n: number) => n.toLocaleString();
const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const kg = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)} kg`;

/** Your plan at a glance; after 3 weeks, a re-check of maintenance with a one-tap new goal. */
export function CheckInCard({ today, onOpenSettings }: { today: string; onOpenSettings: () => void }) {
  const goal = useGoal(today);
  const [done, setDone] = useState<string | null>(null);
  const apply = useApiMutation((b: { maintenance: number; mode: 'cut' | 'maintain' | 'gain'; amount: number }) => api.applyGoal({ ...b, today }));
  const g = goal.data;
  if (!g) return null;
  const c = g.current;

  if (!c.set_on) {
    return (
      <section className="glass card mb-5 space-y-2 p-5" aria-label="Your plan">
        <h2 className="text-[17px] font-semibold">Your plan</h2>
        <p className="text-muted">Work out your maintenance and set a deficit to see your pace and your deficit in the calendar.</p>
        <button className="btn-quiet !px-0" onClick={onOpenSettings}>Set up your goal</button>
      </section>
    );
  }

  const s = g.suggestion;
  const due = g.check_in_due && s;
  const label = c.mode === 'cut' ? `${c.amount} kcal deficit` : c.mode === 'gain' ? `${c.amount} kcal surplus` : 'maintenance';
  return (
    <section className={`glass card mb-5 space-y-2 p-5 ${due ? 'ring-1 ring-[var(--accent)]' : ''}`} aria-label="Your plan">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[17px] font-semibold">{due ? 'Time to re-check' : 'Your plan'}</h2>
        <span className="text-[13px] text-muted">day {c.days_since! + 1}{!due && ' of 21'}</span>
      </div>
      <p>
        <span className="num font-semibold">{fmt(c.goal)} kcal</span> a day, {label}, since {shortDate(c.set_on)}
        {c.change_kg !== null && <> · <span className="num font-semibold">{kg(c.change_kg)}</span> so far</>}.
      </p>
      {!due && <p className="text-[13px] text-muted">{paceText(c.mode, c.pace)} After 3 weeks you’ll get a re-check here.</p>}
      {due && s && (
        <>
          <p className="text-muted">
            Your maintenance is now about <span className="num font-semibold text-ink">{fmt(s.maintenance)} kcal</span>
            {' '}({s.source === 'measured' ? 'measured from your last 3 weeks' : 'formula at your new weight'}).
            {s.goal === c.goal
              ? <> Your goal of <span className="num font-semibold text-ink">{fmt(c.goal)} kcal</span> still fits.</>
              : c.mode !== 'maintain' ? <> To keep your {label}, eat <span className="num font-semibold text-ink">{fmt(s.goal)} kcal</span> (now {fmt(c.goal)}).</>
              : <> Eat <span className="num font-semibold text-ink">{fmt(s.goal)} kcal</span> (now {fmt(c.goal)}).</>}
          </p>
          <p className="text-[13px] text-muted">{paceText(c.mode, pace(c.mode, c.amount))}</p>
          {g.bmr !== null && s.goal < g.bmr && (
            <p className="text-[13px]" role="status"><span className="font-semibold" style={{ color: 'var(--chart-miss)' }}>Careful: </span>{fmt(s.goal)} kcal is below your resting burn ({fmt(g.bmr)} kcal). Consider a smaller deficit in Change plan.</p>
          )}
          <div className="flex items-center gap-3 pt-1">
            {done && <span className="text-[13px] text-muted" role="status">{done}</span>}
            <button className="btn-quiet !px-0" onClick={onOpenSettings}>Change plan</button>
            <button className="btn-primary ml-auto" disabled={apply.isPending}
              onClick={() => apply.mutate({ maintenance: s.maintenance, mode: c.mode, amount: c.amount }, {
                onSuccess: () => setDone(`New goal ${fmt(s.goal)} kcal`), onError: (e) => setDone(e.message),
              })}>
              {s.goal === c.goal ? 'Keep it, start 3 more weeks' : `Use ${fmt(s.goal)} kcal`}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
