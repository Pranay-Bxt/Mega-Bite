import { useEffect, useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import { api, useApiMutation, useUsuals, type Meal, type Settings } from '../api';
import { compressImage } from '../lib/compress';
import { buildMealForm, logErrorMessage, pendingClones, startLogDraft, type LogDraft } from '../lib/logging';
import { MEAL_TYPES, defaultMealType, type MealType } from '../lib/mealType';
import { Sheet } from './Sheet';

type Props = {
  open: boolean;
  onClose: () => void;
  photo: File | null;           // null = text-only log
  capturedAt: Date;
  chips: Settings['chips'];
  today: string;
  onLogged: (meal: Meal) => void; // a usual meal was logged in one tap
  onPhotoSent?: (meal: Meal, photo: File) => void; // a photo was sent and is being analysed
};

export function LogSheet({ open, onClose, photo, capturedAt, chips, today, onLogged, onPhotoSent }: Props) {
  const usuals = useUsuals(today, open && !photo);
  const again = useApiMutation((m: Meal) => api.cloneMeal(m.id, pendingClones.body(m.id, new Date())));
  const logUsual = (m: Meal) => {
    setError(null);
    again.mutate(m, {
      onSuccess: ({ meal }) => { pendingClones.done(m.id); onLogged(meal); onClose(); },
      onError: (e) => setError(logErrorMessage(e)),
    });
  };
  const [mealType, setMealType] = useState<MealType>(defaultMealType(capturedAt));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (open) { setMealType(defaultMealType(capturedAt)); setNote(''); setError(null); }
  }, [open, capturedAt]);

  const [draft, setDraft] = useState<LogDraft>(() => startLogDraft(capturedAt));
  useEffect(() => { if (open) setDraft(startLogDraft(capturedAt)); }, [open, capturedAt]);

  const create = useApiMutation(async () => {
    const image = photo ? await compressImage(photo) : null;
    return api.createMeal(buildMealForm(draft, { mealType, note, image }));
  });

  const addChip = (text: string) => setNote((n) => (n.trim() ? `${n.trim().replace(/,$/, '')}, ${text}` : text));
  const canLog = photo ? true : note.trim().length > 0;

  const submit = () => {
    setError(null);
    create.mutate(undefined, {
      onSuccess: ({ meal }) => { if (photo) onPhotoSent?.(meal, photo); onClose(); },
      onError: (e) => setError(logErrorMessage(e)),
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
        {!photo && !!usuals.data?.length && (
          <div>
            <p className="mb-2 text-[13px] font-medium text-muted">Your usuals · one tap logs it now</p>
            <div className="scroll-x-clean -mx-5 flex gap-2 overflow-x-auto px-5 pb-1" role="group" aria-label="Your usual meals">
              {usuals.data.map((m) => (
                <button key={m.id} className="chip gap-1.5" disabled={again.isPending} onClick={() => logUsual(m)}
                  aria-label={`Log ${m.food_summary}, ${m.calories} kcal`}>
                  {m.is_favorite && <Star size={14} strokeWidth={1.75} fill="var(--accent)" color="var(--accent)" aria-hidden />}
                  <span className="max-w-[11rem] truncate">{m.food_summary}</span>
                  <span className="num text-muted">{m.calories}</span>
                </button>
              ))}
            </div>
          </div>
        )}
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
