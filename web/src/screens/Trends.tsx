import { LineChart } from 'lucide-react';

export function Trends() {
  return (
    <div className="view-inner">
      <h1 className="display mb-4 text-[clamp(1.5rem,6vw,1.9rem)]">Trends</h1>
      <div className="glass card p-6 text-center">
        <LineChart size={28} strokeWidth={1.75} className="mx-auto mb-3 text-muted" />
        <p className="font-medium">Weight trend and weekly charts arrive in the next update.</p>
        <p className="mt-1 text-[13px] text-muted">Keep logging your morning weight so there’s data ready for them.</p>
      </div>
    </div>
  );
}
