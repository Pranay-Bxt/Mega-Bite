import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { MealType } from './lib/mealType';

export type ItemSource = 'user_note' | 'ai_visual_estimate' | 'db' | 'ai_fallback' | 'manual';
export type MealItem = {
  name: string; display_label: string; state: 'cooked' | 'raw' | 'packaged'; grams: number; source: ItemSource;
  food_ref?: string; match_name?: string; calories: number; protein_g: number; carbs_g: number; fat_g: number;
};
export type Meal = {
  id: number; client_id: string; date_str: string; logged_at: string; meal_type: MealType; entry_mode: string;
  image_url: string | null; user_note: string | null; food_summary: string; items: MealItem[];
  calories: number; protein_g: number; carbs_g: number; fat_g: number; is_favorite: boolean;
  ai_confidence: 'high' | 'medium' | 'low' | null; status: 'analyzing' | 'ready' | 'failed'; error: string | null;
  rule_of_10: boolean;
};
export type ActivityType = 'football' | 'gym' | 'running' | 'walking' | 'custom';
export type Workout = {
  id: number; date_str: string; logged_at: string; activity_type: ActivityType; duration_mins: number;
  met_value: number | null; calories_burned: number; is_manual_override: boolean; notes: string | null;
};
export type Settings = {
  weightKg: number; dailyCalorieGoal: number; dailyProteinGoal: number; eatBackPct: 0 | 50 | 100;
  ollamaModel: string; chips: { label: string; text: string }[];
  metDefaults: Record<'football' | 'gym' | 'running' | 'walking', number>; targetDeficitKcal: number;
  sex: 'male' | 'female' | null; age: number | null; heightCm: number | null; activity: Activity | null;
  goalMode: GoalMode; maintenanceKcal: number | null; goalSetOn: string | null; goalStartKg: number | null;
  growthDailyMinutes: number; challengeStart: string | null; challengeDays: number; hideWeightHome: boolean;
  gymMinutes: number; footballMinutes: number;
};
export type GrowthGoal = { id: number; name: string; target_hours: number; hours: number; pct: number; hours_left: number; eta: string | null; done: boolean };
export type GrowthSession = { id: number; goal_id: number; goal_name: string; minutes: number; note: string | null; logged_at: string };
export type Growth = { goals: GrowthGoal[]; today_minutes: number; daily_target_minutes: number; sessions_today: GrowthSession[]; sessions_recent: (GrowthSession & { date_str: string })[] };
export type DayChecks = {
  date: string; greens: number;
  nutrition: { status: 'green' | 'off' | 'none'; kcal: number; allowance: number };
  training: { done: boolean; types: ActivityType[] };
  upskilling: { minutes: number; target: number; done: boolean };
};
export type Challenge = { start: string; days: number; day: number; status: 'upcoming' | 'active' | 'done'; full_days: number; grid: { date: string; greens: number }[] };
export type WeekDay = {
  date: string; future: boolean;
  nutrition: DayChecks['nutrition'] & { deficit: number | null };
  learning: { minutes: number; target: number; done: boolean; goals: { name: string; minutes: number }[] };
  training: { done: boolean; types: ActivityType[]; sessions: number; minutes: number };
};
export type HomeData = { today: DayChecks; challenge: Challenge | null; week: WeekDay[] };
export type Activity = 'desk' | 'feet' | 'physical';
export type GoalMode = 'cut' | 'maintain' | 'gain';
export type Pace = { days_per_kg: number; kg_per_week: number };
export type Goal = {
  today: string; weight_kg: number; weight_source: 'trend' | 'settings'; profile_complete: boolean; bmr: number | null; formula: number | null;
  measured: { kcal: number; tdee: number; logged_days: number } | { reason: string; logged_days: number };
  current: {
    mode: GoalMode; amount: number; goal: number; maintenance: number | null; set_on: string | null;
    start_kg: number | null; days_since: number | null; change_kg: number | null; pace: Pace | null;
  };
  check_in_due: boolean;
  suggestion: { maintenance: number; source: 'measured' | 'formula'; goal: number } | null;
};
export type MonthView = { year: number; month: number; days: DayBrief[]; logged_days: number; total_deficit: number | null; fat_kg: number | null };
export type FoodRef = { food_ref: string; name: string; kcal: number; protein: number; carbs: number; fat: number };
export type Totals = { calories: number; protein_g: number; carbs_g: number; fat_g: number };
export type Day = {
  date: string; settings: Settings; totals: Totals; exerciseKcal: number; allowance: number; remaining: number;
  meals: Meal[]; workouts: Workout[]; weight: { weight_kg: number; ema_kg: number } | null;
};

