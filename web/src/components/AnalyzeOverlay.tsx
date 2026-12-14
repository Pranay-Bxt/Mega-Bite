import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDay, type Meal } from '../api';
import { holdRing, useCountUp } from '../lib/countup';

type Props = { meal: Meal; photo: File; onClose: () => void };
type Stage = 'scan' | 'result' | 'fly' | 'failed';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Shown after a photo is sent: the photo floats as a tilted 3D card while a blue scan
 * sweeps it. When the analysis lands, the card settles, the calories count up, and the
 * number flies into the calorie ring, which then counts to the new total.
 * Tapping outside closes it; the meal keeps analysing in the background either way.
 */
export function AnalyzeOverlay({ meal, photo, onClose }: Props) {
  const url = useMemo(() => URL.createObjectURL(photo), [photo]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const day = useDay(meal.date_str);
  const live = day.data?.meals.find((m) => m.id === meal.id) ?? meal;
  const [stage, setStage] = useState<Stage>('scan');
  const [secs, setSecs] = useState(0);
  const kcalEl = useRef<HTMLDivElement>(null);
  const shown = useCountUp(stage === 'scan' ? 0 : live.calories, 1100);

  // Hold the ring on the old total until the number lands in it.
  useEffect(() => { holdRing(true); return () => holdRing(false); }, []);
  useEffect(() => {
    if (stage !== 'scan') return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [stage]);
  useEffect(() => {
    if (stage === 'scan' && live.status === 'ready') setStage('result');
    if (stage === 'scan' && live.status === 'failed') { setStage('failed'); holdRing(false); }
  }, [live.status, stage]);
  useEffect(() => {
    if (stage !== 'result') return;
    const t = setTimeout(() => setStage('fly'), reduce() ? 1400 : 2300);
    return () => clearTimeout(t);
  }, [stage]);
  useEffect(() => {
    if (stage !== 'fly') return;
    const ring = document.querySelector('[data-calorie-ring]')?.getBoundingClientRect();
    const el = kcalEl.current;
    if (!ring || !el || reduce()) { holdRing(false); onClose(); return; }
    const from = el.getBoundingClientRect();
    const dx = ring.left + ring.width / 2 - (from.left + from.width / 2);
    const dy = ring.top + ring.height / 2 - (from.top + from.height / 2);
    const a = el.animate(
      [{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px, ${dy}px) scale(0.3)`, opacity: 0.2 }],
      { duration: 750, easing: 'cubic-bezier(0.55, 0, 0.25, 1)', fill: 'forwards' },
    );
    let done = false;
    const finish = () => { if (done) return; done = true; holdRing(false); setTimeout(onClose, 250); };
    a.onfinish = finish;
    // If the phone pauses animations (app in the background), still finish.
    const safety = setTimeout(finish, 1600);
    return () => { a.onfinish = null; clearTimeout(safety); };
  }, [stage, onClose]);

  const close = () => { holdRing(false); onClose(); };

  return createPortal(
    <div className={`analyze ${stage === 'fly' ? 'analyze-out' : ''}`} role="dialog" aria-modal="true" aria-label="Analysing your meal" onClick={close}>
      <button className="story-close analyze-x" onClick={(e) => { e.stopPropagation(); close(); }} aria-label="Hide (it keeps analysing)">
        <X size={18} strokeWidth={1.75} />
      </button>
      <div className="analyze-stage" onClick={(e) => e.stopPropagation()}>
        <div className={`analyze-card ${stage !== 'scan' ? 'analyze-card-done' : ''}`}>
          <img src={url} alt="" />
          {stage === 'scan' && (
            <>
              <div className="analyze-grid" aria-hidden />
              <div className="analyze-beam" aria-hidden />
              <span className="analyze-corner tl" aria-hidden /><span className="analyze-corner tr" aria-hidden />
              <span className="analyze-corner bl" aria-hidden /><span className="analyze-corner br" aria-hidden />
            </>
          )}
        </div>
        <div className="analyze-floor" aria-hidden />

        <div className="analyze-text" aria-live="polite">
          {stage === 'scan' && (
            <>
              <p className="text-[17px] font-semibold">Analysing your meal<span className="analyze-dots" aria-hidden><i>.</i><i>.</i><i>.</i></span></p>
              <p className="num mt-1 text-[13px] text-muted">{secs} s</p>
              {secs >= 12 && <p className="mt-2 max-w-[260px] text-[13px] text-muted">The first photo after a break takes longer while the model wakes up.</p>}
            </>
          )}
          {(stage === 'result' || stage === 'fly') && (
            <>
              <div ref={kcalEl} className="display num text-[clamp(3rem,14vw,4rem)]">{shown.toLocaleString()}<span className="ml-1 text-[0.4em] font-medium text-muted">kcal</span></div>
              <p className="mt-1 text-[16px] font-semibold">{live.food_summary}</p>
              <p className="num mt-1 text-[13px] text-muted">{Math.round(live.protein_g)} g protein · {Math.round(live.carbs_g)} g carbs · {Math.round(live.fat_g)} g fat</p>
              <p className="mt-3 text-[13px] text-faint">Adding to today</p>
            </>
          )}
          {stage === 'failed' && (
            <>
              <p className="text-[17px] font-semibold">Couldn’t read this photo</p>
              <p className="mt-1 max-w-[280px] text-[13px] text-muted">It’s saved in today’s meals. Open it there to add the food by hand.</p>
              <button className="btn-primary mt-4" onClick={close}>OK</button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
