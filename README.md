# Calorie OS

Private, local-first calorie, macro, workout and weight tracker. Runs on this laptop, used from an iPhone as a Home Screen app over Tailscale. Photos are analyzed by a local Ollama vision model; nothing leaves the machine.

- Design: `docs/specs/2026-12-12-calorie-os-design.md`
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

## Where things live

- Database: `data/tracker.db` (backups: `data/backups/`, one per day, newest 30 kept)
- Logs: `data/logs/` (14 days)
- Meal photos: `uploads/YYYY-MM-DD/`
- Settings in `.env` (see `.env.example`): `PORT`, `OLLAMA_URL`, `DATA_DIR`, `UPLOADS_DIR`
