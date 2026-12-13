# Growth, Daily Checks and Home Overview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Growth goals with hours, three daily checks, a 30-day challenge and a shareable Home overview with a training calendar.
**Architecture:** `server/src/growth/` (repo + routes), `server/src/home/` (daily checks, challenge, home payload); settings migration 0007. Web: four tabs; `screens/Home.tsx`, `screens/Growth.tsx`, Fitness = Today + embedded Trends.
**Spec:** `docs/specs/2026-12-12-mega-bite-design.md` §5.18

## Global Constraints
- Nutrition green = ±150 kcal of allowance (same as §5.17). Upskilling default 60 min/day. Challenge default 30 days. Gym 60 / football 90 min defaults.
- No attribution to any assistant anywhere.

## Review Focus
1. No goals / no challenge set → Home still renders sensible empty states.
2. Goal target lowered below hours already logged → 100%, "done", no negative hours to go.
3. Challenge start in the future / finished → correct day number, grid limited to the challenge days.
4. Sessions on past dates count toward that date's Upskilling check, not today's.
5. Deleting a goal removes its sessions and updates checks.

### Task 1: Growth data + routes (server)
Migration 0007: `growth_goals(id, name, target_hours, created_at)`, `growth_sessions(id, goal_id → cascade, date_str, minutes, note, logged_at)`; settings `growth_daily_minutes` 60, `challenge_start` null, `challenge_days` 30, `hide_weight_home` 0, `gym_minutes` 60, `football_minutes` 90. Routes: `GET /api/growth?today=` → `{ goals:[{id,name,target_hours,hours,pct,hours_left,eta,done}], today_minutes, sessions_today }`; `POST /api/growth/goals`, `PATCH /api/growth/goals/:id`, `DELETE /api/growth/goals/:id`, `POST /api/growth/sessions`, `DELETE /api/growth/sessions/:id`. Tests: `server/test/growth.test.ts`.

### Task 2: Daily checks, challenge, home payload (server)
`dayChecks(db, date)` → `{ nutrition:{status,kcal}, training:{done,types}, upskilling:{minutes,target,done}, greens }`. `GET /api/home?today=` → `{ today: checks, challenge: {start,days,day,full_days,grid:[{date,greens}]}|null, month: [{date, types}] }`. DayBrief gains `workout_types`. Tests: `server/test/home.test.ts`.

### Task 3: Tabs, Fitness view, Settings (web)
### Task 4: Growth tab (web) — goal cards, Log time sheet, New goal, edit target, Done list.
### Task 5: Home overview (web) — challenge grid, checks, weight (hideable), goals, training calendar with one-tap Gym/Football.
### Task 6: Review, fix, push.
