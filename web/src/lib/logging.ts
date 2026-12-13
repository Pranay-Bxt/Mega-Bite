import { ApiError } from '../api';
import { newClientId } from './compress';
import { localDateStr, localIsoWithOffset } from './dates';
import { defaultMealType, type MealType } from './mealType';

/** One draft per opened log sheet: every retry of it reuses the same client_id, so the server dedupes. */
export type LogDraft = { clientId: string; capturedAt: Date };
export const startLogDraft = (capturedAt: Date): LogDraft => ({ clientId: newClientId(), capturedAt });

export function buildMealForm(draft: LogDraft, f: { mealType: MealType; note: string; image: Blob | null }): FormData {
  const form = new FormData();
  form.append('client_id', draft.clientId);
  form.append('entry_mode', f.image ? 'photo' : 'text');
  form.append('meal_type', f.mealType);
  form.append('logged_at', localIsoWithOffset(draft.capturedAt));
  form.append('date_str', localDateStr(draft.capturedAt));
  if (f.note.trim()) form.append('user_note', f.note.trim());
  if (f.image) form.append('image', f.image, 'meal.jpg');
  return form;
}

export function logErrorMessage(e: unknown): string {
  if (e instanceof ApiError && e.status < 500) return e.message;
  return "Couldn't reach your laptop. Check it's awake and on Tailscale, then try again.";
}

/** When the calendar day changes while the app sleeps, a view that showed "today" follows it. */
export const rollToday = (viewDate: string, prevToday: string, newToday: string) =>
  viewDate === prevToday ? newToday : viewDate;

export type CloneBody = { client_id: string; date_str: string; logged_at: string; meal_type: MealType };

/** Body for "log this meal again": today, now, meal type from the time of day, a fresh id per tap. */
export function cloneBody(now: Date): CloneBody {
  return { client_id: newClientId(), date_str: localDateStr(now), logged_at: localIsoWithOffset(now), meal_type: defaultMealType(now) };
}

/**
 * One request body per source meal until it succeeds, so a retry after a lost reply reuses the same
 * client_id and the server returns the copy it already made instead of logging a second one.
 */
export function cloneIds(maxAgeMs = 3 * 60_000) {
  const pending = new Map<number, { body: CloneBody; at: number }>();
  return {
    body(sourceId: number, now: Date): CloneBody {
      const p = pending.get(sourceId);
      // A retry only makes sense shortly after the failed tap, and never across midnight.
      if (p && now.getTime() - p.at <= maxAgeMs && p.body.date_str === localDateStr(now)) return p.body;
      const body = cloneBody(now);
      pending.set(sourceId, { body, at: now.getTime() });
      return body;
    },
    done(sourceId: number) { pending.delete(sourceId); },
  };
}
export const pendingClones = cloneIds();
