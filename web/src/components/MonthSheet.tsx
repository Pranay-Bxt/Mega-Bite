import { useEffect, useState } from 'react';
import { MonthCalendar } from './MonthCalendar';
import { Sheet } from './Sheet';

type Props = { open: boolean; onClose: () => void; date: string; today: string; onOpenDay: (d: string) => void };

export function MonthSheet({ open, onClose, date, today, onOpenDay }: Props) {
  const [ym, setYm] = useState(() => ({ y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)) }));
  // Each time it opens, start on the month of the day you're looking at.
  useEffect(() => { if (open) setYm({ y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)) }); }, [open, date]);
  return (
    <Sheet open={open} onClose={onClose} title="Month">
      <MonthCalendar year={ym.y} month={ym.m} today={today} onMonth={(y, m) => setYm({ y, m })}
        onOpenDay={(d) => { onOpenDay(d); onClose(); }} />
    </Sheet>
  );
}