export type DayStatus = 'hit' | 'miss' | 'none';
export type DayBrief = {
  date: string; calories: number; protein_g: number; allowance: number; exercise_kcal: number;
  status: DayStatus; workouts: number; workout_types: ActivityType[]; weight_kg: number | null; ema_kg: number | null; deficit: number | null;
};
export type Week = {
  end: string; days: DayBrief[]; logged_days: number; workout_days: number; avg_calories: number;
  avg_protein_g: number; avg_under_allowance: number; weight_change_kg: number | null;
};
export type FoodDraft = {
  name: string; brand: string | null; default_serving_g: number;
  kcal_per_100g: number; protein_per_100g: number; carbs_per_100g: number; fat_per_100g: number;
  warning?: string;
};
export type SavedFood = FoodDraft & { id: number; created_at: string };
export type WeightPoint = { date_str: string; weight_kg: number; ema_kg: number };

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}
const jsonInit = (method: string, body: unknown): RequestInit => ({
  method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
});

export const api = {
  health: () => call<{ ok: boolean; ollama: boolean; model: string }>('/api/health'),
  day: (date: string) => call<Day>(`/api/day/${date}`),
  createMeal: (form: FormData) => call<{ meal: Meal }>('/api/meals', { method: 'POST', body: form }),
  patchMeal: (id: number, body: object) => call<{ meal: Meal }>(`/api/meals/${id}`, jsonInit('PATCH', body)),
  deleteMeal: (id: number) => call<void>(`/api/meals/${id}`, { method: 'DELETE' }),
  retryMeal: (id: number) => call<{ meal: Meal }>(`/api/meals/${id}/retry`, { method: 'POST' }),
  cloneMeal: (id: number, body: object) => call<{ meal: Meal }>(`/api/meals/${id}/clone`, jsonInit('POST', body)),
  usuals: (today: string) => call<{ meals: Meal[] }>(`/api/meals/usuals?today=${today}`),
  createWorkout: (body: object) => call<{ workout: Workout }>('/api/workouts', jsonInit('POST', body)),
  deleteWorkout: (id: number) => call<void>(`/api/workouts/${id}`, { method: 'DELETE' }),
  logWeight: (date_str: string, weight_kg: number) => call<{ ok: true }>('/api/weight', jsonInit('POST', { date_str, weight_kg })),
  searchFoods: (q: string) => call<{ foods: FoodRef[] }>(`/api/foods/search?q=${encodeURIComponent(q)}`),
  week: (end: string, today?: string) => call<Week>(`/api/week/${end}${today ? `?today=${today}` : ''}`),
  calendar: (year: number, month: number, today?: string) => call<MonthView>(`/api/calendar/${year}/${month}${today ? `?today=${today}` : ''}`),
  goal: (today: string) => call<Goal>(`/api/goal?today=${today}`),
  applyGoal: (body: { maintenance: number; mode: GoalMode; amount: number; today: string }) => call<Goal>('/api/goal/apply', jsonInit('POST', body)),
  weight: (days: number) => call<{ series: WeightPoint[] }>(`/api/weight?days=${days}`),
  scanLabel: (form: FormData) => call<{ draft: FoodDraft }>('/api/foods/scan-label', { method: 'POST', body: form }),
  savedFoods: () => call<{ foods: SavedFood[] }>('/api/foods/saved'),
  saveFood: (f: FoodDraft) => call<{ food: SavedFood }>('/api/foods', jsonInit('POST', f)),
  deleteFood: (id: number) => call<void>(`/api/foods/saved/${id}`, { method: 'DELETE' }),
  growth: (today: string) => call<Growth>(`/api/growth?today=${today}`),
  createGoal: (b: { name: string; target_hours: number }) => call<{ goal: { id: number } }>('/api/growth/goals', jsonInit('POST', b)),
  patchGoal: (id: number, b: { name?: string; target_hours?: number }) => call<unknown>(`/api/growth/goals/${id}`, jsonInit('PATCH', b)),
  deleteGoal: (id: number) => call<void>(`/api/growth/goals/${id}`, { method: 'DELETE' }),
  logSession: (b: { goal_id: number; date_str: string; minutes: number; note?: string; logged_at: string }) => call<unknown>('/api/growth/sessions', jsonInit('POST', b)),
  deleteSession: (id: number) => call<void>(`/api/growth/sessions/${id}`, { method: 'DELETE' }),
  home: (today: string) => call<HomeData>(`/api/home?today=${today}`),
  settings: () => call<{ settings: Settings }>('/api/settings'),
  saveSettings: (patch: Partial<Settings>) => call<{ settings: Settings }>('/api/settings', jsonInit('PUT', patch)),
};

