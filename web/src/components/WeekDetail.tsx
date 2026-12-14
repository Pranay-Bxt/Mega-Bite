import { BookOpen, Check, Dumbbell, Footprints, Utensils, Volleyball } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ActivityType, WeekDay } from '../api';
import { kcalCell, kcalLine, learnCell, learnLine, trainLine } from '../lib/weekdetail';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dowOf = (d: string) => DOW[new Date(`${d}T12:00:00Z`).getUTCDay()];

function ActIcon({ t, size = 14 }: { t: ActivityType; size?: number }) {
  if (t === 'gym') return <Dumbbell size={size} strokeWidth={2} />;
  if (t === 'football') return <Volleyball size={size} strokeWidth={2} />;
  return <Footprints size={size} strokeWidth={2} />;
}

/** A small value in a day column, with a green tick when that day's goal was met. */
function Cell({ done, children, label }: { done: boolean; children: ReactNode; label: string }) {
  return (
    <span className="wk-cell" aria-label={`${label}${done ? ', done' : ''}`}>
      <span className="num truncate">{children}</span>
      {done && <span className="wk-tick" aria-hidden><Check size={9} strokeWidth={3.5} /></span>}
    </span>
  );
}

/**
 * This week as a plain calendar: each day's date, and under it the calorie deficit,
 * learning time and training, each with a green tick when met. Tapping a day shows
 * it in words below (unless `compact`, used in the Story view).
 */
export function WeekDetail({ days, today, compact = false }: { days: WeekDay[]; today: string; compact?: boolean }) {
  const [picked, setPicked] = useState(today);
  const sel = days.find((d) => d.date === picked) ?? days.find((d) => d.date === today) ?? days[0];
  if (!days.length) return null;

  return (
    <div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((d) => {
          const on = !compact && d.date === sel?.date;
          const Tag = compact ? 'div' : 'button';
          return (
            <Tag
              key={d.date}
              {...(compact ? {} : { onClick: () => setPicked(d.date), 'aria-pressed': on })}
              className={`wk-day ${on ? 'wk-day-on' : ''} ${d.date === today ? 'wk-today' : ''} ${d.future ? 'opacity-40' : ''}`}
              aria-label={`${dowOf(d.date)} ${Number(d.date.slice(8))}`}
            >
              <span className="text-[11px] text-muted">{dowOf(d.date)}</span>
              <span className="num text-[15px] font-semibold leading-tight">{Number(d.date.slice(8))}</span>
              {!d.future ? (
                <span className="mt-1.5 flex w-full flex-col gap-1">
                  <Cell done={d.nutrition.status === 'green'} label="Calories">{kcalCell(d.nutrition)}</Cell>
                  <Cell done={d.learning.done} label="Learning">{learnCell(d.learning)}</Cell>
                  <Cell done={d.training.done} label="Training">
                    {d.training.types[0] ? <span className="inline-flex"><ActIcon t={d.training.types[0]} size={13} /></span> : '—'}
                  </Cell>
                </span>
              ) : (
                <span className="mt-1.5 h-[76px]" aria-hidden />
              )}
            </Tag>
          );
        })}
      </div>

      {!compact && sel && (
        <div className="mt-3 border-t border-line pt-3" aria-live="polite">
          <p className="mb-2 text-[13px] font-medium text-muted">
            {new Date(`${sel.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          {sel.future ? (
            <p className="text-[14px] text-muted">Still to come.</p>
          ) : (
            <ul className="space-y-2">
              <Line icon={<Utensils size={15} strokeWidth={1.75} />} done={sel.nutrition.status === 'green'} text={kcalLine(sel.nutrition) + (sel.date === today && sel.nutrition.status !== 'none' ? ' so far' : '')} />
              <Line icon={<BookOpen size={15} strokeWidth={1.75} />} done={sel.learning.done} text={learnLine(sel.learning)} />
              <Line
                icon={sel.training.types[0] ? <ActIcon t={sel.training.types[0]} size={15} /> : <Dumbbell size={15} strokeWidth={1.75} />}
                done={sel.training.done} text={trainLine(sel.training)}
              />
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function Line({ icon, text, done }: { icon: ReactNode; text: string; done: boolean }) {
  return (
    <li className="flex items-center gap-3 text-[14px]">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-track text-muted" aria-hidden>{icon}</span>
      <span className="min-w-0 flex-1">{text}</span>
      <span className={`grid size-5 shrink-0 place-items-center rounded-full ${done ? '' : 'border border-line'}`}
        style={done ? { background: 'var(--chart-hit)', color: 'var(--paper)' } : undefined} aria-label={done ? 'done' : 'not done'} role="img">
        {done && <Check size={12} strokeWidth={3} />}
      </span>
    </li>
  );
}
