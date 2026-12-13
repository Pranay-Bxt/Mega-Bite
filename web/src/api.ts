import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
};
export type FoodRef = { food_ref: string; name: string; kcal: number; protein: number; carbs: number; fat: number };
export type Totals = { calories: number; protein_g: number; carbs_g: number; fat_g: number };
export type Day = {
  date: string; settings: Settings; totals: Totals; exerciseKcal: number; allowance: number; remaining: number;
  meals: Meal[]; workouts: Workout[]; weight: { weight_kg: number; ema_kg: number } | null;
};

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
  settings: () => call<{ settings: Settings }>('/api/settings'),
  saveSettings: (patch: Partial<Settings>) => call<{ settings: Settings }>('/api/settings', jsonInit('PUT', patch)),
};

/** Polls every 3 s only while a meal on this day is still being analyzed (and the app is visible). */
export function useDay(date: string) {
  return useQuery({
    queryKey: ['day', date],
    queryFn: () => api.day(date),
    refetchInterval: (q) => (q.state.data?.meals.some((m) => m.status === 'analyzing') ? 3000 : false),
    refetchIntervalInBackground: false,
  });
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
    },
  });
}
