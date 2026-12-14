import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

/** The number shown at progress t (0..1) of a count from `from` to `to`, easing out. */
export function countAt(from: number, to: number, t: number): number {
  const p = Math.min(1, Math.max(0, t));
  return Math.round(from + (to - from) * (1 - (1 - p) ** 3));
}

const reduce = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Shows `value`, counting to it over `ms` whenever it changes (instant with reduce motion). */
export function useCountUp(value: number, ms = 700): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (from.current === value || reduce()) { from.current = value; setShown(value); return; }
    const start = performance.now(), a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = (now - start) / ms;
      setShown(countAt(a, value, t));
      if (t < 1) raf = requestAnimationFrame(tick); else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = value; };
  }, [value, ms]);
  return shown;
}

/* The calorie ring holds its number while a meal's calories are flying into it. */
let held = false;
const subs = new Set<() => void>();
export function holdRing(on: boolean) { held = on; subs.forEach((f) => f()); }
export function useRingHeld() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => held);
}
