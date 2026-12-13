# Local-First Calorie, Macro & Workout OS — Design

Date: 2026-12-12 · Status: approved in conversation, pending builder check

## 1. Intent & why

A private, single-user tracker for food, macros, exercise and body weight, used to drive predictable fat loss / recomposition. It runs on the user's Windows laptop and is used from their iPhone as a Home Screen PWA over Tailscale.

What matters most:
- **Logging is effortless** — photo + 1–2 chip taps + Log, under 10 seconds, one thumb. The user never waits for the AI.
- **Numbers are trustworthy enough** that the adaptive TDEE estimate (weight change vs. intake over 14–21 days) is meaningful.
- **Everything stays local**, $0 recurring.

## 2. Goals, non-goals, anti-goals

Goals
- Photo / text / saved-food / clone meal logging with local VLM analysis and deterministic macro math where possible.
- Workouts (MET formula or wearable override) and configurable exercise eat-back (0/50/100%).
- Morning weigh-ins, 7-day EMA trend, adaptive TDEE suggestion.
- Offline outbox on the phone when the laptop is unreachable.
- Daily dashboard, calendar month view, weekly adherence summary.

Non-goals
- Multiple users, accounts, auth beyond Tailscale network membership.
- Push notifications / reminders (web push on iOS routes via Apple servers — conflicts with "no external servers").
- Barcode scanning, Apple Health sync, micronutrients.
- Android / desktop-optimized UI (works, but not designed for).

Anti-goals (would be failure even if it "works")
- Having to wait on a spinner for the model before you can leave the log screen.
- A mandatory review step for every AI result.
- Any request leaving the laptop/tailnet (no CDN fonts, no analytics, no remote model APIs).
- Silent duplicate meals from retries.

## 3. Constraints

- Host: Windows 11, Ryzen 7 6800H, 15 GB RAM, **RTX 3070 Ti Laptop GPU, 8 GB VRAM**. Node v26.13.1 installed. Tailscale installed; laptop is `sam` on the tailnet, iPhone is on the same tailnet.
- Ollama not yet installed (user setup step).
- iOS Safari standalone PWA: no Background Sync; service worker only runs while app is open. Camera via `<input type="file" accept="image/*" capture="environment">`, **not** `getUserMedia`.
- Access only via `https://sam.<tailnet>.ts.net` from `tailscale serve --bg http://localhost:3000`. Server binds to `127.0.0.1:3000` only.

## 4. Approaches considered

