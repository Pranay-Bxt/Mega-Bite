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

describe('cloneBody', () => {
  it('logs to the local day and time, with the time-of-day meal type and a fresh id', async () => {
    const { cloneBody } = await import('./logging');
    const at = new Date(2026, 11, 13, 19, 30);
    const a = cloneBody(at);
    expect(a).toMatchObject({ date_str: '2026-12-13', meal_type: 'dinner' });
    expect(a.logged_at).toMatch(/^2026-12-13T19:30:00[+-]\d\d:\d\d$/);
    expect(a.client_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(cloneBody(at).client_id).not.toBe(a.client_id);
    expect(cloneBody(new Date(2026, 11, 13, 8, 0)).meal_type).toBe('breakfast');
  });
});

describe('clone ids', () => {
  it('reuses the id for a retry of the same meal until it succeeds', async () => {
    const { cloneIds } = await import('./logging');
    const ids = cloneIds();
    const a = ids.body(7, new Date(2026, 11, 13, 9));
    expect(ids.body(7, new Date(2026, 11, 13, 9, 1)).client_id).toBe(a.client_id); // retry after a lost reply
    expect(ids.body(8, new Date()).client_id).not.toBe(a.client_id);
    ids.done(7);
    expect(ids.body(7, new Date()).client_id).not.toBe(a.client_id); // a new tap after success is a new copy
  });
});

describe('clone ids expire', () => {
  it('starts a fresh copy after a few minutes or on a new day', async () => {
    const { cloneIds } = await import('./logging');
    const ids = cloneIds();
    const a = ids.body(7, new Date(2026, 11, 13, 23, 50));
    expect(ids.body(7, new Date(2026, 11, 13, 23, 51)).client_id).toBe(a.client_id);
    expect(ids.body(7, new Date(2026, 11, 14, 0, 1)).date_str).toBe('2026-12-14');
    const b = ids.body(9, new Date(2026, 11, 13, 8, 0));
    expect(ids.body(9, new Date(2026, 11, 13, 12, 0)).client_id).not.toBe(b.client_id);
  });
});
