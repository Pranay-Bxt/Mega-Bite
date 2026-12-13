import { useRef, useState } from 'react';
import { Loader2, Plus, ScanLine, Trash2 } from 'lucide-react';
import { api, ApiError, useApiMutation, useSavedFoods, type FoodDraft } from '../api';
import { compressImage } from '../lib/compress';
import { logErrorMessage } from '../lib/logging';
import { Sheet } from './Sheet';

const stripWarning = ({ warning: _w, ...f }: FoodDraft): FoodDraft => f;
const EMPTY: FoodDraft = { name: '', brand: null, default_serving_g: 100, kcal_per_100g: 0, protein_per_100g: 0, carbs_per_100g: 0, fat_per_100g: 0 };
type Field = keyof Omit<FoodDraft, 'name' | 'brand' | 'warning'>;
const FIELDS: [Field, string, string][] = [
  ['kcal_per_100g', 'Energy', 'kcal'], ['protein_per_100g', 'Protein', 'g'], ['carbs_per_100g', 'Carbs', 'g'],
  ['fat_per_100g', 'Fat', 'g'], ['default_serving_g', 'Usual serving', 'g'],
];

/** "Your foods": scan a nutrition label (or type one in), check the numbers, save. Saved foods are matched first when you log. */
export function SavedFoods() {
  const foods = useSavedFoods();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<FoodDraft | null>(null);
  const [text, setText] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [scanned, setScanned] = useState(false);
  const scan = useApiMutation((f: FormData) => api.scanLabel(f));
  const save = useApiMutation((f: FoodDraft) => api.saveFood(f));
  const remove = useApiMutation((id: number) => api.deleteFood(id));

  const open = (d: FoodDraft, fromScan: boolean) => {
    setConfirmId(null);
    setDraft(d);
    setScanned(fromScan);
    setText(Object.fromEntries(FIELDS.map(([k]) => [k, String(d[k])])));
    setError(null);
  };
  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const f = new FormData();
    f.append('image', await compressImage(file, 1400, 0.85), 'label.jpg'); // labels need sharper text than meal photos
    scan.mutate(f, {
      onSuccess: ({ draft: d }) => open(d, true),
      onError: (e) => setError(e instanceof ApiError && (e.status < 500 || e.status === 503) ? e.message : logErrorMessage(e)),
    });
  };
  const values = draft && { ...draft, ...Object.fromEntries(FIELDS.map(([k]) => [k, Number((text[k] ?? '').replace(',', '.'))])) } as FoodDraft;
  const valid = !!values && values.name.trim().length > 0 && FIELDS.every(([k]) => (text[k] ?? '').trim() !== '' && Number.isFinite(values[k]) && values[k] >= 0)
    && values.kcal_per_100g > 0
    && values.default_serving_g > 0 && values.kcal_per_100g <= 950 && ['protein_per_100g', 'carbs_per_100g', 'fat_per_100g'].every((k) => values[k as Field] <= 100);

  return (
    <div className="space-y-3">
      <p className="text-[13px] text-muted">Scan the nutrition table on a pack. When you log that food by name, these exact numbers are used.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" onClick={() => input.current?.click()} disabled={scan.isPending}>
          {scan.isPending ? <Loader2 size={18} strokeWidth={1.75} className="animate-spin" /> : <ScanLine size={18} strokeWidth={1.75} />}
          {scan.isPending ? 'Reading the label…' : 'Scan a label'}
        </button>
        <button className="btn-quiet" onClick={() => open(EMPTY, false)}><Plus size={18} strokeWidth={1.75} /> Add by hand</button>
        <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" aria-hidden tabIndex={-1}
          onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {error && !draft && <p className="text-[13px] text-danger" role="alert">{error}</p>}

      {foods.data && foods.data.length > 0 && (
        <ul className="divide-y divide-line">
          {foods.data.map((f) => (
            <li key={f.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{f.name}</div>
                <div className="num text-[12px] text-muted">{f.brand ? `${f.brand} · ` : ''}{Math.round(f.kcal_per_100g)} kcal · {f.protein_per_100g} g protein per 100 g</div>
              </div>
              <button className="btn-quiet !text-danger !px-3" aria-label={confirmId === f.id ? `Confirm delete ${f.name}` : `Delete ${f.name}`}
                onClick={() => (confirmId === f.id ? remove.mutate(f.id, { onSettled: () => setConfirmId(null), onError: (e) => setError(logErrorMessage(e)) }) : setConfirmId(f.id))}>
                <Trash2 size={16} strokeWidth={1.75} />{confirmId === f.id ? ' Tap again' : ''}
              </button>
            </li>
          ))}
        </ul>
      )}

      <Sheet
        open={!!draft} onClose={() => setDraft(null)} title={scanned ? 'Check the label' : 'Add a food'}
        footer={
          <div className="flex items-center gap-2">
            {error && <p className="min-w-0 flex-1 text-[13px] text-danger" role="alert">{error}</p>}
            <button className="btn-primary ml-auto" disabled={!valid || save.isPending}
              onClick={() => values && save.mutate({ ...stripWarning(values), name: values.name.trim(), brand: values.brand?.trim() || null }, {
                onSuccess: () => setDraft(null), onError: (e) => setError(logErrorMessage(e)),
              })}>
              {save.isPending ? 'Saving…' : 'Save food'}
            </button>
          </div>
        }
      >
        {draft && (
          <div className="space-y-3">
            {scanned && <p className="text-[13px] text-muted">Read from your photo. Fix anything that looks off. Values are per 100 g.</p>}
            {draft.warning && <p className="rounded-[14px] bg-track px-3 py-2 text-[13px]" role="status"><span className="font-semibold" style={{ color: 'var(--chart-miss)' }}>Check: </span>{draft.warning}</p>}
            <label className="block"><span className="mb-1 block text-[13px] text-muted">Name</span>
              <input className="field w-full" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Skyr natural" /></label>
            <label className="block"><span className="mb-1 block text-[13px] text-muted">Brand (optional)</span>
              <input className="field w-full" value={draft.brand ?? ''} onChange={(e) => setDraft({ ...draft, brand: e.target.value })} /></label>
            <div className="grid grid-cols-2 gap-3">
              {FIELDS.map(([k, label, unit]) => (
                <label key={k} className="block"><span className="mb-1 block text-[13px] text-muted">{label} ({unit})</span>
                  <input className="field num w-full" inputMode="decimal" value={text[k] ?? ''} onChange={(e) => setText({ ...text, [k]: e.target.value })} /></label>
              ))}
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