1. **Client-serialized queue** — phone holds queue, uploads one meal, waits for analysis, then next. Rejected: phone must stay open for minutes; fragile on iOS.
2. **Synchronous analyze endpoint** (spec's original `POST /api/meals/analyze` returning the finished meal). Rejected: 10–30 s model latency on this GPU breaks the <10 s logging goal.
3. **Server-side job queue (chosen)** — phone uploads immediately (~100 KB), server persists a pending meal + job in SQLite and returns at once; a single in-process worker runs Ollama jobs one at a time. Phone shows "Analyzing…" and polls. Survives app close, laptop restart (jobs resume), and serializes VRAM use.

Model: `qwen2.5vl:7b` default. `gemma3:12b` dropped as default — ~8 GB weights won't fit in 8 GB VRAM and would partially offload to CPU. Model name stays configurable in settings.

Nutrition grounding: **DB-first with guarded matching + learned aliases** (chosen) vs. trust-the-VLM. DB density is reliable; VLM gram estimates are the dominant error, so chips/notes and later edits matter more than match quality, but bad matches must be avoided.

## 5. Decided design

### 5.1 Repo & runtime
```
mega-bite/
  server/   Hono + TypeScript, better-sqlite3, Drizzle (regular tables), Zod
  web/      React + TS + Vite + Tailwind + vite-plugin-pwa
  data/     tracker.db, backups/        (gitignored)
  uploads/  YYYY-MM-DD/<uuid>.jpg       (gitignored)
  scripts/  seed-nutrition, install-task (Task Scheduler)
```
- One npm workspace repo. In production Hono serves `web/dist` static files + `/api/*` + `/uploads/*` on one port (3000).
- All fonts/icons bundled locally.
- Config via `.env`: `PORT`, `OLLAMA_URL` (default `http://127.0.0.1:11434`), `DATA_DIR`, `UPLOADS_DIR`, `TZ`-independent — see 5.9.

### 5.2 Meal logging flow (core loop)
1. Phone: user taps big bottom-center camera button → native iOS camera → photo.
2. Client resizes to max 800 px wide, JPEG 0.8, via canvas. Strips nothing else needed.
3. Log sheet: meal type pre-selected from local time (before 10:30 breakfast, 10:30–15:00 lunch, 15:00–17:30 snack, 17:30–22:00 dinner, else snack; editable), quick-tap chips append text to the note, optional note field (iOS dictation works), **Log** button.
4. Client generates `client_id` (UUID v4) and `logged_at` (capture time, ISO with offset), POSTs multipart to `POST /api/meals` (fields: client_id, entry_mode, meal_type, logged_at, user_note, image?).
5. Server: if `client_id` already exists, return the existing meal (idempotent). Otherwise save image, insert meal with `status='analyzing'`, zero macros, insert job, return `202 {meal}`.
6. Client returns to Home immediately; the meal card shows "Analyzing…".
7. Worker processes the job (5.3), updates meal to `status='ready'` with items and totals. Meal counts toward daily totals only when `ready`.
8. Client polls `GET /api/jobs?pending=1` every 3 s while any of its meals are analyzing (and the app is visible); refreshes the day view when done.

Text-only mode: same endpoint, no image, `entry_mode='text'`; worker uses a text-only prompt (same model).
Saved-food mode: no AI; `POST /api/meals` with `entry_mode='saved_food'`, `saved_food_id`, `grams` → computed synchronously, `status='ready'`.
Clone: `POST /api/meals/:id/clone {date_str, logged_at}` → copy items/totals, `entry_mode='clone'`, `ready`.

### 5.3 Analysis worker
- Single in-process loop, concurrency 1. On startup, any job in `running` is reset to `queued`.
- Ollama `POST /api/chat`, `format` = JSON schema of the output, `options.temperature=0.1`, `keep_alive='10m'`, image as base64.
- Prompt A from the original spec (meal) / Prompt B (label) are kept, with the output schema passed as `format`.
- Validate with Zod. On invalid JSON or schema failure: retry once; then mark job `failed`, meal `status='failed'` with `error`. UI shows "Couldn't analyze — retry / edit manually".
- Timeout 180 s per call. Ollama unreachable → job stays `queued`, retried with backoff (30 s, cap 5 min); meal shows "Waiting for model".
- Recommended Ollama env (user setup): `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_MAX_LOADED_MODELS=1`.
- After the VLM returns items, run grounding (5.4) per item, then compute totals = sum of item macros (rounded: kcal integer, macros 1 decimal).

### 5.4 Nutrition grounding (moved up to Milestone 2a; approach B "rules + model picks", chosen by the user 2026-12-12)
Why it moved up: the first real run read "180g chicken breast, 150g cooked rice, 5g olive oil" as 343 kcal / 38 g P against ≈535 kcal / 60 g P — the model takes grams correctly but under-reads calorie density.

For each VLM item `{name, state, grams}`:
1. **Alias lookup**: `food_aliases` where `alias = normalize(name)` and state matches → use the linked food. Deterministic, no model call.
2. Else **saved_foods** whose normalized name equals the item's → use it (user's own foods win over USDA).
3. Else **shortlist** from FTS5 `nutrition_fts` (all name tokens must match, prefix terms), best 20 by bm25, then filter:
   - candidate state must equal item state (raw/cooked) when both have one;
   - reject candidates containing preparation words absent from the item name: fried, breaded, battered, crispy, glazed, candied, sweetened, creamed, patty, nugget;
   - keep the best 6.
