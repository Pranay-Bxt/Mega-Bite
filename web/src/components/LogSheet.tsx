import { useEffect, useMemo, useState } from 'react';
import { api, useApiMutation, type Settings } from '../api';
import { compressImage, newClientId } from '../lib/compress';
import { localDateStr, localIsoWithOffset } from '../lib/dates';
import { MEAL_TYPES, defaultMealType, type MealType } from '../lib/mealType';
import { Sheet } from './Sheet';

type Props = {
  open: boolean;
  onClose: () => void;
  photo: File | null;           // null = text-only log
  capturedAt: Date;
  chips: Settings['chips'];
};

export function LogSheet({ open, onClose, photo, capturedAt, chips }: Props) {
  const [mealType, setMealType] = useState<MealType>(defaultMealType(capturedAt));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (open) { setMealType(defaultMealType(capturedAt)); setNote(''); setError(null); }
  }, [open, capturedAt]);

  const create = useApiMutation(async () => {
    const form = new FormData();
    form.append('client_id', newClientId());
    form.append('entry_mode', photo ? 'photo' : 'text');
    form.append('meal_type', mealType);
    form.append('logged_at', localIsoWithOffset(capturedAt));
    form.append('date_str', localDateStr(capturedAt));
    if (note.trim()) form.append('user_note', note.trim());
    if (photo) form.append('image', await compressImage(photo), 'meal.jpg');
    return api.createMeal(form);
  });

  const addChip = (text: string) => setNote((n) => (n.trim() ? `${n.trim().replace(/,$/, '')}, ${text}` : text));
  const canLog = photo ? true : note.trim().length > 0;

  const submit = () => {
    setError(null);
    create.mutate(undefined, {
      onSuccess: onClose,
      onError: () => setError("Couldn't reach your laptop. Check it's awake and on Tailscale, then try again."),
    });
  };

  return (
    <Sheet
      open={open} onClose={onClose} title={photo ? 'Log meal' : 'Describe your meal'}
      footer={
        <button className="btn-primary w-full" disabled={!canLog || create.isPending} onClick={submit}>
          {create.isPending ? 'Sending…' : 'Log'}
        </button>
      }
    >
      <div className="space-y-4">
        {preview && <img src={preview} alt="Your meal" className="aspect-[4/3] w-full rounded-[22px] object-cover" />}
        <div className="segmented" role="group" aria-label="Meal type">
          {MEAL_TYPES.map((t) => (
            <button key={t} aria-pressed={mealType === t} onClick={() => setMealType(t)}>{t}</button>
          ))}
        </div>
        {chips.length > 0 && (
          <div className="scroll-x-clean -mx-5 flex gap-2 overflow-x-auto px-5 pb-1" role="group" aria-label="Quick add">
            {chips.map((c) => (
              <button key={c.label} className="chip" onClick={() => addChip(c.text)}>{c.label}</button>
            ))}
          </div>
        )}
        <textarea
          className="field min-h-[88px] resize-none"
          placeholder={photo ? 'Anything the photo can’t show? e.g. 180g chicken, cooked in oil' : 'e.g. 2 eggs, 1 slice sourdough, black coffee'}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          aria-label="Note"
          autoFocus={!photo}
        />
        {error && <p className="text-[13px] font-medium text-danger" role="alert">{error}</p>}
      </div>
    </Sheet>
  );
}
