import { Minus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, useApiMutation, useGoal, useSettings, type GoalMode } from '../api';
import { localDateStr } from '../lib/dates';
import { ACTIVITY, formulaMaintenance, goalFor, pace, paceText, type ProfileDraft } from '../lib/goal';

const MODES: { id: GoalMode; label: string }[] = [
  { id: 'cut', label: 'Cut' }, { id: 'maintain', label: 'Maintain' }, { id: 'gain', label: 'Gain' },
];
const fmt = (n: number) => n.toLocaleString();
const shortDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** Settings → Your goal: work out maintenance, pick a plan, see the pace, apply it. */
export function GoalSection() {
  const today = localDateStr(new Date());
  const goal = useGoal(today);
  const { data: settings } = useSettings();
  const [profile, setProfile] = useState<ProfileDraft | null>(null);
  const [mode, setMode] = useState<GoalMode>('cut');
  const [amount, setAmount] = useState(500);
  const [basis, setBasis] = useState<'formula' | 'measured'>('formula');
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!settings || profile) return;
    setProfile({ sex: settings.sex, age: settings.age, heightCm: settings.heightCm, activity: settings.activity });
    setMode(settings.goalMode);
    setAmount(settings.targetDeficitKcal);
  }, [settings, profile]);
  const measured = goal.data && 'kcal' in goal.data.measured ? goal.data.measured : null;
  useEffect(() => { if (measured) setBasis('measured'); }, [measured?.kcal]);

  const apply = useApiMutation(async (body: { maintenance: number; mode: GoalMode; amount: number }) => {
    await api.saveSettings({ ...profile! });
    return api.applyGoal({ ...body, today });
  });

  if (!goal.data || !profile) return <div className="h-40" aria-busy="true" />;
  const g = goal.data;
  const formula = formulaMaintenance(profile, g.weight_kg);
  const maintenance = basis === 'measured' && measured ? measured.kcal : formula?.maintenance ?? null;
  const target = maintenance !== null ? goalFor(maintenance, mode, amount) : null;
  const restBurn = formula?.bmr ?? g.bmr;
  const belowRest = target !== null && restBurn !== null && target < restBurn;
  const set = (p: Partial<ProfileDraft>) => { setProfile({ ...profile, ...p }); setStatus(null); };
  const numOrNull = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')));
  const cur = g.current;

  return (
    <div className="space-y-4">
      {cur.set_on && (
        <p className="text-[13px] text-muted">
          Now <span className="num font-semibold text-ink">{fmt(cur.goal)} kcal</span> a day, set {shortDate(cur.set_on)}
          {cur.change_kg !== null && <> · <span className="num">{cur.change_kg > 0 ? '+' : ''}{cur.change_kg.toFixed(1)} kg</span> since</>}
        </p>
      )}

      <div className="segmented" role="group" aria-label="Sex">
        {(['male', 'female'] as const).map((s) => (
          <button key={s} aria-pressed={profile.sex === s} onClick={() => set({ sex: s })}>{s}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="text-[13px] text-muted">Age</span>
          <input className="field num" type="number" inputMode="numeric" value={profile.age ?? ''} onChange={(e) => set({ age: numOrNull(e.target.value) })} />
        </label>
        <label className="space-y-1">
          <span className="text-[13px] text-muted">Height (cm)</span>
          <input className="field num" type="number" inputMode="decimal" value={profile.heightCm ?? ''} onChange={(e) => set({ heightCm: numOrNull(e.target.value) })} />
        </label>
      </div>
      <div className="space-y-1">
        <span className="text-[13px] text-muted">Daily life, without workouts (those are added on top)</span>
        <div className="segmented" role="group" aria-label="Daily activity">
          {ACTIVITY.map((a) => (
            <button key={a.id} className="!normal-case whitespace-nowrap !text-[14px]" aria-pressed={profile.activity === a.id} onClick={() => set({ activity: a.id })}>{a.label}</button>
          ))}
        </div>
      </div>

      <div className="row space-y-2 p-4">
        {g.weight_source === 'trend'
          ? <p className="text-[13px] text-muted">Using your trend weight <span className="num font-semibold text-ink">{g.weight_kg.toFixed(1)} kg</span></p>
          : <p className="text-[13px]" role="status"><span className="font-semibold" style={{ color: 'var(--chart-miss)' }}>No weigh-in yet: </span>using {g.weight_kg.toFixed(1)} kg for now. Log your morning weight on the home page for a real figure.</p>}
        {formula ? (
          measured ? (
            <div className="segmented" role="group" aria-label="Maintenance to use">
              <button className="!normal-case" aria-pressed={basis === 'formula'} onClick={() => setBasis('formula')}>Formula <span className="num">{fmt(formula.maintenance)}</span></button>
              <button className="!normal-case" aria-pressed={basis === 'measured'} onClick={() => setBasis('measured')}>Measured <span className="num">{fmt(measured.kcal)}</span></button>
            </div>
          ) : (
            <p>Maintenance <span className="num text-[17px] font-semibold">≈ {fmt(formula.maintenance)} kcal</span></p>
          )
        ) : (
          <p className="text-muted">Fill in sex, age, height and daily life to work out your maintenance.</p>
        )}
        {measured
          ? <p className="text-[13px] text-muted">Measured from your last 3 weeks: {measured.logged_days} days of meals and your weight trend.</p>
          : 'reason' in g.measured && <p className="text-[13px] text-faint">Measured maintenance: {g.measured.reason}</p>}
      </div>

      <div className="segmented" role="group" aria-label="Plan">
        {MODES.map((m) => <button key={m.id} aria-pressed={mode === m.id} onClick={() => { setMode(m.id); setStatus(null); }}>{m.label}</button>)}
      </div>
      {mode !== 'maintain' && (
        <div className="flex items-center justify-between">
          <span className="font-medium">{mode === 'cut' ? 'Deficit' : 'Surplus'}</span>
          <span className="flex items-center gap-2">
            <button className="btn-quiet !px-2.5" aria-label="50 less" onClick={() => { setAmount(Math.max(0, amount - 50)); setStatus(null); }}><Minus size={18} strokeWidth={1.75} /></button>
            <span className="num w-[5.5rem] text-center text-[17px] font-semibold" aria-live="polite">{amount} kcal</span>
            <button className="btn-quiet !px-2.5" aria-label="50 more" onClick={() => { setAmount(Math.min(1500, amount + 50)); setStatus(null); }}><Plus size={18} strokeWidth={1.75} /></button>
          </span>
        </div>
      )}

      {target !== null && (
        <div className="space-y-1">
          <p className="display num text-[clamp(1.5rem,6vw,1.9rem)]">Eat {fmt(target)} kcal a day</p>
          <p className="text-muted">{paceText(mode, pace(mode, amount))}</p>
          {belowRest && <p className="text-[13px]" role="status"><span className="font-semibold" style={{ color: 'var(--chart-miss)' }}>Careful: </span>that’s below your resting burn ({fmt(restBurn!)} kcal). A smaller deficit is easier to keep up.</p>}
        </div>
      )}

      <div className="flex items-center gap-3">
        {status && <span className="text-[13px] font-medium text-muted" role="status">{status}</span>}
        <button className="btn-primary ml-auto" disabled={maintenance === null || apply.isPending}
          onClick={() => apply.mutate({ maintenance: maintenance!, mode, amount }, {
            onSuccess: () => setStatus(`Daily goal set to ${fmt(target!)} kcal`),
            onError: (e) => setStatus(e.message),
          })}>
          Use this
        </button>
      </div>
    </div>
  );
}