4. **Model picks**: one extra short text call per meal lists every unresolved item with its numbered shortlist and returns, per item, the best candidate number or `null`. Numbers out of range count as `null`. If this call fails for any reason, the meal is still saved with AI macros for those items (`ai_fallback`) — grounding never fails a meal.
5. Matched: macros = grams/100 × per-100g values. `source='db'`, store `food_ref` (`fdc:<fdc_id>` / `saved:<id>`), `match_name`. No match → `source='ai_fallback'` with the VLM macros.
6. **Corrections are remembered**: when the user replaces an item's food in the edit sheet (search → pick), the server recomputes that item from per-100g values and upserts `food_aliases(normalize(item.name), state, food_ref)`, so the same food skips the model next time.
- **Atwater** check applies only to `ai_fallback` items: if |kcal − (4P+4C+9F)| > 15% of kcal, recompute kcal from macros.
- Dataset: USDA FoodData Central **SR Legacy + Foundation** only (~8k foods), seeded by a script from the CSV download into `nutrition_fts`. Open Food Facts not seeded in v1 — packaged staples come from the label scanner.

### 5.5 Editing (end-of-day review)
- Meals are never blocked on review. In the day view, items with `source='ai_fallback'` or meals with `ai_confidence='low'` show a small amber dot.
- Tap meal → edit sheet: each item row has grams (editable, numeric), the matched food name (tap to search & replace via `GET /api/foods/search?q=`), delete item, add item (search or free macros). Meal type, date and favorite toggle editable.
- `PATCH /api/meals/:id` with full items array; server recomputes each item's macros from per-100g (if it has a `food_ref`) or scales the stored macros proportionally by new/old grams (if `ai_fallback`), then totals.
- Changing an item's matched food writes `food_aliases(alias=normalize(item.name), state, food_ref)` (upsert). Past days are editable; TDEE reads live data.

### 5.6 Workouts
- Types: football (8.5), gym (4.5), running (9.5), walking (3.8), custom (user enters MET). Defaults editable in settings.
- kcal = **(MET − 1)** × latest weight (kg, from weight_logs, else settings.weight_kg) × hours — *net* MET, decided by the user, because resting burn is already inside the daily calorie goal. Optional override value → `is_manual_override=1` (the UI labels the field "active calories", which is already net on Apple Watch).
- Daily allowance = calorie_goal + round(exercise_kcal × eat_back_pct/100). Remaining = allowance − food kcal (ready meals only).

### 5.7 Weight, EMA, adaptive TDEE
- One weigh-in per date (upsert). EMA **computed on read**, not stored: α = 2/(7+1) = 0.25, seeded with first weigh-in, iterating over days with entries in date order (missing days skipped, not interpolated). Drop the `ema_weight_kg` column.
- Adaptive TDEE over the last 21 days (min 14 days of span with ≥10 weigh-ins and ≥ 80% of days having ≥1 ready meal; else "not enough data yet"):
  `TDEE ≈ avg_daily_food_kcal − (EMA_end − EMA_start) × 7700 / days`.
  Uses food intake only (exercise already reflected in real weight change). Suggest target = TDEE − user's desired deficit (setting, default 500). Shown as a suggestion; user applies manually.
- Days with zero logged meals are excluded from the intake average.

### 5.8 Offline outbox (Milestone 2)
- Before posting, client checks `GET /api/health` (2 s timeout). On failure or network error the meal (compressed blob, fields, client_id) goes into IndexedDB `outbox` with `status='pending'`, and the Home screen shows it as "Pending sync" with the local thumbnail.
- Flush: on app open, `visibilitychange` → visible, and `online` events, plus every 15 s while pending items exist and app visible. Uploads in `logged_at` order, one request at a time (uploads are tiny; the server queue does the serialization). Success → remove from outbox. Idempotency via `client_id` makes re-sends safe.
- Service worker: precache app shell (Workbox via vite-plugin-pwa); `/api/*` network-only; `/uploads/*` cache-first.
- Call `navigator.storage.persist()` at first launch.

