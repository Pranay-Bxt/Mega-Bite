type Props = { eaten: number; allowance: number };

export function CalorieRing({ eaten, allowance }: Props) {
  const size = 188, stroke = 14, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const pct = allowance > 0 ? Math.min(1, eaten / allowance) : 0;
  const remaining = allowance - eaten;
  const over = remaining < 0;
  return (
    <div className="relative mx-auto grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        <circle
          className="ring-fill" cx={size / 2} cy={size / 2} r={r} fill="none"
          stroke={over ? 'var(--signal)' : 'var(--accent)'} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)}
          style={{ filter: `drop-shadow(0 0 8px ${over ? 'var(--signal)' : 'var(--accent-glow)'})` }}
        />
      </svg>
      <div className="absolute text-center" role="img" aria-label={`${Math.abs(remaining)} calories ${over ? 'over' : 'left'}`}>
        <div className="display text-[clamp(2.2rem,9vw,2.8rem)]">{Math.abs(remaining).toLocaleString()}</div>
        <div className="text-[13px] font-medium text-muted">{over ? 'kcal over' : 'kcal left'}</div>
      </div>
    </div>
  );
}