/** Polls every 3 s only while a meal on this day is still being analyzed (and the app is visible). */
export function useDay(date: string) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['day', date],
    queryFn: () => api.day(date),
    refetchInterval: (q) => (q.state.data?.meals.some((m) => m.status === 'analyzing') ? 3000 : false),
    refetchIntervalInBackground: false,
  });
  // When a meal finishes analysing, Home, the week strip and calendars need its calories too.
  const analyzing = q.data?.meals.filter((m) => m.status === 'analyzing').length ?? 0;
  const prev = useRef(analyzing);
  useEffect(() => {
    if (analyzing < prev.current) for (const k of ['home', 'week', 'calendar', 'goal']) void qc.invalidateQueries({ queryKey: [k] });
    prev.current = analyzing;
  }, [analyzing, qc]);
  return q;
}

export function useWeek(end: string) {
  return useQuery({ queryKey: ['week', end], queryFn: () => api.week(end, end) });
}
export function useCalendar(year: number, month: number, today?: string) {
  return useQuery({ queryKey: ['calendar', year, month, today], queryFn: () => api.calendar(year, month, today) });
}
export function useWeightSeries(days: number) {
  return useQuery({ queryKey: ['weight', days], queryFn: async () => (await api.weight(days)).series });
}

export function useGoal(today: string) {
  return useQuery({ queryKey: ['goal', today], queryFn: () => api.goal(today) });
}

export function useGrowth(today: string) {
  return useQuery({ queryKey: ['growth', today], queryFn: () => api.growth(today) });
}
export function useHome(today: string) {
  return useQuery({ queryKey: ['home', today], queryFn: () => api.home(today) });
}

export function useSavedFoods() {
  return useQuery({ queryKey: ['saved-foods'], queryFn: async () => (await api.savedFoods()).foods });
}

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: async () => (await api.settings()).settings });
}

/** Starred and recently repeated meals, for one-tap logging. */
export function useUsuals(today: string, enabled: boolean) {
  return useQuery({ queryKey: ['usuals', today], queryFn: async () => (await api.usuals(today)).meals, enabled, staleTime: 30_000 });
}

/** Mutation that refreshes day views and settings when it succeeds. */
export function useApiMutation<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['day'] });
      void qc.invalidateQueries({ queryKey: ['settings'] });
      void qc.invalidateQueries({ queryKey: ['usuals'] });
      for (const k of ['week', 'calendar', 'weight', 'saved-foods', 'goal', 'growth', 'home']) void qc.invalidateQueries({ queryKey: [k] });
    },
  });
}