### 5.9 Dates & time
- Client sends `logged_at` with its UTC offset; `date_str` is derived **on the client** from local capture time and sent along (the phone's local day is the truth; covers late-night meals and travel). Server stores both.

### 5.10 Data model (changes from original spec)
- `meal_logs`: add `client_id TEXT UNIQUE`, `status TEXT ('analyzing'|'ready'|'failed')`, `error TEXT`, `saved_food_id`. Items JSON per item: `{name, display_label, state, grams, source ('user_note'|'ai_visual_estimate'|'db'|'ai_fallback'|'manual'), food_ref?, match_name?, calories, protein_g, carbs_g, fat_g}`.
- `jobs`: `id, meal_id, kind ('meal'|'label'), status ('queued'|'running'|'done'|'failed'), attempts, last_error, created_at, updated_at`.
- `food_aliases`: `alias TEXT, state TEXT, food_ref TEXT, PRIMARY KEY(alias, state)`.
- `user_settings`: add `chips_json` (array of `{label, text}`), `met_defaults_json`, `target_deficit_kcal` (500).
- `weight_logs`: drop `ema_weight_kg`.
- Label scans: `scan_jobs` reuse `jobs` with `kind='label'`; result lands in `saved_foods` after the user confirms the extracted values in a sheet (label OCR errors are costly and one-time, so confirm here — unlike meals).
- Drizzle manages normal tables; FTS5 virtual table and triggers via raw SQL migration.
- `PRAGMA journal_mode=WAL; foreign_keys=ON`.

### 5.11 API (revised)
| Method | Path | Notes |
|---|---|---|
| GET | /api/health | `{ok, ollama: bool, model}` |
| GET | /api/day/:date | settings, totals (ready only), allowance, remaining, meals (all statuses), workouts, weight + EMA |
| GET | /api/calendar/:year/:month | per day: kcal, allowance, hit/miss, workout flag, weight |
| GET | /api/week/:date | 7-day adherence: net deficit per day, avg protein, workouts, projected kg/week |
| POST | /api/meals | multipart; photo/text/saved_food; idempotent on client_id; 202 |
| POST | /api/meals/:id/retry | re-queue failed meal |
| POST | /api/meals/:id/clone | |
| PATCH | /api/meals/:id | items/meta edit, recompute |
| DELETE | /api/meals/:id | deletes row + image file |
| GET | /api/jobs?pending=1 | pending/running job states |
| GET | /api/meals/favorites | favorites + 10 most frequent recent meals for 1-tap repeat |
| POST | /api/labels | label photo → job; GET /api/labels/:jobId returns extracted values |
| GET/POST/PATCH/DELETE | /api/saved-foods | |
| GET | /api/foods/search?q= | saved_foods + nutrition_fts |
| POST/DELETE | /api/workouts, /api/workouts/:id | |
| GET/POST | /api/weight | POST upserts; GET returns series + EMA + TDEE estimate |
| GET/PUT | /api/settings | |

### 5.12 Screens
- **Home (Today)**: calorie ring (eaten / allowance), P/C/F bars, protein vs goal; meal cards (thumbnail, summary, kcal, protein, Rule-of-10 badge when P×10 ≥ kcal, status, amber dot); workouts list; weight chip ("log weight" if none today). Bottom bar: big camera button center, "Text" and "Repeat" secondary buttons, nav to Calendar / Trends / Settings.
- **Log sheet**: photo preview, meal type segmented control, chips (wrap, tap-to-append), note, Log.
- **Meal edit sheet**: 5.5.
- **Calendar**: month grid, colored by hit/miss, workout dot, tap day → day view (same as Home for that date).
- **Trends**: weight + EMA line (30/90 days), weekly adherence bars, TDEE estimate + suggested target.
- **Settings**: goals, eat-back %, model name, chips editor, MET defaults, target deficit.
- **Saved foods**: list, scan label, add manually.

### 5.13 Windows host
- `npm run build` then a Task Scheduler task "Mega-Bite" (created by `scripts/install-task.ps1`): trigger at logon, action `node server/dist/index.js`, working dir repo root, restart on failure every 1 min up to 999 times, run hidden. Logs to `data/logs/server.log` (rotated daily, keep 14).
- Daily backup in-process: at first start after 03:00 each day (and on startup if last backup > 24 h old), `db.backup('data/backups/tracker-YYYY-MM-DD.db')`, keep 30.
- Ollama runs via its own tray app at login. `tailscale serve --bg http://localhost:3000` once; persists.
- `uploads/` is not in backups (photos are reproducible-irrelevant once analyzed); user may copy it manually.

### 5.14 Milestones
- **M1 Core loop**: repo setup, schema + migrations, settings, `POST /api/meals` (photo + text) with job queue and worker, Ollama analyzer (VLM macros, `source` stored), day view + Home UI, meal edit (grams scaling, delete), workouts, weight logging + EMA display, backups, Task Scheduler script. Installable PWA manifest + icons (no offline yet).
- **M2 Speed & offline**: service worker, IndexedDB outbox, chips + chips editor, favorites / repeat / clone, calendar view, saved-food logging.
- **M3 Intelligence & labels**: USDA seed + FTS5, grounding pipeline + aliases + food search/replace in edit sheet, label scanner, adaptive TDEE + Trends, weekly adherence.

### 5.15 Clarifications (from builder check)
- **Greenfield build.** No existing code or database. "Changes from original spec" means changes to the schema in Appendix A; create the final schema fresh.
- **Units: kg and grams only.** No imperial.
- **Goals in settings: daily calories and daily protein only.** Carbs/fat are shown but have no targets.
- **Label scan extracts per-100g values + `default_serving_g`** (Prompt B, Appendix B). If the label only shows per-serving values, the model converts using serving size; the confirm sheet shows both so the user can fix.
- **Hit/miss (my call):** a day with ≥1 ready meal is a *hit* if food kcal ≤ allowance + 50, else *miss*. Days with no meals are *no data* (grey), not misses, matching TDEE's exclusion. Protein goal met is a separate small marker, not part of hit/miss.
- **Default chips:** `+1 tsp oil (4.5g)`, `+1 spray oil (1g)`, `+10g butter`, `+150g chicken`, `+200g cooked rice`, `dry weight`.
- **`ai_confidence`** comes from the model's top-level `confidence` field.

## 6. Left to the builder
- Component structure, state management (TanStack Query suggested), chart library (must be bundled locally; e.g. a light SVG approach).
- Exact chip default list (start with the spec's six).
- Test approach: unit tests for macro math, grounding filters, EMA/TDEE, idempotency; Ollama mocked in server tests.
- If `better-sqlite3` has no prebuilt binary for Node 26 and building fails, the builder may switch to Node's built-in `node:sqlite` with raw SQL (dropping Drizzle) — note it in the plan.

## Appendix A — Base schema (from the user's original spec; apply 5.10 changes on top)

```sql
CREATE TABLE user_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  weight_kg REAL NOT NULL DEFAULT 75.0,
  daily_calorie_goal INTEGER NOT NULL DEFAULT 2100,
  daily_protein_goal INTEGER NOT NULL DEFAULT 160,
  eat_back_exercise_pct INTEGER NOT NULL DEFAULT 50, -- 0, 50, or 100
  ollama_model TEXT NOT NULL DEFAULT 'qwen2.5vl:7b',
  updated_at TEXT NOT NULL
);
CREATE TABLE meal_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date_str TEXT NOT NULL, logged_at TEXT NOT NULL,
  meal_type TEXT NOT NULL,              -- breakfast|lunch|dinner|snack
  entry_mode TEXT NOT NULL DEFAULT 'photo', -- photo|text|saved_food|clone
  image_path TEXT, user_note TEXT,
  food_summary TEXT NOT NULL,           -- 2-5 words ('Analyzing…' while pending)
  items_json TEXT NOT NULL,
  calories INTEGER NOT NULL, protein_g REAL NOT NULL, carbs_g REAL NOT NULL, fat_g REAL NOT NULL,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  ai_confidence TEXT DEFAULT 'medium'   -- high|medium|low
);
CREATE TABLE workout_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date_str TEXT NOT NULL, logged_at TEXT NOT NULL,
  activity_type TEXT NOT NULL,          -- football|gym|running|walking|custom
  duration_mins INTEGER NOT NULL, met_value REAL,
  calories_burned INTEGER NOT NULL,
  is_manual_override INTEGER NOT NULL DEFAULT 0, notes TEXT
);
CREATE TABLE weight_logs (
  date_str TEXT PRIMARY KEY, weight_kg REAL NOT NULL, logged_at TEXT NOT NULL
);
CREATE TABLE saved_foods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, brand TEXT,
  default_serving_g REAL NOT NULL DEFAULT 100,
  kcal_per_100g REAL NOT NULL, protein_per_100g REAL NOT NULL,
  carbs_per_100g REAL NOT NULL, fat_per_100g REAL NOT NULL,
  created_at TEXT NOT NULL
);
CREATE VIRTUAL TABLE nutrition_fts USING fts5(
  name, category, state,  -- state: raw|cooked|packaged
  kcal_per_100g UNINDEXED, protein_per_100g UNINDEXED,
  carbs_per_100g UNINDEXED, fat_per_100g UNINDEXED
);
```

## Appendix B — Prompts (from the user's original spec)

### Prompt A: meal photo + note
```
You are an expert sports nutritionist and food portion estimator. Analyze the attached meal photo and the user's optional context note.

RULES:
1. USER NOTE IS GROUND TRUTH: Any weights, counts, or cooking fats stated in USER NOTE must be used verbatim.
2. VISUAL DISCOVERY: Identify all visible foods/sauces/oils/drinks NOT mentioned in USER NOTE and estimate their gram weights using plate/bowl size and utensils as visual scale references.
3. STATE TAGGING: Mark each item's state as "cooked", "raw", or "packaged" (default to "cooked" for prepared meals unless USER NOTE says "dry" or "raw").
4. MACRO MATH: Ensure calories match (protein_g * 4) + (carbs_g * 4) + (fat_g * 9).
5. Output ONLY valid JSON matching the schema below.

USER NOTE: "{{user_note_or_none}}"
MEAL TYPE: "{{meal_type}}"
```
Output schema (also passed as Ollama `format`):
```json
{
  "food_summary": "string (2-5 words)",
  "confidence": "high | medium | low",
  "items": [{
    "name": "string (canonical food name for DB matching)",
    "display_label": "string (e.g. 'Penne pasta (120g dry)')",
    "state": "cooked | raw | packaged",
    "grams": 0,
    "source": "user_note | ai_visual_estimate",
    "calories": 0, "protein_g": 0, "carbs_g": 0, "fat_g": 0
  }],
  "totals": { "calories": 0, "protein_g": 0, "carbs_g": 0, "fat_g": 0 }
}
```
Model `totals` are ignored; server sums items. Text-only mode uses the same prompt with "Analyze the user's text description" in place of the photo sentence and rule 2 dropped.

### Prompt B: nutrition label
```
Extract the nutrition facts per 100g (or per serving if 100g is unavailable) from this product packaging photo. Return ONLY valid JSON:
{ "name": "string", "brand": "string | null", "default_serving_g": number,
  "kcal_per_100g": number, "protein_per_100g": number,
  "carbs_per_100g": number, "fat_per_100g": number }
```

### 5.16 Repeat meals and favourites (Milestone 2b, approved 2026-12-13)
- **Usuals**: `GET /api/meals/usuals?today=YYYY-MM-DD` → up to 8 ready meals: starred meals first (newest first), then "recent repeats": meals whose item signature (sorted item names + grams) was logged on ≥ 2 distinct days in the 14 days ending `today`, newest instance each, skipping signatures already shown.
- **Clone** (`POST /api/meals/:id/clone`, JSON `{client_id, date_str, logged_at, meal_type}`): copies a **ready** meal's items, totals, summary, note and confidence into a new ready meal (`entry_mode='clone'`, not starred), with its own copy of the photo. No model call. Idempotent on `client_id` (201 new / 200 existing). 404 unknown source, 409 source not ready, 400 bad body.
- **Phone**: the "type it" sheet shows a Usuals chip row; one tap clones the meal to today at the current time with the time-of-day meal type, closes the sheet and shows "Logged · Undo" for 5 s (Undo deletes the copy). The meal edit sheet gets **Log again** for ready meals (always logs to today, now).
- Approaches considered: a separate Favourites screen (an extra screen and taps); cloning without copying the photo (deleting the original would break the copy's photo). Chosen: chips inside the existing type sheet + photo copy.

### 5.17 Goals, adaptive maintenance and the new home page (Milestone 4, approved 2026-12-13)
Why: the user runs a cut in blocks. They work out maintenance, pick a deficit, see the pace, and every 3–4 weeks re-check maintenance at the lower weight and lower the goal. The home page should show progress at a glance.
- **Workouts stay on top of maintenance** (user's choice). The maintenance figure covers daily life without workouts; logged workouts are added through eat-back as before.
- **Profile** (Settings → Your goal): sex, age, height (cm), daily-life activity: desk 1.2, on your feet 1.375, physical job 1.55. Weight = latest trend (EMA) weight, else settings weight.
- **Formula maintenance** = Mifflin-St Jeor BMR (10·kg + 6.25·cm − 5·age + 5 male / −161 female) × activity factor, rounded.
- **Plan**: Cut / Maintain / Gain with an amount (0–1500 kcal, step 50; reuses `target_deficit_kcal`). Goal = maintenance − amount (cut), + amount (gain), = maintenance. Pace: 7,700 kcal per kg of fat → days per kg = 7700 / amount, kg per week = amount × 7 / 7700. "Use this" sets the daily goal and records maintenance used, the date and the trend weight at that date. A goal below BMR shows a warning.
- **Measured maintenance (adaptive TDEE)**: window = the 21 days ending yesterday. Needs ≥ 14 days with a ready meal and a trend weight at both ends of the window. TDEE = average intake on logged days − (trend-weight change × 7700 ÷ span in days). Measured maintenance = TDEE − average logged workout kcal per day (all window days). Otherwise it reports why not yet and how many days it has.
- **Check-in**: when the goal was set 21+ days ago, Trends shows a card: weight change since then, new maintenance (measured if available, else formula at today's trend weight) and the new goal keeping the same plan amount. One tap applies it; nothing changes on its own.
- **Day colour (replaces §10's rule)**: a logged day is green when eaten is within ±150 kcal of that day's allowance, red otherwise; no meals = no data. Today is shown neutral until it is over.
- **Daily deficit** = maintenance used + counted (eaten-back) exercise − eaten, only on logged days and once a maintenance has been applied. The month view totals it and shows ≈ kg of fat (÷ 7700).
- **Home page** (Today) top to bottom: day header; week strip Mon–Sun of the selected day's week (date, kcal, colour; tap a day to open it; a Month button opens the month sheet); totals ring card; 30-day weight chart; meals grouped Breakfast, Lunch, Snacks, Dinner with a kcal subtotal each (time order inside; on today all four headings show, past days only those with meals); exercise.
- **Month sheet** (also used on Trends): every day's kcal coloured as above, workout dot, month total deficit and ≈ kg fat; previous/next month.
- Non-goals: macro targets per plan, automatic goal changes, body-fat formulas.

### 5.18 Growth side, daily checks, 30-day challenge and Home overview (Milestone 5, approved 2026-12-13)
Why: the app becomes one place to watch personal growth, not only fitness. The user wants to log learning hours against goals (Rust, a portfolio), see three simple daily checks, run a public "30 days using my own app" series and screenshot the Home page for Instagram stories.
- **Tabs**: Home · Fitness · Growth · Settings. Fitness = the existing Today screen with Trends below it.
- **Growth goals**: name + target hours. Log sessions (goal, date, minutes 15/30/60/90 or typed, optional note). Each goal shows hours logged, % (capped at 100 in the bar), hours to go, and an estimated finish date at the last 14 days' pace (none if no time logged in 14 days). Target editable any time. Goals at ≥ 100% move to a Done list. Deleting a goal deletes its sessions.
- **Daily checks** (replace any points score): Nutrition green = meals logged and within ±150 kcal of the day's allowance (shows kcal eaten); Training green = any workout logged that day; Upskilling green = learning minutes that day ≥ daily target (one target across all goals, default 60 min, Settings).
- **30-day challenge**: start date + length (default 30) in Settings. Home shows "Day N of 30", a grid of the challenge days filled by how many checks were green (3 = full day) and the count of full days. Days before the start or after the end are not shown; before the start it says when it begins.
- **Home overview** (screenshot page, fits one phone screen): challenge, today's three checks, weight trend (hidden by a "hide weight on Home" switch), growth goals bars, training month calendar.
- **Training calendar**: month grid with a dumbbell for gym, a ball for football, a dot for other workouts. One-tap "Gym today" / "Football today" log a workout of the usual length (Settings, default gym 60 / football 90 min) through the existing workout endpoint, so calories still count.
- Non-goals: points, streak notifications, sharing pipeline (screenshot only), habits other than these three.
