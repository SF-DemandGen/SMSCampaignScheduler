# TrueDialog SMS campaign automation

A small dashboard that imports contact CSVs into TrueDialog and schedules two-way SMS campaigns
(Initial, Followup, Followup2) from the team's SMS campaign schedule sheet.

Pushes are always **scheduled** (`execute=false`), never sent immediately, and nothing is created in
TrueDialog until the user ticks a box and types `YES` on the Review page.

## Daily flow

1. **Plan → Contacts folder**: upload the folder of contact CSVs (`First Name, Last Name, Phone`).
   The file name is the TrueDialog list name.
2. **Plan → Schedule sheet**: upload the `.xlsx` (one tab per sending number, e.g. `TD Med Opera`) or the
   tab CSVs. Row 1 = sending number and time (PKT; hours below 12 are PM), row 2 = list names,
   row 3 = batch numbers, then one row per date with `INITIAL` / `Follow up` / `Follow up2`.
3. Pick the dates, review, confirm. For each send the dashboard imports the CSV (Initial only),
   creates the two-way campaign and schedules the push. Followups exclude the first exclude list
   (Leads List).

Campaign names: tab name without `TD ` + type + send date, e.g. `Med Opera Initial 01-01-27`.

## Run locally

```
pip install -r requirements.txt
python app.py            # or double-click "Start Dashboard.bat"
```
Open http://127.0.0.1:5000

Create `settings.env` next to `app.py` (never commit it):

```
TD_API_KEY=...
TD_API_SECRET=...
TD_ACCOUNT_ID=...
# Cloudflare R2 bucket for temporary private links to contact CSVs
R2_ACCOUNT_ID=...
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET=...
```

TrueDialog only imports contacts from a URL, so each CSV is put in R2 with a 15-minute presigned
link and deleted after the import.

## Files

- `app.py` – the dashboard (Flask)
- `plan.py` – reads the schedule sheet
- `run.py` – TrueDialog API calls (import, two-way campaign, scheduled push) and a terminal runner
- `filelink.py` – temporary file links (Cloudflare R2, or a quick tunnel as fallback)
- `docs/openapi.yaml` – TrueDialog's public API spec

Not in the repo (see `.gitignore`): `settings.env`, `data/`, `logs/`, `input/`, `tools/`.

## Online version (Cloudflare) — the one in daily use

Folder `cloudflare/`: a Worker (TypeScript) on the Workers **free** plan with D1 (data + contact CSVs) and
Workflows (background scheduling). Live at `https://true-dialog-automation.shakeelzain04.workers.dev`
(team password). TrueDialog downloads each contact CSV from a signed link the Worker serves for 15 minutes;
the link ends in the DB file name, so TrueDialog's Import page shows the original file name.

Safety: pushes are scheduled only (`execute=false`); a job runs once at a time (double clicks start nothing);
retries resume half-made campaigns instead of making new ones; the **Duplicates** page finds and cancels
extra copies.

## Set up on another laptop

1. Install **Git**, **Node.js** (LTS) and **VS Code**.
2. `git clone https://github.com/ZainShakeel/True-Dialog-Automation.git`
3. `cd True-Dialog-Automation/cloudflare` then `npm install`
4. `npx wrangler login` (browser opens: Allow) — uses the same Cloudflare account, so the same D1 database,
   secrets and live dashboard.
5. Change code, then `npx wrangler deploy` to publish.

Secrets live in Cloudflare, not in this repo. To change one: `npx wrangler secret put NAME`
(`DASHBOARD_PASSWORD`, `TD_API_KEY`, `TD_API_SECRET`, `SIGNING_SECRET`).
For the local Python version only, also create `settings.env` by hand (see above).
