import { describe, it, expect } from 'vitest';
import { ApiError } from '../api';
import { buildMealForm, logErrorMessage, rollToday, startLogDraft } from './logging';

describe('log drafts', () => {
  it('a retry of the same draft reuses the client_id', () => {
    const draft = startLogDraft(new Date(2026, 11, 12, 13, 0));
    const f1 = buildMealForm(draft, { mealType: 'lunch', note: 'x', image: null });
    const f2 = buildMealForm(draft, { mealType: 'lunch', note: 'x', image: null });
    expect(f1.get('client_id')).toBe(f2.get('client_id'));
  });
  it('a new draft gets a new client_id', () => {
    const at = new Date(2026, 11, 12, 13, 0);
    expect(startLogDraft(at).clientId).not.toBe(startLogDraft(at).clientId);
  });
  it('form carries the capture day and time', () => {
    const f = buildMealForm(startLogDraft(new Date(2026, 11, 12, 23, 50)), { mealType: 'snack', note: '  2 eggs ', image: null });
    expect(f.get('date_str')).toBe('2026-12-12');
    expect(f.get('entry_mode')).toBe('text');
    expect(f.get('user_note')).toBe('2 eggs');
  });
});

describe('logErrorMessage', () => {
  it('shows the server message for client errors', () => {
    expect(logErrorMessage(new ApiError(413, 'image too large'))).toBe('image too large');
  });
  it('blames the connection for network and server failures', () => {
    expect(logErrorMessage(new TypeError('Failed to fetch'))).toMatch(/reach your laptop/);
    expect(logErrorMessage(new ApiError(502, 'bad gateway'))).toMatch(/reach your laptop/);
  });
});

describe('rollToday', () => {
  it('moves a view that was on the old today to the new today', () => {
    expect(rollToday('2026-12-12', '2026-12-12', '2026-12-13')).toBe('2026-12-13');
  });
  it('leaves a deliberately chosen past day alone', () => {
    expect(rollToday('2026-12-10', '2026-12-12', '2026-12-13')).toBe('2026-12-10');
  });
});
