import { Camera, Flame, House, PenLine, Settings2, Sprout } from 'lucide-react';
import { useRef } from 'react';

export const VIEWS = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'fitness', label: 'Fitness', icon: Flame },
  { id: 'growth', label: 'Growth', icon: Sprout },
  { id: 'settings', label: 'Settings', icon: Settings2 },
] as const;

type Props = { active: number; onSelect: (i: number) => void; onPhoto: (f: File) => void; onText: () => void };

export function TabBar({ active, onSelect, onPhoto, onText }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-center justify-center gap-3 px-4 pb-[calc(env(safe-area-inset-bottom)+14px)]">
      <nav className="glass pointer-events-auto flex rounded-full p-1.5" aria-label="Views">
        {VIEWS.map((v, i) => {
          const Icon = v.icon;
          const on = active === i;
          return (
            <button
              key={v.id}
              onClick={() => onSelect(i)}
              aria-current={on ? 'page' : undefined}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-[13px] font-bold transition-colors duration-200 ${on ? 'bg-ink text-paper' : 'text-muted'}`}
            >
              <Icon size={18} strokeWidth={1.75} />
              <span className={on ? '' : 'sr-only sm:not-sr-only'}>{v.label}</span>
            </button>
          );
        })}
      </nav>
      <button className="glass pointer-events-auto grid h-12 w-12 place-items-center rounded-full text-ink" onClick={onText} aria-label="Log by typing">
        <PenLine size={20} strokeWidth={1.75} />
      </button>
      <button className="btn-primary camera-btn pointer-events-auto" onClick={() => input.current?.click()} aria-label="Log a meal photo">
        <Camera size={26} strokeWidth={1.75} />
      </button>
      <input
        ref={input} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onPhoto(f);
        }}
      />
    </div>
  );
}
