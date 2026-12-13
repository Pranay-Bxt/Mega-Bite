# Mega-Bite — Milestone 2b (Repeat Meals) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Re-log a usual meal in one tap with no model call, and log any past meal again.
**Architecture:** Server clones a ready meal (DB row + photo copy) idempotently and lists "usuals"; the web type sheet shows usuals as chips with an Undo toast; the edit sheet gets "Log again".
**Tech Stack:** existing Hono/better-sqlite3/zod/vitest server and React/TanStack Query web.
**Spec:** `docs/specs/2026-12-12-mega-bite-design.md` §5.16.

## Global Constraints
- Clones never call Ollama and are `status='ready'` immediately.
- A clone owns its own photo file; deleting either meal never breaks the other.
- No mention of Claude anywhere; no AI co-author trailers.

## Review Focus
1. Double tap / retried clone with the same client_id → one meal (Task 1 test).
2. Deleting the original after cloning → clone's photo still served (Task 1 test).
3. Cloning an analyzing/failed meal → 409, nothing created (Task 1 test).
4. Usuals with no meals, only one day of a meal, or a starred meal that was deleted → sensible lists, no errors (Task 2 tests).
5. Undo after the toast disappears / double Undo → no crash, second delete is a harmless 404 (Task 3: client ignores 404).

### Task 1: Clone endpoint
**Files:** Modify `server/src/meals/repo.ts` (`cloneMeal`), `server/src/meals/routes.ts`; Test `server/test/clone.test.ts`.
**Interfaces:** `cloneMeal(db, uploadsDir, sourceId, t: {client_id, date_str, logged_at, meal_type}): {meal, created} | 'not_found' | 'not_ready'`.
- [ ] Tests: clones items/totals/summary as ready with entry_mode 'clone' and is_favorite false; no job row; same client_id twice → 201 then 200, one row; photo copied to a new path and still served after the original is deleted; analyzing source → 409; unknown → 404; bad body → 400.
- [ ] FAIL → implement → PASS → commit `feat: clone a meal to log it again`.

### Task 2: Usuals endpoint
**Files:** `server/src/meals/repo.ts` (`listUsuals`), routes; Test `server/test/usuals.test.ts`.
- [ ] Tests: empty → []; starred first newest-first; a meal repeated on 2 days in 14 appears once (newest instance); a meal on only one day doesn't; repeats older than 14 days don't; a starred meal's signature isn't repeated by its recent copies; limit 8; bad `today` → 400.
- [ ] FAIL → implement → PASS → commit `feat: list usual meals`.

### Task 3: Phone UI
**Files:** `web/src/api.ts`, `web/src/lib/logging.ts` (`cloneBody(now)`), `web/src/components/LogSheet.tsx` (usuals row), `web/src/components/Toast.tsx`, `web/src/components/MealEditSheet.tsx` (Log again), `web/src/App.tsx`; Test `web/src/lib/logging.test.ts`.
- [ ] Test: `cloneBody(now)` → today's local date, local ISO time, time-of-day meal type, a fresh UUID each call.
- [ ] Implement; build; browser check at 375×812: tap a usual → toast → Undo removes it; Log again from a past day lands on today.
- [ ] Commit `feat: one-tap usual meals and log again`.
