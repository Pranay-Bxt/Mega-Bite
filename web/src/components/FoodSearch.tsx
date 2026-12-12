import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, type FoodRef } from '../api';

type Props = { initial: string; onPick: (f: FoodRef) => void; onBack: () => void; busy: boolean };

/** Inline food search shown inside the meal edit sheet. */
export function FoodSearch({ initial, onPick, onBack, busy }: Props) {
  const [q, setQ] = useState(initial);
  const [debounced, setDebounced] = useState(initial);
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const results = useQuery({
    queryKey: ['foods', debounced],
    queryFn: () => api.searchFoods(debounced),
    enabled: debounced.length >= 2,
    staleTime: 60_000,
  });

  return (
    <div className="space-y-3">
      <button className="btn-quiet !px-2" onClick={onBack}><ArrowLeft size={18} strokeWidth={1.75} /> Back to ingredients</button>
      <label className="relative block">
        <span className="sr-only">Search foods</span>
        <Search size={18} strokeWidth={1.75} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-faint" />
        <input className="field !pl-10" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. chicken breast roasted" />
      </label>
      {debounced.length < 2 && <p className="text-[13px] text-faint">Type at least two letters.</p>}
      {results.data?.foods.length === 0 && <p className="text-[13px] text-muted">No foods found. Try a simpler word, like “chicken”.</p>}
      {results.isError && <p className="text-[13px] text-danger" role="alert">Search didn’t work. Is the laptop awake?</p>}
      <ul className="space-y-2">
        {results.data?.foods.map((f) => (
          <li key={f.food_ref}>
            <button className="row w-full p-3 text-left disabled:opacity-50" disabled={busy} onClick={() => onPick(f)}>
              <div className="font-medium">{f.name}</div>
              <div className="num text-[12px] text-muted">
                {Math.round(f.kcal)} kcal · {f.protein.toFixed(1)} g P · {f.carbs.toFixed(1)} g C · {f.fat.toFixed(1)} g F per 100 g
                {f.food_ref.startsWith('saved:') && ' · your food'}
              </div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
