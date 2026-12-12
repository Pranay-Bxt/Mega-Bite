# Calorie OS — Milestone 2a (Nutrition Grounding) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Meal items get their calories and macros from USDA per-100g data (grams × density) instead of the model's guess, with the model only choosing among a rule-filtered shortlist, and user corrections remembered as aliases.

**Architecture:** A seed script loads USDA SR Legacy + Foundation CSVs into an FTS5 table. After the meal analysis, the worker resolves each item: alias → saved food → FTS shortlist (rules) → one batched model "pick" call → deterministic macros. A food search endpoint and an edit-sheet "change food" flow let the user fix a match, which writes an alias.

**Tech Stack:** existing server (Hono, better-sqlite3 with FTS5, zod, vitest) and web (React, TanStack Query).

**Spec:** `docs/specs/2026-12-12-calorie-os-design.md` §5.4 (approach B) and §5.5 (editing).

## Global Constraints

- Nothing leaves the machine; USDA files are read from `data/usda/` (git-ignored).
- Per-100g math: `kcal = round(grams/100 × kcal_per_100g)`, macros rounded to 1 decimal.
- `food_ref` formats: `fdc:<fdc_id>` and `saved:<id>`.
- Prep words that disqualify a candidate unless present in the item name: fried, breaded, battered, crispy, glazed, candied, sweetened, creamed, patty, nugget.
- Shortlist: FTS best 80 by bm25 → rank (state, exact lead term, processed penalty) → filters → keep 8.
- Grounding never fails or delays-forever a meal: any grounding error leaves those items `ai_fallback` with model macros.
- Picker call: same model from settings, `temperature: 0`, JSON schema format.
- No mention of Claude anywhere in code, docs or commit messages; commits carry no AI co-author trailer.

## Review Focus

1. **Item name with punctuation or FTS syntax** (`"chicken (grilled)"`, `AND`, quotes, `*`) — must not throw an FTS5 syntax error; tokens are sanitized (Task 2 test).
2. **Model picks an out-of-range number, a string, or the same candidate for every item** — out-of-range/non-integer → null for that item only (Task 3 test).
3. **Seeding twice / seeding while the server runs** — seed replaces the table contents atomically; running meals keep working (Task 1 test: second seed leaves the same row count).
4. **Foods with no energy value in Foundation data** — kcal derived from Atwater (4P+4C+9F) instead of skipping or storing 0 (Task 1 test).
5. **User replaces a food on an item whose grams were also edited** — macros come from the new food at the current grams (Task 5 test).

---

### Task 1: USDA seed into FTS5

**Files:**
- Create: `server/src/nutrition/usda.ts`, `server/src/nutrition/seed-cli.ts`, `server/test/fixtures/usda/{food.csv,food_nutrient.csv,food_category.csv}`
- Modify: `server/src/db/migrations.ts` (append `0002_nutrition_fts`), `server/package.json` (script `seed:usda`)
- Test: `server/test/usda.test.ts`

**Interfaces:**
- Produces: migration `0002_nutrition_fts`: `CREATE VIRTUAL TABLE nutrition_fts USING fts5(name, category, state UNINDEXED, fdc_id UNINDEXED, kcal_per_100g UNINDEXED, protein_per_100g UNINDEXED, carbs_per_100g UNINDEXED, fat_per_100g UNINDEXED, tokenize='porter unicode61')`.
- Produces: `parseCsvLine(line: string): string[]` (RFC 4180 quoting); `loadUsdaFoods(dir: string): UsdaFood[]` reading every `food.csv` under `dir` (recursive) with its sibling `food_nutrient.csv` and `food_category.csv`; keeps `data_type` in {`sr_legacy_food`, `foundation_food`}; nutrient ids: energy 1008 (else 2048, else 2047, else Atwater), protein 1003, fat 1004, carbs 1005; `state` = `raw` if description has word "raw", `cooked` if it has any of cooked/roasted/boiled/baked/grilled/fried/steamed/braised/stewed/broiled/poached/microwaved/sauteed, else `''`. `UsdaFood = { fdc_id: number; name: string; category: string; state: 'raw'|'cooked'|''; kcal: number; protein: number; carbs: number; fat: number }`.
- Produces: `seedNutrition(db: Db, foods: UsdaFood[]): number` — in one transaction deletes all rows then inserts; returns count.
- CLI: `npm run seed:usda -w server -- <dir>` (default `data/usda`), opens `data/tracker.db`, prints count.

