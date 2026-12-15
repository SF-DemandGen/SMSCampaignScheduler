r"""Schedule two-way campaigns from a plan file (used when scheduling from the chat).

  python chat_schedule.py plan.json            -> DRY RUN: checks everything, changes nothing
  python chat_schedule.py plan.json --live     -> imports, creates two-way campaigns, schedules pushes

plan.json: [{"kind": "initial"|"followup"|"followup2", "csv": "C:\\...\\DNC_X.csv" (initial only),
             "list_name": "DNC_X", "campaign_name": "...", "channel": "+1...", "date": "YYYY-MM-DD",
             "time": "HH:MM", "message": "...", "exclude": [215042]}]

Initial CSVs reach TrueDialog through the live Worker's signed link (/f/<id>/<exp>/<sig>/<name>.csv),
so TrueDialog's Import page shows the DB file name. The CSV is stored in D1 only during the import.
"""
import csv
import hashlib
import hmac
import io
import json
import re
import secrets
import subprocess
import sys
import time
from pathlib import Path

import run as core

ROOT = Path(__file__).parent
WORKER = "https://true-dialog-automation.shakeelzain04.workers.dev"
CF = ROOT / "cloudflare"


def clean_csv(path):
    rows = list(csv.DictReader(open(path, encoding="utf-8-sig")))
    out, seen, bad = [], set(), 0
    for r in rows:
        d = re.sub(r"\D", "", r.get("Phone", "") or "")
        if len(d) == 10:
            d = "1" + d
        if len(d) != 11 or not d.startswith("1") or d in seen:
            bad += 1
            continue
        seen.add(d)
        out.append([(r.get("First Name") or "").strip(), (r.get("Last Name") or "").strip(), d])
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(["First Name", "Last Name", "Phone"])
    w.writerows(out)
    return buf.getvalue(), len(rows), len(out), bad


def d1(sql_text):
    f = ROOT / ".tmp_d1.sql"
    f.write_text(sql_text, encoding="utf-8")
    try:
        r = subprocess.run(f'npx wrangler d1 execute td-dashboard --remote --file="{f}"', cwd=CF, shell=True,
                           capture_output=True, text=True, timeout=180)
        if '"success": true' not in r.stdout:
            raise RuntimeError("D1 write failed: " + (r.stdout + r.stderr)[-400:])
    finally:
        f.unlink(missing_ok=True)


def signed_url(secret, file_id, name, ttl=15 * 60):
    exp = int(time.time()) + ttl
    sig = hmac.new(secret.encode(), f"{file_id}|{exp}".encode(), hashlib.sha256).hexdigest()
    safe = re.sub(r"[\\/?#&=]", "_", name)
    from urllib.parse import quote
    return f"{WORKER}/f/{quote(file_id)}/{exp}/{sig}/{quote(safe)}.csv"


def main():
    plan = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    live = "--live" in sys.argv
    s = core.load_settings()
    problems = []
    for p in plan:
        msg = p["message"]
        print(f"- {p['kind']:9} {p['date']} {p['time']} PKT  {p['channel']}  '{p['campaign_name']}'  list '{p['list_name']}'"
              f"  exclude {p.get('exclude', [])}")
        if p["kind"] == "initial":
            text, rows, valid, bad = clean_csv(p["csv"])
            p["_csv"] = text
            print(f"    file {Path(p['csv']).name}: {rows} rows, {valid} valid, {bad} removed")
        if "stop" not in msg.lower():
            problems.append(f"{p['campaign_name']}: no STOP text")
        if len(msg) > 160:
            problems.append(f"{p['campaign_name']}: {len(msg)} chars")
    if problems:
        print("PROBLEMS:", *problems, sep="\n  ")
        return 1
    if not live:
        print("DRY RUN - nothing changed.")
        return 0
    td = core.TD(s)
    out = []
    for p in plan:
        st = {"list_name": p["list_name"], "campaign_name": p["campaign_name"], "message": p["message"],
              "channel": p["channel"], "exclude": p.get("exclude", []), "run_at": p["time"],
              "date": __import__("datetime").date.fromisoformat(p["date"])}
        rec = {"campaign": p["campaign_name"]}
        try:
            if p["kind"] == "initial":
                fid = "c" + secrets.token_hex(10)
                d1(f"INSERT INTO files (id, csv) VALUES ('{fid}', '{p['_csv'].replace(chr(39), chr(39) * 2)}');")
                try:
                    url = signed_url(s["SIGNING_SECRET"], fid, p["list_name"])
                    rec["import_id"], rec["list_id"] = core.do_import(td, {**st, "source": url})
                finally:
                    d1(f"DELETE FROM files WHERE id = '{fid}';")
            else:
                rec["list_id"] = p.get("list_id") or find_list(td, p["list_name"])
            rec["campaign_id"], rec["question_id"] = core.do_campaign(td, st)
            rec["push_id"] = core.do_schedule(td, st, rec["campaign_id"], rec["list_id"])
        except Exception as e:  # noqa: BLE001
            rec["error"] = str(e)[:400]
            print("   ERROR:", rec["error"])
        out.append(rec)
        print("  ", rec)
    (ROOT / "logs").mkdir(exist_ok=True)
    (ROOT / "logs" / f"chat_{time.strftime('%Y%m%d_%H%M%S')}.json").write_text(json.dumps(out, indent=2))
    return 0


def find_list(td, name):
    lists = td.get("/contactlist") or []
    m = [l for l in lists if l.get("name") == name]
    if not m:
        raise RuntimeError(f"no list named '{name}'")
    return max(m, key=lambda l: l["id"])["id"]


if __name__ == "__main__":
    sys.exit(main())
