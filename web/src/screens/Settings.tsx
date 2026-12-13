import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, useApiMutation, useSettings, type Settings } from '../api';
import { useTheme, type ThemePref } from '../lib/theme';
import { SavedFoods } from '../components/SavedFoods';
import { GoalSection } from '../components/GoalSection';

const MET_LABELS = { football: 'Football', gym: 'Gym', running: 'Running', walking: 'Walking' } as const;

export function SettingsScreen() {
  const { data } = useSettings();
  const health = useQuery({ queryKey: ['health'], queryFn: api.health, refetchInterval: 30_000 });
  const [theme, setTheme] = useTheme();
  const [form, setForm] = useState<Settings | null>(null);
  const [newChip, setNewChip] = useState({ label: '', text: '' });
  const [status, setStatus] = useState<string | null>(null);
  // On a refetch (e.g. after applying a goal) take the new values but keep fields you have edited and not saved.
  const base = useRef<Settings | null>(null);
  useEffect(() => {
    if (!data) return;
    setForm((prev) => {
      const was = base.current;
      base.current = data;
      if (!prev || !was) return data;
      const next = { ...data } as Record<string, unknown>;
      for (const k of Object.keys(data) as (keyof Settings)[]) {
        if (JSON.stringify(prev[k]) !== JSON.stringify(was[k])) next[k] = prev[k];
      }
      return next as Settings;
    });
  }, [data]);
  const save = useApiMutation((s: Partial<Settings>) => api.saveSettings(s));

  if (!form) return <div className="view-inner" aria-busy="true" />;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => { setForm({ ...form, [k]: v }); setStatus(null); };
  const num = (s: string) => Number(s.replace(',', '.'));
  const dirty = JSON.stringify(form) !== JSON.stringify(data);

  const moveChip = (i: number, d: -1 | 1) => {
    const c = [...form.chips];
    const j = i + d;
    if (j < 0 || j >= c.length) return;
    [c[i], c[j]] = [c[j], c[i]];
    set('chips', c);
  };

  return (
    <div className="view-inner space-y-5">
      <h1 className="display text-[clamp(1.5rem,6vw,1.9rem)]">Settings</h1>

      <Section title="Your goal">
        <GoalSection />
      </Section>

      <Section title="Growth and challenge">
        <NumberRow label="Daily learning target" unit="min" value={form.growthDailyMinutes} onChange={(v) => set('growthDailyMinutes', Math.round(num(v)))} />
        <label className="flex items-center justify-between gap-3">
          <span className="font-medium">Challenge start</span>
          <input className="field num !w-[11rem]" type="date" value={form.challengeStart ?? ''} onChange={(e) => set('challengeStart', e.target.value || null)} />
        </label>
        <NumberRow label="Challenge length" unit="days" value={form.challengeDays} onChange={(v) => set('challengeDays', Math.round(num(v)))} />
        <NumberRow label="Usual gym session" unit="min" value={form.gymMinutes} onChange={(v) => set('gymMinutes', Math.round(num(v)))} />
        <NumberRow label="Usual football" unit="min" value={form.footballMinutes} onChange={(v) => set('footballMinutes', Math.round(num(v)))} />
        <label className="flex items-center justify-between gap-3">
          <span className="font-medium">Hide weight on Home</span>
          <input type="checkbox" className="size-6 accent-[var(--accent)]" checked={form.hideWeightHome} onChange={(e) => set('hideWeightHome', e.target.checked)} />
        </label>
        <p className="text-[13px] text-muted">Handy before you screenshot Home for your story.</p>
      </Section>

      <Section title="Your foods">
        <SavedFoods />
      </Section>

      <Section title="Daily goals">
        <NumberRow label="Calories" unit="kcal" value={form.dailyCalorieGoal} onChange={(v) => set('dailyCalorieGoal', Math.round(num(v)))} />
        <NumberRow label="Protein" unit="g" value={form.dailyProteinGoal} onChange={(v) => set('dailyProteinGoal', Math.round(num(v)))} />
        <div>
          <div className="mb-2 font-medium">Eat back exercise calories</div>
          <div className="segmented" role="group" aria-label="Eat back exercise calories">
            {([0, 50, 100] as const).map((p) => (
              <button key={p} aria-pressed={form.eatBackPct === p} onClick={() => set('eatBackPct', p)}>{p}%</button>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-faint">50% protects your deficit if watch or MET estimates run high.</p>
        </div>
      </Section>

      <Section title="Quick-add chips">
        <ul className="space-y-2">
          {form.chips.map((c, i) => (
            <li key={`${c.label}-${i}`} className="row flex items-center gap-2 p-2 pl-4">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{c.label}</div>
                <div className="truncate text-[12px] text-muted">adds “{c.text}”</div>
              </div>
              <button className="btn-quiet !px-2" onClick={() => moveChip(i, -1)} aria-label={`Move ${c.label} up`}><ArrowUp size={18} strokeWidth={1.75} /></button>
              <button className="btn-quiet !px-2" onClick={() => moveChip(i, 1)} aria-label={`Move ${c.label} down`}><ArrowDown size={18} strokeWidth={1.75} /></button>
              <button className="btn-quiet !px-2" onClick={() => set('chips', form.chips.filter((_, j) => j !== i))} aria-label={`Remove ${c.label}`}><X size={18} strokeWidth={1.75} /></button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-[1fr_1.4fr_auto] gap-2">
          <input className="field" placeholder="Button, e.g. +30g oats" aria-label="New chip button text" value={newChip.label} onChange={(e) => setNewChip({ ...newChip, label: e.target.value })} />
          <input className="field" placeholder="Adds, e.g. 30g dry oats" aria-label="Text the chip adds" value={newChip.text} onChange={(e) => setNewChip({ ...newChip, text: e.target.value })} />
          <button className="btn-quiet !px-3" disabled={!newChip.label.trim() || !newChip.text.trim()} aria-label="Add chip"
            onClick={() => { set('chips', [...form.chips, { label: newChip.label.trim(), text: newChip.text.trim() }]); setNewChip({ label: '', text: '' }); }}>
            <Plus size={20} strokeWidth={1.75} />
          </button>
        </div>
      </Section>

      <Section title="Exercise intensity (MET)">
        {(Object.keys(MET_LABELS) as (keyof typeof MET_LABELS)[]).map((k) => (
          <NumberRow key={k} label={MET_LABELS[k]} unit="MET" value={form.metDefaults[k]} step="0.1"
            onChange={(v) => set('metDefaults', { ...form.metDefaults, [k]: num(v) })} />
        ))}
      </Section>

      <Section title="Appearance">
        <div className="segmented" role="group" aria-label="Theme">
          {(['light', 'dark', 'system'] as ThemePref[]).map((t) => (
            <button key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}>{t === 'system' ? 'Match device' : t}</button>
          ))}
        </div>
      </Section>

      <Section title="AI model">
        <label className="block text-[13px] text-muted">
          Ollama model
          <input className="field mt-1" value={form.ollamaModel} onChange={(e) => set('ollamaModel', e.target.value)} />
        </label>
        <p className="flex items-center gap-2 text-[13px] text-muted">
          <span className="h-2 w-2 rounded-full" style={{ background: health.data?.ollama ? 'var(--accent)' : 'var(--signal)' }} />
          {health.data?.ollama ? 'Ollama is running on your laptop.' : 'Ollama isn’t responding. Meals will wait until it is.'}
        </p>
      </Section>

      <div className="flex items-center gap-3 pb-4">
        {status && <span className="text-[13px] font-medium text-muted" role="status">{status}</span>}
        <button className="btn-primary ml-auto" disabled={!dirty || save.isPending}
          onClick={() => save.mutate(changedFields(form, data!), { onSuccess: () => setStatus('Saved'), onError: (e) => setStatus(e.message) })}>
          Save changes
        </button>
      </div>
    </div>
  );
}

/** Only the fields you changed, so saving here never overwrites a goal applied elsewhere. */
function changedFields(form: Settings, saved: Settings): Partial<Settings> {
  return Object.fromEntries((Object.keys(form) as (keyof Settings)[])
    .filter((k) => JSON.stringify(form[k]) !== JSON.stringify(saved[k])).map((k) => [k, form[k]])) as Partial<Settings>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="glass card space-y-4 p-5">
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function NumberRow({ label, unit, value, onChange, step }: { label: string; unit: string; value: number; onChange: (v: string) => void; step?: string }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="font-medium">{label}</span>
      <span className="flex items-center gap-2">
        <input className="field num !w-[6.5rem] text-right" type="number" inputMode="decimal" step={step} value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(e.target.value)} />
        <span className="w-9 text-[13px] text-muted">{unit}</span>
      </span>
    </label>
  );
}
