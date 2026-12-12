import { Minus, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, useApiMutation, useSettings, type ActivityType } from '../api';
import { localDateStr, localIsoWithOffset } from '../lib/dates';
import { Sheet } from './Sheet';

const TYPES: { id: ActivityType; label: string }[] = [
  { id: 'football', label: 'Football' }, { id: 'gym', label: 'Gym' }, { id: 'running', label: 'Running' },
  { id: 'walking', label: 'Walking' }, { id: 'custom', label: 'Other' },
];

type Props = { open: boolean; onClose: () => void; date: string };

export function WorkoutSheet({ open, onClose, date }: Props) {
  const settings = useSettings().data;
  const [type, setType] = useState<ActivityType>('gym');
  const [mins, setMins] = useState(60);
  const [watch, setWatch] = useState('');
  const [met, setMet] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) { setWatch(''); setMet(''); setError(null); } }, [open]);

  const metValue = type === 'custom' ? Number(met) : settings?.metDefaults[type] ?? 0;
  const estimate = Math.round(Math.max(0, metValue - 1) * (settings?.weightKg ?? 75) * (mins / 60));
  const watchKcal = watch.trim() === '' ? undefined : Math.round(Number(watch));
  const valid = watchKcal !== undefined ? watchKcal >= 0 && Number.isFinite(watchKcal) : metValue >= 1;

  const save = useApiMutation(() => {
    const now = new Date();
    const loggedAt = date === localDateStr(now) ? now : new Date(`${date}T12:00:00`);
    return api.createWorkout({
      date_str: date, logged_at: localIsoWithOffset(loggedAt), activity_type: type, duration_mins: mins,
      ...(type === 'custom' && met ? { met_value: Number(met) } : {}),
      ...(watchKcal !== undefined ? { calories_override: watchKcal } : {}),
    });
  });

  return (
    <Sheet
      open={open} onClose={onClose} title="Add exercise"
      footer={
        <button className="btn-primary w-full" disabled={!valid || save.isPending}
          onClick={() => save.mutate(undefined, { onSuccess: onClose, onError: (e) => setError(e.message) })}>
          Add {watchKcal ?? estimate} kcal
        </button>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Activity">
          {TYPES.map((t) => (
            <button key={t.id} className={type === t.id ? 'btn-primary !min-h-[44px] !px-4' : 'chip'} aria-pressed={type === t.id} onClick={() => setType(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between">
          <span className="font-medium">Duration</span>
          <div className="flex items-center gap-2">
            <button className="chip !px-3" onClick={() => setMins(Math.max(15, mins - 15))} aria-label="15 minutes less"><Minus size={18} strokeWidth={1.75} /></button>
            <span className="num display w-[5.5rem] text-center text-[1.6rem]" aria-live="polite">{mins}<span className="text-[13px] font-medium text-muted"> min</span></span>
            <button className="chip !px-3" onClick={() => setMins(Math.min(600, mins + 15))} aria-label="15 minutes more"><Plus size={18} strokeWidth={1.75} /></button>
          </div>
        </div>

        {type === 'custom' && (
          <label className="block text-[13px] text-muted">
            Intensity (MET) — e.g. 6 for cycling, 8 for swimming
            <input className="field mt-1" inputMode="decimal" value={met} onChange={(e) => setMet(e.target.value)} />
          </label>
        )}

        <label className="block text-[13px] text-muted">
          Active calories from your watch (optional)
          <input className="field mt-1" inputMode="numeric" placeholder={`About ${estimate} kcal estimated`} value={watch} onChange={(e) => setWatch(e.target.value)} />
        </label>
        <p className="text-[13px] text-faint">
          Estimates count only the extra calories above resting. {settings ? `${settings.eatBackPct}% of this is added to today’s allowance.` : ''}
        </p>
        {error && <p className="text-[13px] font-medium text-danger" role="alert">{error}</p>}
      </div>
    </Sheet>
  );
}
