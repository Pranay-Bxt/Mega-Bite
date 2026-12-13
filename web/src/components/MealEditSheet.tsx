import { Plus, Repeat, Star, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, useApiMutation, type FoodRef, type Meal, type MealItem } from '../api';
import { logErrorMessage, pendingClones } from '../lib/logging';
import { FoodSearch } from './FoodSearch';
import { MEAL_TYPES, type MealType } from '../lib/mealType';
import { Sheet } from './Sheet';

type Props = { meal: Meal | null; onClose: () => void; onLogged: (meal: Meal) => void };

const r1 = (n: number) => Math.round(n * 10) / 10;
function scaled(item: MealItem, grams: number): MealItem {
  const f = item.grams > 0 ? grams / item.grams : 0;
  return { ...item, grams, calories: Math.round(item.calories * f), protein_g: r1(item.protein_g * f), carbs_g: r1(item.carbs_g * f), fat_g: r1(item.fat_g * f) };
}
const SOURCE_HINT: Record<MealItem['source'], string> = {
  user_note: 'from your note', ai_visual_estimate: 'estimated from photo', db: 'from food database', ai_fallback: 'rough estimate', manual: 'added by you',
};

type Row = { base: MealItem; gramsText: string };

export function MealEditSheet({ meal, onClose, onLogged }: Props) {
  const [rows, setRows] = useState<Row[]>([]);
  const [structural, setStructural] = useState(false);
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [fav, setFav] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchFor, setSearchFor] = useState<number | null>(null);

  useEffect(() => {
    if (!meal) return;
    setRows(meal.items.map((i) => ({ base: i, gramsText: String(i.grams) })));
    setStructural(false); setMealType(meal.meal_type); setFav(meal.is_favorite);
    setAdding(false); setConfirmDelete(false); setError(null); setSearchFor(null);
  }, [meal]);

  const loadFrom = (m: Meal) => { setRows(m.items.map((i) => ({ base: i, gramsText: String(i.grams) }))); setStructural(false); };

  const save = useApiMutation((body: object) => api.patchMeal(meal!.id, body));
  const replace = useApiMutation((body: object) => api.patchMeal(meal!.id, body));
  const remove = useApiMutation(() => api.deleteMeal(meal!.id));
  const again = useApiMutation(() => api.cloneMeal(meal!.id, pendingClones.body(meal!.id, new Date())));
  const logAgain = () => again.mutate(undefined, {
    onSuccess: ({ meal: copy }) => { pendingClones.done(meal!.id); onLogged(copy); onClose(); },
    onError: (e) => setError(logErrorMessage(e)),
  });
  const retry = useApiMutation(() => api.retryMeal(meal!.id));

  const parsed = rows.map((r) => Number(r.gramsText.replace(',', '.')));
  const valid = rows.length > 0 && parsed.every((g) => Number.isFinite(g) && g > 0 && g <= 5000);
  const preview = rows.map((r, i) => (valid ? scaled(r.base, parsed[i]) : r.base));
  const total = preview.reduce((a, i) => a + i.calories, 0);
  const ready = meal?.status === 'ready';
  // "Log again" copies the saved meal, so it hides while there are unsaved edits that would be lost.
  const dirty = !!meal && (structural || mealType !== meal.meal_type || fav !== meal.is_favorite
    || rows.some((r) => r.gramsText.trim() !== String(r.base.grams)));

  const pendingItems = (): object => {
    if (structural) return { items: preview };
    const edits = rows.map((r, i) => ({ index: i, grams: parsed[i] })).filter((e, i) => e.grams !== rows[i].base.grams);
    return edits.length ? { items: edits } : {};
  };
  const pickFood = (f: FoodRef) => {
    if (searchFor === null || !valid) return;
    replace.mutate({ ...pendingItems(), replace: { index: searchFor, food_ref: f.food_ref } }, {
      onSuccess: ({ meal: m }) => { loadFrom(m); setSearchFor(null); },
      onError: (e) => setError(e.message),
    });
  };

  const submit = () => {
    if (!meal) return;
    const body: Record<string, unknown> = {};
    if (mealType !== meal.meal_type) body.meal_type = mealType;
    if (fav !== meal.is_favorite) body.is_favorite = fav;
    if (ready) {
      if (structural) body.items = preview;
      else {
        const edits = rows.map((r, i) => ({ index: i, grams: parsed[i] })).filter((e, i) => e.grams !== rows[i].base.grams);
        if (edits.length) body.items = edits;
      }
    }
    if (Object.keys(body).length === 0) return onClose();
    save.mutate(body, { onSuccess: onClose, onError: (e) => setError(e.message) });
  };

  return (
    <Sheet
      open={!!meal} onClose={onClose} title={meal?.food_summary ?? 'Meal'}
      footer={
        <div className="flex items-center gap-2">
          <button
            className="btn-quiet !text-danger"
            onClick={() => (confirmDelete ? remove.mutate(undefined, { onSuccess: onClose }) : setConfirmDelete(true))}
          >
            <Trash2 size={18} strokeWidth={1.75} /> {confirmDelete ? 'Tap again to delete' : 'Delete'}
          </button>
          {ready && !confirmDelete && !dirty && (
            <button className="btn-quiet ml-auto" disabled={again.isPending} onClick={logAgain}>
              <Repeat size={18} strokeWidth={1.75} /> {again.isPending ? 'Logging…' : 'Log again'}
            </button>
          )}
          <button className={`btn-primary ${ready && !confirmDelete && !dirty ? '' : 'ml-auto'}`} disabled={(ready && !valid) || save.isPending} onClick={submit}>
            {save.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      }
    >
      {meal && searchFor !== null && (
        <FoodSearch initial={rows[searchFor]?.base.name ?? ''} busy={replace.isPending} onPick={pickFood} onBack={() => setSearchFor(null)} />
      )}
      {meal && searchFor === null && (
        <div className="space-y-4">
          {meal.image_url && <img src={meal.image_url} alt="" className="aspect-[16/9] w-full rounded-[22px] object-cover" />}

          <div className="flex items-center gap-2">
            <div className="segmented flex-1" role="group" aria-label="Meal type">
              {MEAL_TYPES.map((t) => (
                <button key={t} aria-pressed={mealType === t} onClick={() => setMealType(t)}>{t}</button>
              ))}
            </div>
            <button className="btn-quiet !px-3" aria-pressed={fav} onClick={() => setFav(!fav)} aria-label={fav ? 'Remove from favourites' : 'Add to favourites'}>
              <Star size={20} strokeWidth={1.75} fill={fav ? 'var(--accent)' : 'none'} color={fav ? 'var(--accent)' : 'currentColor'} />
            </button>
          </div>

          {meal.status === 'failed' && (
            <div className="row p-4">
              <p className="font-medium">This meal couldn’t be analyzed.</p>
              {meal.error && <p className="mt-1 text-[13px] text-muted">{meal.error}</p>}
              <button className="btn-primary mt-3" onClick={() => retry.mutate(undefined, { onSuccess: onClose })}>Try again</button>
            </div>
          )}

          {ready && (
            <>
              <div className="flex items-baseline justify-between">
                <h3 className="text-[17px] font-semibold">Ingredients</h3>
                <span className="num text-muted"><span className="font-semibold text-ink">{total}</span> kcal</span>
              </div>
              <ul className="space-y-2">
                {rows.map((r, i) => (
                  <li key={i} className="row flex items-center gap-3 p-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate font-semibold">
                        {r.base.display_label || r.base.name}
                        {r.base.source === 'ai_fallback' && <span className="h-2 w-2 rounded-full bg-signal" aria-label="Rough estimate" />}
                      </div>
                      <div className="num text-[12px] text-muted">
                        {preview[i].calories} kcal · {Math.round(preview[i].protein_g)} g P · {SOURCE_HINT[r.base.source]}
                      </div>
                      <button className="mt-0.5 block max-w-full truncate text-left text-[12px] font-medium text-accent underline-offset-2 hover:underline disabled:opacity-40"
                        disabled={!valid} onClick={() => setSearchFor(i)}>
                        {r.base.match_name ? r.base.match_name : 'Match to a food'}
                      </button>
                    </div>
                    <label className="flex items-center gap-1">
                      <span className="sr-only">Grams of {r.base.name}</span>
                      <input
                        className="field num !min-h-[44px] w-[5.5rem] text-right" inputMode="decimal" value={r.gramsText}
                        aria-invalid={!(parsed[i] > 0 && parsed[i] <= 5000)}
                        onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, gramsText: e.target.value } : x)))}
                      />
                      <span className="text-muted">g</span>
                    </label>
                    <button className="btn-quiet !px-2" aria-label={`Remove ${r.base.name}`}
                      onClick={() => { setRows(rows.filter((_, j) => j !== i)); setStructural(true); }}>
                      <X size={18} strokeWidth={1.75} />
                    </button>
                  </li>
                ))}
              </ul>
              {rows.length === 0 && <p className="text-[13px] text-danger">Add at least one ingredient, or delete the meal.</p>}
              {adding ? (
                <ManualItem onAdd={(item) => { setRows([...rows, { base: item, gramsText: String(item.grams) }]); setStructural(true); setAdding(false); }} onCancel={() => setAdding(false)} />
              ) : (
                <button className="btn-quiet" onClick={() => setAdding(true)}><Plus size={18} strokeWidth={1.75} /> Add ingredient</button>
              )}
            </>
          )}
          {error && <p className="text-[13px] font-medium text-danger" role="alert">{error}</p>}
        </div>
      )}
    </Sheet>
  );
}

