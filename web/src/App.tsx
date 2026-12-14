import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, useApiMutation, useSettings, type Meal } from './api';
import { Toast } from './components/Toast';
import { LogSheet } from './components/LogSheet';
import { AnalyzeOverlay } from './components/AnalyzeOverlay';
import { TabBar, VIEWS } from './components/TabBar';
import { localDateStr } from './lib/dates';
import { logErrorMessage, rollToday } from './lib/logging';
import { Today } from './screens/Today';
import { Trends } from './screens/Trends';
import { SettingsScreen } from './screens/Settings';
import { HomeScreen } from './screens/Home';
import { GrowthScreen } from './screens/Growth';
import { MealEditSheet } from './components/MealEditSheet';
import { WorkoutSheet } from './components/WorkoutSheet';
import { WeightSheet } from './components/WeightSheet';

const FITNESS = VIEWS.findIndex((v) => v.id === 'fitness');
const GROWTH = VIEWS.findIndex((v) => v.id === 'growth');
const SETTINGS = VIEWS.findIndex((v) => v.id === 'settings');

export default function App() {
  const [today, setToday] = useState(() => localDateStr(new Date()));
  const [date, setDate] = useState(today);

  // The PWA can sit suspended overnight: when the day changes, move a 'today' view along with it.
  useEffect(() => {
    const check = () => {
      const now = localDateStr(new Date());
      setToday((prev) => {
        if (prev !== now) setDate((d) => rollToday(d, prev, now));
        return now;
      });
    };
    document.addEventListener('visibilitychange', check);
    const t = setInterval(check, 60_000);
    return () => { document.removeEventListener('visibilitychange', check); clearInterval(t); };
  }, []);
  const [active, setActive] = useState(0);
  const views = useRef<HTMLDivElement>(null);
  const fitnessView = useRef<HTMLElement | null>(null);
  const settings = useSettings();

  const [log, setLog] = useState<{ open: boolean; photo: File | null; at: Date }>({ open: false, photo: null, at: new Date() });
  const [editing, setEditing] = useState<Meal | null>(null);
  const [workoutOpen, setWorkoutOpen] = useState(false);
  const [weightOpen, setWeightOpen] = useState(false);

  // keep the tab bar in sync with native horizontal scrolling
  useEffect(() => {
    const el = views.current!;
    const on = () => setActive(Math.round(el.scrollLeft / el.clientWidth));
    el.addEventListener('scroll', on, { passive: true });
    return () => el.removeEventListener('scroll', on);
  }, []);

  const select = useCallback((i: number) => {
    const el = views.current!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
  }, []);

  const closeLog = useCallback(() => setLog((l) => ({ ...l, open: false })), []);

  // One-tap "log again": show today, and offer Undo for a few seconds.
  const [analyzing, setAnalyzing] = useState<{ meal: Meal; photo: File } | null>(null);
  const onPhotoSent = useCallback((meal: Meal, photo: File) => {
    setDate(meal.date_str); select(FITNESS); fitnessView.current?.scrollTo({ top: 0 }); setAnalyzing({ meal, photo });
  }, [select]);
  const closeAnalyzing = useCallback(() => setAnalyzing(null), []);
  const [logged, setLogged] = useState<Meal | null>(null);
  const clearLogged = useCallback(() => setLogged(null), []);
  // Opening a day shows the top of Fitness, where that day's meals are.
  const openDay = useCallback((d: string) => { setDate(d); select(FITNESS); fitnessView.current?.scrollTo({ top: 0 }); }, [select]);
  const onLogged = useCallback((m: Meal) => { setDate(m.date_str); select(FITNESS); fitnessView.current?.scrollTo({ top: 0 }); setLogged(m); }, [select]);
  const [notice, setNotice] = useState<string | null>(null);
  const clearNotice = useCallback(() => setNotice(null), []);
  const undo = useApiMutation(async (id: number) => {
    try { await api.deleteMeal(id); } catch (e) { if (!(e instanceof ApiError && e.status === 404)) throw e; }
  });

  return (
    <>
      <main ref={views} className="views">
        {VIEWS.map((v, i) => (
          <section key={v.id} ref={v.id === 'fitness' ? fitnessView : undefined} className="view" aria-label={v.label} aria-hidden={active !== i} inert={active !== i ? true : undefined}>
            {v.id === 'home' && (
              <HomeScreen today={today} onOpenGrowth={() => select(GROWTH)} onOpenSettings={() => select(SETTINGS)}
                onOpenDay={openDay} />
            )}
            {v.id === 'fitness' && (
              <>
                <Today
                  date={date} today={today} setDate={setDate}
                  onOpenMeal={setEditing} onAddWorkout={() => setWorkoutOpen(true)} onWeight={() => setWeightOpen(true)}
                />
                <Trends embedded today={today} onOpenDay={openDay} onOpenSettings={() => select(SETTINGS)} />
              </>
            )}
            {v.id === 'growth' && <GrowthScreen today={today} />}
            {v.id === 'settings' && <SettingsScreen />}
          </section>
        ))}
      </main>

      <TabBar
        active={active}
        onSelect={select}
        onPhoto={(photo) => { select(FITNESS); setLog({ open: true, photo, at: new Date() }); }}
        onText={() => { select(FITNESS); setLog({ open: true, photo: null, at: new Date() }); }}
      />

      <LogSheet
        open={log.open} onClose={closeLog} photo={log.photo} capturedAt={log.at} chips={settings.data?.chips ?? []}
        today={today} onLogged={onLogged} onPhotoSent={onPhotoSent}
      />
      {analyzing && <AnalyzeOverlay key={analyzing.meal.id} meal={analyzing.meal} photo={analyzing.photo} onClose={closeAnalyzing} />}
      <MealEditSheet meal={editing} onClose={() => setEditing(null)} onLogged={onLogged} />
      <Toast
        key={logged?.id ?? 'none'}
        text={logged ? `Logged ${logged.food_summary} · ${logged.calories} kcal` : null}
        actionLabel="Undo" onDone={clearLogged}
        onAction={() => logged && undo.mutate(logged.id, { onError: (e) => setNotice(`Couldn't undo, so the meal is still logged. ${logErrorMessage(e)}`) })}
      />
      <Toast text={notice} onDone={clearNotice} ms={8000} />
      <WorkoutSheet open={workoutOpen} onClose={() => setWorkoutOpen(false)} date={date} />
      <WeightSheet open={weightOpen} onClose={() => setWeightOpen(false)} date={date} />
    </>
  );
}