- [ ] **Step 1: Failing tests** — fixture with 5 foods: SR "Chicken, broilers or fryers, breast, meat only, cooked, roasted" (165/31.0/0/3.6), SR "Chicken, broilers or fryers, breast, meat and skin, cooked, fried, batter" (260/24.8/9.0/13.2), SR "Rice, white, long-grain, regular, enriched, cooked" (130/2.7/28.2/0.3), Foundation "Oil, olive, extra virgin" with no energy row (P0/C0/F100 → kcal 900), and one `sample_food` row that must be skipped. Tests:
  - `parseCsvLine handles quotes and commas` (`'"a, b",1,"say ""hi"""'` → `['a, b','1','say "hi"']`).
  - `loads only sr_legacy and foundation foods` → 4 foods.
  - `derives state from the description` → roasted chicken `cooked`, olive oil `''`.
  - `energy falls back to Atwater when missing` → olive oil kcal 900.
  - `seed replaces contents` → seeding twice leaves 4 rows.
- [ ] **Step 2:** Run `npm test -w server` → FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: seed USDA foods into a local full-text table`.

### Task 2: Shortlist (alias → saved food → FTS + rules)

**Files:**
- Create: `server/src/nutrition/match.ts`
- Test: `server/test/match.test.ts`

**Interfaces:**
- Consumes: Task 1 table; `food_aliases`, `saved_foods` tables.
- Produces: `normalizeFoodName(s: string): string` (lowercase, non-alphanumerics → space, collapse); `type FoodRef = { food_ref: string; name: string; kcal: number; protein: number; carbs: number; fat: number }`; `lookupFood(db, food_ref): FoodRef | null`; `resolveDirect(db, name: string, state: string): FoodRef | null` (alias then saved food); `shortlist(db, name: string, state: string, limit = 6): FoodRef[]`.

- [ ] **Step 1: Failing tests** (seed the Task 1 fixture):
  - `shortlist for cooked chicken breast excludes fried batter` → first entry is the roasted one; no entry name contains "fried".
  - `fried is allowed when the item says fried` → `shortlist('fried chicken breast','cooked')` includes the batter entry.
  - `state filter drops raw candidates for cooked items` (add a raw chicken breast row in the test).
  - `FTS syntax in names does not throw` → `shortlist('chicken (grilled) AND "breast" *','cooked')` returns an array.
  - `no tokens returns empty` → `shortlist('!!!','cooked')` → `[]`.
  - `alias wins` → insert alias `chicken breast|cooked → fdc:<roasted>`; `resolveDirect('Chicken Breast','cooked')?.food_ref` is it.
  - `saved food by normalized name` → saved food "Skyr Natural" resolves for `'skyr natural'`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement: quote each token for FTS (`"tok"*`), join with spaces (AND). **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: food shortlist with state and preparation filters`.

### Task 3: Model picker

**Files:**
- Create: `server/src/nutrition/pick.ts`
- Test: `server/test/pick.test.ts`

**Interfaces:**
- Consumes: `OllamaClient` (M1).
- Produces: `pickPrompt(items: {name: string; display_label: string; state: string; candidates: FoodRef[]}[]): string`; `PICK_FORMAT` JSON schema `{ choices: [{ item: integer, candidate: integer|null }] }`; `pickFoods(ollama, model, items): Promise<(number | null)[]>` — one entry per item, 1-based candidate numbers converted to 0-based indexes; throws on transport/JSON failure (caller handles).

