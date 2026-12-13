import { useEffect } from 'react';

type Props = {
  text: string | null;
  actionLabel?: string;
  onAction?: () => void;
  onDone: () => void;
  ms?: number;
};

/** A short status message above the tab bar, with one optional action (e.g. Undo). */
export function Toast({ text, actionLabel, onAction, onDone, ms = 5000 }: Props) {
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(onDone, ms);
    return () => clearTimeout(t);
  }, [text, ms, onDone]);

  if (!text) return null;
  return (
    <div className="toast glass" role="status" aria-live="polite">
      <span className="min-w-0 flex-1 truncate">{text}</span>
      {actionLabel && onAction && (
        <button className="btn-quiet !min-h-[44px] !px-3 font-semibold text-accent" onClick={() => { onAction(); onDone(); }}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
