# Goals, Adaptive Maintenance and Home Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Maintenance calculator, cut/maintain/gain planning with pace, measured maintenance with a 3-week check-in, daily/monthly deficit, and a home page with week strip, month sheet, weight chart and grouped meals.
**Architecture:** Pure math in `server/src/domain/goal.ts` (tested in isolation); `server/src/goal/` route reads settings, weigh-ins and day briefs; day briefs gain `deficit`; web adds `WeekStrip`, `MonthSheet`, `GoalSection`, `CheckInCard`.
**Tech Stack:** Hono, better-sqlite3, zod, vitest; React 19, TanStack Query, Tailwind v4.
**Spec:** `docs/specs/2026-12-12-mega-bite-design.md` §5.17

## Global Constraints
- 7,700 kcal per kg of fat. Activity factors desk 1.2, feet 1.375, physical 1.55. Green band ±150 kcal of allowance. Window 21 days, ≥ 14 logged days. Check-in after 21 days.
- Workouts stay on top of maintenance (eat-back unchanged).
- No goal change happens without the user tapping.
- No Claude/assistant attribution anywhere.

## Review Focus
1. No profile yet / no weigh-ins → formula is null with a reason, nothing throws, UI asks for the missing fields.
2. Measured maintenance with gaps (unlogged days, missing weigh-ins, demo data) → excluded days don't count, reason shown when < 14 days.
3. Goal below BMR or gain mode → correct sign, warning, no negative pace.
4. Deficit before any maintenance applied → `null`, month total hidden, no NaN.
5. Today unfinished → neutral in the strip, not red.

### Task 1: Profile settings + maintenance math
Files: migration `0005_goal_profile` (user_settings: `sex TEXT`, `age INTEGER`, `height_cm REAL`, `activity TEXT`, `goal_mode TEXT NOT NULL DEFAULT 'cut'`, `maintenance_kcal INTEGER`, `goal_set_on TEXT`, `goal_start_kg REAL`); `server/src/db/settings.ts` (fields `sex: 'male'|'female'|null`, `age`, `heightCm`, `activity: 'desk'|'feet'|'physical'|null`, `goalMode`, `maintenanceKcal`, `goalSetOn`, `goalStartKg`); `server/src/domain/goal.ts`: `bmr(p)`, `formulaMaintenance(p, kg)`, `goalFor(m, mode, amount)`, `pace(mode, amount) → {days_per_kg, kg_per_week} | null`, `measuredMaintenance(days, emaStart, emaEnd, span) → {kcal, logged_days} | {reason, logged_days}`.
Tests (`server/test/goal.test.ts`): male 90 kg 180 cm 30 y = BMR 1880, ×1.2 = 2256; female −161; cut 700 → goal m−700, pace 11 days/kg, 0.64 kg/wk; gain +; maintain → pace null; measured: 21 days eating 2000, trend −0.6 kg over 20 days → TDEE 2231, minus avg workouts; < 14 logged days → reason.

### Task 2: Goal endpoints
`GET /api/goal` → `{ profile_complete, weight_kg, bmr, formula, measured, current: {mode, amount, goal, maintenance, set_on, start_kg, days_since, change_kg}, check_in_due, suggestion: {maintenance, source, goal} }`; `POST /api/goal/apply {maintenance, mode, amount}` → sets goal, maintenanceKcal, targetDeficitKcal, goalSetOn = today (client date), goalStartKg = trend weight. Tests in `server/test/goal-routes.test.ts` incl. Review Focus 1–3.

### Task 3: Day colour and deficit
`dayBrief` gets `deficit: number|null` and the ±150 rule; `monthBriefs` route adds `total_deficit`, `fat_kg`, `logged_days`. Update existing trends tests for the new rule. Review Focus 4.

### Task 4: Settings → Your goal (web)
`GoalSection.tsx`: profile fields, maintenance basis (formula / measured when available), mode segmented, amount stepper (±50), goal + pace line, BMR warning, "Use this". Browser check at 375 px.

### Task 5: Home page (web)
`WeekStrip.tsx` (Mon–Sun of selected day, kcal "1.9k", green/red, today neutral, tap → setDate, Month button), `MonthSheet.tsx` (MonthCalendar with kcal per cell + total deficit, prev/next), WeightChart on Today, meals grouped (`lib/meals.ts groupMeals()` + test), Trends uses kcal cells too, `CheckInCard` on Trends top. Browser check.

### Task 6: Review, fix, push.