- [ ] **Step 1: Failing tests** (fake client):
  - `maps 1-based choices to indexes` → `{choices:[{item:1,candidate:2},{item:2,candidate:null}]}` → `[1, null]`.
  - `out-of-range or non-integer choices become null` → candidate 9 / 0 / 1.5 / "2" → null.
  - `missing items default to null`.
  - `prompt lists numbered candidates with kcal per 100 g` → contains `1. Chicken, broilers or fryers, breast, meat only, cooked, roasted (165 kcal/100 g)`.
  - `sends temperature 0 and the PICK_FORMAT schema`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: model picks the best USDA match per item`.

### Task 4: Grounding in the worker

**Files:**
- Create: `server/src/nutrition/ground.ts`
- Modify: `server/src/jobs/worker.ts` (call grounding between parse and `setMealReady`; extend `OllamaClient.chat` request with optional `temperature`)
- Test: `server/test/ground.test.ts`, extend `server/test/worker.test.ts`

**Interfaces:**
- Produces: `applyFood(item: MealItem, food: FoodRef): MealItem` (source `db`, `food_ref`, `match_name`, per-100g math); `groundItems(deps: { db; ollama; model }, items: MealItem[]): Promise<MealItem[]>`.
- Behavior: direct hits skip the model; one `pickFoods` call for the rest (only if any have a non-empty shortlist); a thrown picker error leaves those items `ai_fallback`; items without a pick become `ai_fallback`; then `atwaterFix` runs (it already skips `db`).

- [ ] **Step 1: Failing tests:**
  - `applyFood computes per-100g macros` → 180 g roasted chicken → 297 kcal, 55.8 g P, 0 C, 6.5 g F, source `db`, food_ref `fdc:…`.
  - `chicken and rice meal is grounded` (fake picker chooses candidate 1 for each item) → chicken 297 + rice 195 + olive oil 45 = 537 kcal, all items source `db`.
  - `alias hit needs no model call` → picker never called.
  - `picker failure keeps model macros as ai_fallback` and the meal is still `ready`.
  - worker: `meal ends ready with db-sourced items when USDA data is seeded`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: ground analyzed meals in USDA data`.

### Task 5: Food search, replace and remembered aliases

**Files:**
- Create: `server/src/nutrition/routes.ts`; `web/src/components/FoodSearchSheet.tsx`
- Modify: `server/src/app.ts`, `server/src/meals/routes.ts` (PATCH accepts `{ replace: { index, food_ref } }`), `web/src/api.ts`, `web/src/components/MealEditSheet.tsx`
- Test: `server/test/foods.test.ts`

**Interfaces:**
- Produces: `GET /api/foods/search?q=&state=` → `{ foods: FoodRef[] }` (saved foods first, then FTS best 20; no prep/state filtering — the user decides); `PATCH /api/meals/:id` with `replace: { index: number; food_ref: string }` → item recomputed via `applyFood` at its current grams; upserts `food_aliases(normalizeFoodName(item.name), item.state, food_ref)`; 400 for unknown food_ref or index.
- UI: each item row in the edit sheet shows `match_name` (or "AI estimate") as a quiet button; tapping opens FoodSearchSheet (search field, results with kcal/100 g); choosing sends `replace` and returns to the edit sheet with updated numbers.

- [ ] **Step 1: Failing tests:**
  - `search returns USDA foods for "chicken breast"`; `empty query returns []`.
  - `replace recomputes at current grams and stores an alias` → item at 150 g replaced with roasted chicken → 248 kcal; `food_aliases` has the row.
  - `replace after a grams edit uses the new grams`.
  - `replace with unknown food_ref returns 400 and leaves the meal unchanged`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement server, then UI.
- [ ] **Step 4:** PASS; `npm test`; build; in the browser pane at 375×812 replace one item's food and see the kcal change.
- [ ] **Step 5:** Commit `feat: search foods and remember corrected matches`.

### Task 6: Real-data check and docs

- [ ] **Step 1:** With the USDA zips extracted under `data/usda/`, run `npm run seed:usda -w server` → prints ≥ 7,000 foods.
- [ ] **Step 2:** Re-run the M1 typed meal ("180g chicken breast, 150g cooked rice, 5g olive oil") on the e2e database; record kcal/P and latency. Expected: within ±10% of ≈535 kcal / ≈60 g P, analysis ≤ 10 s warm.
- [ ] **Step 3:** Update `docs/SETUP.md` step 8 (where to unzip, the seed command) and `README.md`.
- [ ] **Step 4:** Commit `docs: USDA seeding instructions and grounding results`.
