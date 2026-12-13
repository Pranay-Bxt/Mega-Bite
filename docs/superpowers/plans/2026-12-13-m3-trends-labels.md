# Trends, Calendar, Demo Data, Small Fixes, Label Scanner — Plan

**Goal:** Trends tab with weight + EMA line, 7-day adherence bars and a month calendar; removable demo data; the deferred review minors; a nutrition-label scanner.
**Spec:** docs/specs/2026-12-12-mega-bite-design.md (§5.7, §7 API table: /api/calendar, /api/week; §8 Trends/Calendar screens; hit/miss rule in §10; Prompt B appendix).
**Calls:** calendar lives inside Trends (tap a day → Today on that date); adaptive TDEE not in scope; demo data is written by `npm run demo -w server -- seed|clear`, every row recorded in `demo_marks` so clear removes exactly what seed added.

## Global Constraints
- Hit = ≥1 ready meal and kcal ≤ allowance + 50; no ready meals = none (grey).
- Weigh-ins: EMA computed on read (α = 0.25). Demo weigh-ins end today at exactly 90.0 kg.
- No text in code, commits or docs mentions the assistant.

## Review Focus
1. Month with no data / partial current month (future days) → no errors, future days empty.
2. Demo seed run twice → no duplicates; clear removes only demo rows, never a real meal or weigh-in.
3. Demo seed when a real weigh-in exists on a demo date → real one kept.
4. Label photo that isn't a label / per-serving-only label → clear error or per-100 g conversion, nothing half-saved.
5. Week ending on a day before any data → zeros, no NaN.

### Task 1: daySummary + GET /api/calendar/:year/:month + GET /api/week/:date
Files: server/src/day/summary.ts (daySummary(db, date)), day/routes.ts; test server/test/trends.test.ts.
Tests: status hit/miss/none incl. +50 edge; calendar returns every day of month with workout flag and weight; bad month → 400; week returns 7 days ending at date, avg protein over logged days, workout days, projected kg/week = avg(allowance − kcal over logged days) × 7 / 7700, weight change from EMA; empty week → zeros.

### Task 2: Demo data CLI
Files: server/src/demo/demo.ts (seedDemo(db, today), clearDemo(db)), demo/cli.ts, migration 0004 demo_marks; test server/test/demo.test.ts.
Tests: 7 days of ready meals + some workouts + weigh-ins ending today 90.0; twice → same counts; real weigh-in kept; clear leaves real rows.

### Task 3: Trends + Calendar screens (web)
Files: web/src/screens/Trends.tsx, components/WeightChart.tsx, WeekBars.tsx, MonthCalendar.tsx, api.ts. Browser check 375×812 on demo data.

### Task 4: Small fixes (from the m2b review)
Clone text icon; clone idempotent per tap (client_id fixed per sheet/source); toast timer keyed on meal id; plausibility uses macros only when the two estimates agree within 2.5×… (ruled at execution); count×portion capped at 5000 g; ambiguous same-unit portions → bare unit or null; size word only next to the unit; counts written as grams get weighed; orphan photo removed on failed insert. Server ones test-first.

### Task 5: Label scanner
Check qwen2.5vl reads a rendered label first. POST /api/foods/scan-label (photo) → Prompt B → per-100 g values (per-serving converted) returned for review; POST /api/foods saves; Settings lists saved foods with delete; Log sheet gets "Scan label". Tests with a fake model.
