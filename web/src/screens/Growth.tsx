import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api, useApiMutation, useGrowth, type GrowthGoal } from '../api';
import { Sheet } from '../components/Sheet';
import { addDays, localIsoWithOffset } from '../lib/dates';

const MINUTES = [15, 30, 60, 90];
const hrs = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
const mins = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
const prettyDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.slice(0, 4) === String(new Date().getFullYear()) ? undefined : 'numeric' });

/** Growth: goals with an hours target, time logged against them, and today's learning against the daily target. */
export function GrowthScreen({ today }: { today: string }) {
  const growth = useGrowth(today);
  const [logOpen, setLogOpen] = useState<number | null | 'any'>(null);
  const [adding, setAdding] = useState(false);
  const g = growth.data;
  const active = g?.goals.filter((x) => !x.done) ?? [];
  const done = g?.goals.filter((x) => x.done) ?? [];
  const removeSession = useApiMutation((id: number) => api.deleteSession(id));

  return (
    <div className="view-inner space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="display text-[clamp(1.5rem,6vw,1.9rem)]">Growth</h1>
        <button className="btn-primary" disabled={!active.length} onClick={() => setLogOpen('any')}>
          <Plus size={18} strokeWidth={1.75} className="mr-1" />Log time
        </button>
      </header>

      {growth.isError && (
        <div className="glass card p-5 text-center">
          <p className="mb-3 font-medium">Can’t reach your laptop right now.</p>
          <button className="btn-primary" onClick={() => growth.refetch()}>Try again</button>
        </div>
      )}

      {g && (
        <section className="glass card space-y-2 p-5" aria-label="Today">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[17px] font-semibold">Today</h2>
            <span className="num text-[15px]"><span className="font-semibold">{mins(g.today_minutes)}</span> <span className="text-muted">of {mins(g.daily_target_minutes)}</span></span>
          </div>
          <Bar pct={Math.min(100, (g.today_minutes / g.daily_target_minutes) * 100)} green={g.today_minutes >= g.daily_target_minutes} label="Learning today" />
          {g.sessions_recent.length > 0 && (
            <ul className="space-y-1 pt-1" aria-label="Time logged in the last 7 days">
              {g.sessions_recent.map((s) => (
                <li key={s.id} className="flex items-center gap-2 text-[14px]">
                  <span className="w-[3.2rem] shrink-0 text-[12px] text-faint">{s.date_str === today ? 'Today' : s.date_str === addDays(today, -1) ? 'Yest.' : prettyDate(s.date_str)}</span>
                  <span className="num w-16 font-semibold">{mins(s.minutes)}</span>
                  <span className="min-w-0 flex-1 truncate text-muted">{s.goal_name}{s.note ? ` · ${s.note}` : ''}</span>
                  <button className="btn-quiet !min-h-[36px] !px-2" onClick={() => removeSession.mutate(s.id)} aria-label={`Delete ${mins(s.minutes)} of ${s.goal_name}`}>
                    <Trash2 size={16} strokeWidth={1.75} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="space-y-3" aria-label="Goals">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold">Goals</h2>
          <button className="btn-quiet" onClick={() => setAdding(true)}>New goal</button>
        </div>
        {adding && <NewGoal onDone={() => setAdding(false)} />}
        {g && !active.length && !adding && (
          <p className="row p-5 text-center text-muted">Add something you’re learning or building, with the hours you think it needs.</p>
        )}
        {active.map((goal) => <GoalCard key={goal.id} goal={goal} today={today} onLog={() => setLogOpen(goal.id)} />)}
      </section>

      {done.length > 0 && (
        <section className="space-y-3" aria-label="Done">
          <h2 className="text-[17px] font-semibold">Done</h2>
          {done.map((goal) => <GoalCard key={goal.id} goal={goal} today={today} onLog={() => setLogOpen(goal.id)} />)}
        </section>
      )}

      <LogTimeSheet
        open={logOpen !== null} onClose={() => setLogOpen(null)} today={today}
        goals={active.length ? active : g?.goals ?? []} initial={typeof logOpen === 'number' ? logOpen : active[0]?.id ?? null}
      />
    </div>
  );
}

function Bar({ pct, green, label }: { pct: number; green?: boolean; label: string }) {
  return (
    <div className="h-2.5 overflow-hidden rounded-full bg-track" role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className="bar-fill h-full rounded-full" style={{ width: `${pct}%`, background: green ? 'var(--chart-hit)' : 'var(--accent)' }} />
    </div>
  );
}

function GoalCard({ goal, today, onLog }: { goal: GrowthGoal; today: string; onLog: () => void }) {
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState(String(goal.target_hours));
  const [confirm, setConfirm] = useState(false);
  const patch = useApiMutation((t: number) => api.patchGoal(goal.id, { target_hours: t }));
  const remove = useApiMutation(() => api.deleteGoal(goal.id));
  const t = Number(target.replace(',', '.'));

  return (
    <article className="row space-y-2 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="min-w-0 truncate text-[16px] font-semibold">{goal.name}</h3>
        <span className="num shrink-0 text-[15px] font-semibold">{goal.pct}%</span>
      </div>
      <Bar pct={goal.pct} green={goal.done} label={`${goal.name} progress`} />
      <p className="num text-[13px] text-muted">
        {hrs(goal.hours)} of {hrs(goal.target_hours)}
        {goal.done ? ' · done' : ` · ${hrs(goal.hours_left)} to go`}
        {!goal.done && (goal.eta ? ` · about ${prettyDate(goal.eta)} at your pace` : ' · log time to see a finish date')}
      </p>
      {editing ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <label className="flex items-center gap-2 text-[14px]">
            Target
            <input className="field num !w-[6rem] text-right" type="number" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
            h
          </label>
          <button className="btn-primary !min-h-[40px]" disabled={!(t > 0)} onClick={() => patch.mutate(t, { onSuccess: () => setEditing(false) })}>Save</button>
          <button className="btn-quiet ml-auto" onClick={() => (confirm ? remove.mutate(undefined) : setConfirm(true))}>
            {confirm ? 'Tap again to delete' : 'Delete goal'}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2 pt-1">
          <button className="btn-quiet !px-0" onClick={() => { setEditing(true); setConfirm(false); setTarget(String(goal.target_hours)); }}>Change target</button>
          <button className="btn-quiet ml-auto" onClick={onLog}><Plus size={16} strokeWidth={1.75} className="mr-1" />Time</button>
        </div>
      )}
      {editing && <p className="text-[12px] text-faint">Deleting a goal also deletes its logged time. Today is {prettyDate(today)}.</p>}
    </article>
  );
}

function NewGoal({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [hours, setHours] = useState('');
  const create = useApiMutation((b: { name: string; target_hours: number }) => api.createGoal(b));
  const h = Number(hours.replace(',', '.'));
  return (
    <div className="row space-y-3 p-4">
      <input className="field" placeholder="e.g. Learn Rust, Finish my portfolio" aria-label="Goal name" value={name} onChange={(e) => setName(e.target.value)} />
      <label className="flex items-center justify-between gap-3">
        <span className="font-medium">Hours it needs</span>
        <input className="field num !w-[6.5rem] text-right" type="number" inputMode="decimal" placeholder="100" value={hours} onChange={(e) => setHours(e.target.value)} />
      </label>
      {create.error && <p className="text-[13px] text-muted" role="status">{create.error.message}</p>}
      <div className="flex gap-2">
        <button className="btn-quiet" onClick={onDone}>Cancel</button>
        <button className="btn-primary ml-auto" disabled={!name.trim() || !(h > 0) || create.isPending}
          onClick={() => create.mutate({ name: name.trim(), target_hours: h }, { onSuccess: onDone })}>Add goal</button>
      </div>
    </div>
  );
}

function LogTimeSheet({ open, onClose, today, goals, initial }: { open: boolean; onClose: () => void; today: string; goals: GrowthGoal[]; initial: number | null }) {
  const [goalId, setGoalId] = useState<number | null>(initial);
  const [minutes, setMinutes] = useState(60);
  const [custom, setCustom] = useState('');
  const [note, setNote] = useState('');
  const [yesterday, setYesterday] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) { setLastOpen(open); if (open) { setGoalId(initial); setMinutes(60); setCustom(''); setNote(''); setYesterday(false); } }
  const log = useApiMutation(api.logSession);
  const m = custom.trim() ? Math.round(Number(custom)) : minutes;

  return (
    <Sheet open={open} onClose={onClose} title="Log time"
      footer={
        <button className="btn-primary w-full" disabled={goalId === null || !(m > 0) || log.isPending}
          onClick={() => log.mutate({ goal_id: goalId!, date_str: yesterday ? addDays(today, -1) : today, minutes: m, note: note.trim() || undefined, logged_at: localIsoWithOffset(new Date()) }, { onSuccess: onClose })}>
          Log {m > 0 ? mins(m) : 'time'}
        </button>
      }>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Goal">
          {goals.map((g) => (
            <button key={g.id} className="chip" aria-pressed={goalId === g.id} style={goalId === g.id ? { background: 'var(--ink)', color: 'var(--paper)' } : undefined} onClick={() => setGoalId(g.id)}>{g.name}</button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label="How long">
          {MINUTES.map((x) => (
            <button key={x} className="!normal-case" aria-pressed={!custom.trim() && minutes === x} onClick={() => { setMinutes(x); setCustom(''); }}>{mins(x)}</button>
          ))}
        </div>
        <label className="flex items-center justify-between gap-3">
          <span className="font-medium">Or minutes</span>
          <input className="field num !w-[6.5rem] text-right" type="number" inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value)} />
        </label>
        <input className="field" placeholder="What did you do? (optional)" aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        <div className="segmented" role="group" aria-label="Day">
          <button aria-pressed={!yesterday} onClick={() => setYesterday(false)}>Today</button>
          <button aria-pressed={yesterday} onClick={() => setYesterday(true)}>Yesterday</button>
        </div>
        {log.error && <p className="text-[13px] text-muted" role="status">{log.error.message}</p>}
      </div>
    </Sheet>
  );
}
