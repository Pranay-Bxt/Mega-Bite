import { motion, useReducedMotion } from 'motion/react';
import { ImageOff, Loader2, RotateCw, Type } from 'lucide-react';
import type { Meal } from '../api';

type Props = { meal: Meal; onOpen: () => void; onRetry: () => void };

export const needsCheck = (m: Meal) =>
  m.status === 'ready' && (m.ai_confidence === 'low' || m.items.some((i) => i.source === 'ai_fallback'));

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function MealCard({ meal, onOpen, onRetry }: Props) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      layout={!reduce}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="row flex items-center gap-3 p-2.5 pr-4"
    >
      <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={onOpen} disabled={meal.status === 'analyzing'}
        aria-label={`${meal.food_summary}, ${meal.calories} kcal. Edit`}>
        <Thumb meal={meal} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-semibold">{meal.status === 'analyzing' && meal.user_note ? meal.user_note : meal.food_summary}</span>
            {needsCheck(meal) && <span className="h-2 w-2 shrink-0 rounded-full bg-signal" title="Worth a quick check" aria-label="Worth a quick check" />}
          </div>
          <div className="flex items-center gap-2 text-[13px] text-muted">
            <span className="capitalize">{meal.meal_type}</span>
            <span aria-hidden>·</span>
            <span className="num">{time(meal.logged_at)}</span>
            {meal.rule_of_10 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-track px-2 py-0.5 text-[11px] font-semibold text-ink">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--accent)', boxShadow: '0 0 6px var(--accent-glow)' }} />
                High protein
              </span>
            )}
          </div>
        </div>
      </button>
      <div className="text-right">
        {meal.status === 'analyzing' && (
          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted">
            <Loader2 size={16} strokeWidth={1.75} className="animate-spin" /> Analyzing
          </span>
        )}
        {meal.status === 'failed' && (
          <button className="btn-quiet !min-h-[44px] !text-danger" onClick={onRetry}>
            <RotateCw size={16} strokeWidth={1.75} /> Retry
          </button>
        )}
        {meal.status === 'ready' && (
          <>
            <div className="num font-semibold">{meal.calories}</div>
            <div className="num text-[12px] text-muted">{Math.round(meal.protein_g)} g P</div>
          </>
        )}
      </div>
    </motion.li>
  );
}

function Thumb({ meal }: { meal: Meal }) {
  const cls = 'h-14 w-14 shrink-0 rounded-2xl object-cover';
  if (meal.image_url) return <img src={meal.image_url} alt="" className={cls} loading="lazy" />;
  return (
    <div className={`${cls} grid place-items-center bg-track text-muted`}>
      {meal.entry_mode !== 'photo' ? <Type size={20} strokeWidth={1.75} /> : <ImageOff size={20} strokeWidth={1.75} />}
    </div>
  );
}