function ManualItem({ onAdd, onCancel }: { onAdd: (i: MealItem) => void; onCancel: () => void }) {
  const [f, setF] = useState({ name: '', grams: '', calories: '', protein_g: '', carbs_g: '', fat_g: '' });
  const n = (s: string) => Number(s.replace(',', '.'));
  const ok = f.name.trim() && n(f.grams) > 0 && n(f.calories) >= 0 && f.calories !== '';
  const field = (k: keyof typeof f, label: string, mode: 'text' | 'decimal' = 'decimal') => (
    <label className="block text-[13px] text-muted">
      {label}
      <input className="field mt-1" inputMode={mode} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </label>
  );
  return (
    <div className="row space-y-3 p-4">
      {field('name', 'Name', 'text')}
      <div className="grid grid-cols-2 gap-2">
        {field('grams', 'Grams')}
        {field('calories', 'Calories')}
        {field('protein_g', 'Protein g')}
        {field('carbs_g', 'Carbs g')}
        {field('fat_g', 'Fat g')}
      </div>
      <div className="flex gap-2">
        <button className="btn-quiet" onClick={onCancel}>Cancel</button>
        <button className="btn-primary ml-auto" disabled={!ok} onClick={() => onAdd({
          name: f.name.trim(), display_label: f.name.trim(), state: 'cooked', grams: n(f.grams), source: 'manual',
          calories: Math.round(n(f.calories)), protein_g: n(f.protein_g) || 0, carbs_g: n(f.carbs_g) || 0, fat_g: n(f.fat_g) || 0,
        })}>Add</button>
      </div>
    </div>
  );
}
