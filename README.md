# Mega-Bite

Private, local-first calorie, macro, workout and weight tracker. Runs on this laptop, used from an iPhone as a Home Screen app over Tailscale. Photos are analyzed by a local Ollama vision model; nothing leaves the machine.

- Design: `docs/specs/2026-12-12-mega-bite-design.md`
- UI brief: `docs/design/ui-brief.md`
- One-time setup (Ollama, power settings, Tailscale, iPhone): `docs/SETUP.md`

## Run

```powershell
npm install
npm run build
npm start            # http://127.0.0.1:3000
```

Development: `npm run dev` (API on :3000) and `npm run dev -w web` (Vite on :5173, proxies /api).

Tests: `npm test`

## Start automatically at login

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-task.ps1
```

Removes with `scripts\uninstall-task.ps1`. The task runs the server hidden and restarts it if it stops.

## How calories are worked out

1. The model reads the photo or note and lists each food with its weight in grams.
2. Each food is matched to the USDA database: a food you corrected before or one of your saved foods is used straight away; otherwise a shortlist of likely USDA entries is built and the model picks the best one.
3. Calories and macros are grams × the USDA values per 100 g. Foods with no good match keep the model's estimate and show an amber dot.
4. In the meal edit sheet, tap an ingredient's matched food to search and pick another. The app remembers that choice for the same food name.

Load the USDA data once with `npm run seed:usda -w server` (see docs/SETUP.md, step 8).

## Your foods (label scanner)

Settings → **Your foods** → **Scan a label**: photograph the nutrition table on a pack, check the numbers, save. When you log that food by name, its exact values are used before any USDA match. You can also add a food by hand or delete one there.

## Demo data

To see Trends and the calendar with a filled-in week:

```
npm run demo -w server -- seed
```

This adds 7 days of meals, 4 workouts and weigh-ins ending today at 90.0 kg. It never changes your own entries (a real weigh-in on the same day is kept). Remove exactly what it added with:

```
npm run demo -w server -- clear
```

## Where things live

- Database: `data/tracker.db` (backups: `data/backups/`, one per day, newest 30 kept)
- Logs: `data/logs/` (14 days)
- Meal photos: `uploads/YYYY-MM-DD/`
- Settings in `.env` (see `.env.example`): `PORT`, `OLLAMA_URL`, `DATA_DIR`, `UPLOADS_DIR`
