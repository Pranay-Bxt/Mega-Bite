import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Props = { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode };

/** Bottom sheet on phones, centred panel on wider screens. Esc and backdrop tap close it. */
export function Sheet({ open, onClose, title, children, footer }: Props) {
  const reduce = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  // Read through a ref so a parent re-rendering (e.g. while you type) doesn't re-run the focus effect.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    setTimeout(() => { if (!panel.current?.contains(document.activeElement)) panel.current?.focus(); }, 0);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open]);

  // Rendered on <body>: a sheet opened from inside a glass card would otherwise be trapped by the card's backdrop-filter.
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
          <motion.div
            className="absolute inset-0 bg-black/30"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
            className="glass relative flex max-h-[94dvh] w-full flex-col rounded-t-[32px] outline-none md:max-w-[520px] md:rounded-[32px]"
            initial={reduce ? { opacity: 0 } : { y: 40, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { y: 0, opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { y: 40, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            style={{ background: 'var(--paper)' }}
          >
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <h2 className="text-[17px] font-semibold">{title}</h2>
              <button className="btn-quiet !px-2.5" onClick={onClose} aria-label="Close">
                <X size={20} strokeWidth={1.75} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-4">{children}</div>
            {footer && <div className="px-5 pt-2 pb-[calc(env(safe-area-inset-bottom)+16px)]">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
