import { useEffect, useState } from 'react';
import { api, useApiMutation, useSettings } from '../api';
import { prettyDay, localDateStr } from '../lib/dates';
import { Sheet } from './Sheet';

type Props = { open: boolean; onClose: () => void; date: string };

export function WeightSheet({ open, onClose, date }: Props) {
  const settings = useSettings().data;
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) { setText(settings ? settings.weightKg.toFixed(1) : ''); setError(null); } }, [open, settings]);
  const kg = Number(text.replace(',', '.'));
  const valid = kg >= 20 && kg <= 300;
  const save = useApiMutation(() => api.logWeight(date, Math.round(kg * 10) / 10));

  return (
    <Sheet
      open={open} onClose={onClose} title={`Weight · ${prettyDay(date, localDateStr(new Date()))}`}
      footer={
        <button className="btn-primary w-full" disabled={!valid || save.isPending}
          onClick={() => save.mutate(undefined, { onSuccess: onClose, onError: (e) => setError(e.message) })}>
          Save
        </button>
      }
    >
      <label className="flex items-baseline justify-center gap-2 py-4">
        <span className="sr-only">Weight in kilograms</span>
        <input
          className="display num w-[9rem] bg-transparent text-center text-[3rem] outline-none" inputMode="decimal" autoFocus
          value={text} onChange={(e) => setText(e.target.value)} aria-invalid={!valid}
        />
        <span className="text-[17px] font-semibold text-muted">kg</span>
      </label>
      <p className="text-center text-[13px] text-faint">Weigh in the morning, after the bathroom, before eating.</p>
      {error && <p className="mt-2 text-center text-[13px] font-medium text-danger" role="alert">{error}</p>}
    </Sheet>
  );
}
