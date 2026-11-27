r"""TrueDialog Campaign Dashboard (local test version).

Start:  double-click "Start Dashboard.bat"  (or: python app.py, then open http://127.0.0.1:5000)
The dashboard only listens on this computer. Nothing is created in TrueDialog until you confirm on the
Review page (tick the box AND type YES). Pushes are always scheduled (execute=false), never sent now.
"""
import csv
import io
import json
import re
import secrets
import threading
import urllib.parse
import urllib.request
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from flask import (Flask, Response, abort, flash, jsonify, redirect, render_template, request,
                   url_for)

import filelink
import plan as planner
import run as core

ROOT = Path(__file__).parent
DATA = ROOT / "data"
SHEETS_DIR = DATA / "sheets"
SHEETS_DIR.mkdir(parents=True, exist_ok=True)
JOBS_FILE = DATA / "jobs.json"
SHEETS_FILE = DATA / "sheets.json"
SETTINGS_FILE = DATA / "settings.json"
SCHEDULE_FILE = DATA / "schedule.json"
PKT = timezone(timedelta(hours=5))
CONFIG_FILE = ROOT / "input" / "config.json"

app = Flask(__name__)
app.secret_key = secrets.token_hex(16)
app.config["MAX_CONTENT_LENGTH"] = 200 * 1024 * 1024
lock = threading.Lock()

TIME_ZONES = [("Asia/Karachi", "PKT · Asia/Karachi"), ("America/New_York", "US Eastern"),
              ("America/Chicago", "US Central"), ("America/Los_Angeles", "US Pacific")]
HEADERS = ["First Name", "Last Name", "Phone"]


# ---------------------------------------------------------------- storage
def _read(path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def _write(path, data):
    path.write_text(json.dumps(data, indent=2, default=str), encoding="utf-8")


def load_settings():
    if SETTINGS_FILE.exists():
        s = _read(SETTINGS_FILE, {})
        for t in s.get("templates", []):
            t.setdefault("category", "Med")
        s.setdefault("defaults", {}).setdefault("times_pm", True)
        return s
    cfg = _read(CONFIG_FILE, {})
    s = {
        "numbers": [{"number": n, "name": nm} for n, nm in cfg.get("sender_names", {}).items()],
        "templates": [
            {"id": "t-med-ini", "name": "Med · Initial (EHR demo)", "kind": "initial",
             "text": "Hi! Are you interested in a demo of Electronic Health Record Software for doctors and medical "
                     "professionals? Reply YES for a demo. Text STOP to End."},
            {"id": "t-med-fu", "name": "Med · Followup (EHR check-in)", "kind": "followup",
             "text": cfg.get("templates", {}).get("followup", "")},
        ],
        "exclude_lists": [{"id": core.LEADS_LIST_ID, "name": "Leads List"}],
        "defaults": {"time": "18:00", "tz": "Asia/Karachi", "followup_days": 4, "times_pm": True},
    }
    for t in s["templates"]:
        t["category"] = "Med"
    _write(SETTINGS_FILE, s)
    return s


def template_for(settings, category, kind):
    for t in settings.get("templates", []):
        if t.get("kind") == kind and t.get("category", "").lower() == (category or "").lower():
            return t["text"]
    return ""


def load_schedule():
    return _read(SCHEDULE_FILE, {"tabs": []})


def save_schedule(s):
    _write(SCHEDULE_FILE, s)


def save_settings(s):
    _write(SETTINGS_FILE, s)


def load_sheets():
    return _read(SHEETS_FILE, [])


def save_sheets(s):
    _write(SHEETS_FILE, s)


def load_jobs():
    if JOBS_FILE.exists():
        return _read(JOBS_FILE, [])
    jobs = []
    for f in sorted((ROOT / "logs").glob("created_*.json")):   # pushes made from the terminal test
        for rec in json.loads(f.read_text(encoding="utf-8")):
            if rec.get("push_id"):
                jobs.append({
                    "id": f"cli-{rec['push_id']}", "created": f.stem.replace("created_", ""), "kind": rec["kind"],
                    "channel": "+16612205333", "sender": "Med Opera", "time": "18:00", "tz": "Asia/Karachi",
                    "status": "done", "message": "",
                    "items": [{"kind": rec["kind"], "list_name": "Med Mar MP 8.8 1.1 1 (1) 1",
                               "list_id": rec.get("list_id"), "campaign_name": rec.get("campaign_name", ""),
                               "date": rec["date"], "campaign_id": rec.get("campaign_id"), "push_id": rec["push_id"],
                               "exclude": rec.get("exclude_list_ids", []), "status": "done", "step": "Scheduled",
                               "count": 21}]})
    _write(JOBS_FILE, jobs)
    return jobs


def save_jobs(jobs):
    _write(JOBS_FILE, jobs)


def get_job(job_id):
    for j in load_jobs():
        if j["id"] == job_id:
            return j
    abort(404)


def update_job(job_id, fn):
    with lock:
        jobs = load_jobs()
        for j in jobs:
            if j["id"] == job_id:
                fn(j)
        save_jobs(jobs)


def td():
    return core.TD(core.load_settings())


def all_pushes():
    out = []
    for j in load_jobs():
        for it in j["items"]:
            if it.get("push_id"):
                out.append(dict(it, kind=it.get("kind", j["kind"]), job=j["id"],
                                channel=it.get("channel", j["channel"]), sender=it.get("sender", j.get("sender", "")),
                                time=it.get("time", j["time"]), tz=it.get("tz", j["tz"])))
    return sorted(out, key=lambda p: (p["date"], p["kind"] != "initial"))


# ---------------------------------------------------------------- sheets library
def _clean_rows(rows):
    good, problems, seen = [], {"invalid": 0, "duplicate": 0}, set()
    for r in rows:
        r = {str(k).strip(): ("" if v is None else str(v).strip()) for k, v in r.items() if k is not None}
        digits = re.sub(r"\D", "", r.get("Phone", ""))
        if len(digits) == 10:
            digits = "1" + digits
        if len(digits) != 11 or not digits.startswith("1"):
            problems["invalid"] += 1
        elif digits in seen:
            problems["duplicate"] += 1
        else:
            seen.add(digits)
            good.append({"First Name": r.get("First Name", ""), "Last Name": r.get("Last Name", ""), "Phone": digits})
    return good, problems


def _rows_from_upload(filename, raw):
    if filename.lower().endswith(".xlsx"):
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
        it = wb.worksheets[0].iter_rows(values_only=True)
        header = [str(h).strip() if h is not None else "" for h in next(it, [])]
        rows = []
        for vals in it:
            if vals is None or all(v is None or str(v).strip() == "" for v in vals):
                continue
            rows.append({h: (int(v) if isinstance(v, float) and v.is_integer() else v) for h, v in zip(header, vals)})
        return header, rows
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig", errors="replace")))
    return [h.strip() for h in (reader.fieldnames or [])], list(reader)


def add_sheet(name, header, rows, source, link=None):
    missing = [h for h in HEADERS if h not in header]
    good, problems = _clean_rows(rows) if not missing else ([], {"invalid": 0, "duplicate": 0})
    sid = uuid.uuid4().hex[:10]
    with (SHEETS_DIR / f"{sid}.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=HEADERS)
        w.writeheader()
        w.writerows(good)
    rec = {"id": sid, "name": name, "source": source, "uploaded": datetime.now().isoformat(timespec="seconds"),
           "rows": len(rows), "valid": len(good), "invalid": problems["invalid"], "duplicate": problems["duplicate"],
           "missing": missing, "used": None, "link": link}
    with lock:
        s = load_sheets()
        s.append(rec)
        save_sheets(s)
    return rec


def sheet_from_link(link):
    url = core.sheet_to_csv_url(link.strip())
    with urllib.request.urlopen(url, timeout=60) as r:
        disp = r.headers.get("Content-Disposition", "")
        raw = r.read()
    m = re.search(r"filename\*=UTF-8''([^;]+)", disp) or re.search(r"filename=\"?([^\";]+)", disp)
    name = urllib.parse.unquote(m.group(1)).strip() if m else "Google Sheet"
    name = re.sub(r"\.csv$", "", name)
    name = re.sub(r" - (Untitled|Sheet\d*)$", "", name).strip()
    header, rows = _rows_from_upload("x.csv", raw)
    return add_sheet(name, header, rows, "Google Sheet link", link=url)


def known_lists():
    followed = {it.get("list_id") for j in load_jobs() for it in j["items"]
                if it.get("kind", j["kind"]) == "followup" and it.get("push_id") and not it.get("cancelled")}
    seen, out = set(), []
    for j in load_jobs():
        for it in j["items"]:
            if it.get("kind", j["kind"]) == "initial" and it.get("list_id") and it["list_id"] not in seen:
                seen.add(it["list_id"])
                out.append({"list_id": it["list_id"], "list_name": it["list_name"], "initial_date": it.get("date"),
                            "count": it.get("count"), "has_followup": it["list_id"] in followed})
    return out


def campaign_name(sender, kind, d):
    return f"{sender} {kind.capitalize()} {d:%d-%m-%y}"


# ---------------------------------------------------------------- background runner
def run_job(job_id):
    client = td()

    def set_item(i, **kw):
        update_job(job_id, lambda j: j["items"][i].update(kw))

    td_lists = {}

    def find_list_id(job, name):
        for x in job["items"]:                       # an Initial in this same run
            if x.get("kind", job["kind"]) == "initial" and x["list_name"] == name and x.get("list_id"):
                return x["list_id"]
        for l in known_lists():                      # made earlier from this dashboard
            if l["list_name"] == name:
                return l["list_id"]
        if not td_lists:                             # made by hand in TrueDialog (read-only lookup)
            for l in client.get("/contactlist") or []:
                if l.get("name") == name and l["id"] > td_lists.get(name, 0):
                    td_lists[name] = l["id"]
            td_lists.setdefault("__loaded__", 1)
        return td_lists.get(name)

    try:
        n = len(get_job(job_id)["items"])
        for i in range(n):
            job = get_job(job_id)
            it = job["items"][i]
            if it.get("status") == "done":
                continue
            kind = it.get("kind", job["kind"])
            d = date.fromisoformat(it["date"])
            msg = it.get("message") or (job["message"] if kind == job["kind"] else job.get("fu_message", ""))
            st = {"list_name": it["list_name"], "campaign_name": it["campaign_name"], "message": msg,
                  "channel": it.get("channel", job["channel"]), "exclude": it["exclude"],
                  "run_at": it.get("time", job["time"]), "date": d}
            try:
                if kind != "initial" and not it.get("list_id"):
                    if it.get("parent") is not None:
                        lid = job["items"][it["parent"]].get("list_id")
                    else:
                        lid = find_list_id(job, it["list_name"])
                    if not lid:
                        raise RuntimeError(f"no TrueDialog list named '{it['list_name']}' yet - its Initial must run first")
                    it["list_id"] = lid
                    set_item(i, list_id=lid)
                if kind == "initial" and not it.get("list_id"):
                    sheet = next((s for s in load_sheets() if s["id"] == it["sheet_id"]), {})
                    if sheet.get("link"):
                        set_item(i, status="running", step="Importing contacts…")
                        aid, lid = core.do_import(client, {**st, "source": sheet["link"]})
                    else:
                        set_item(i, status="running", step="Creating temporary file link…")
                        url, token = filelink.share(SHEETS_DIR / f"{it['sheet_id']}.csv")
                        try:
                            set_item(i, step="Importing contacts…")
                            aid, lid = core.do_import(client, {**st, "source": url})
                        finally:
                            filelink.unshare(token)
                    set_item(i, import_id=aid, list_id=lid)
                    it["list_id"] = lid
                    with lock:
                        s = load_sheets()
                        for sh in s:
                            if sh["id"] == it["sheet_id"]:
                                sh["used"] = {"job": job_id, "list_id": lid, "date": it["date"]}
                        save_sheets(s)
                if not it.get("campaign_id"):
                    set_item(i, status="running", step="Creating campaign…")
                    cid, qid = core.do_campaign(client, st)
                    set_item(i, campaign_id=cid, question_id=qid)
                    it["campaign_id"] = cid
                set_item(i, status="running", step="Scheduling…")
                saved_tz, core.TIME_ZONE = core.TIME_ZONE, it.get("tz", job["tz"])
                try:
                    pid = core.do_schedule(client, st, it["campaign_id"], it["list_id"])
                finally:
                    core.TIME_ZONE = saved_tz
                set_item(i, push_id=pid, status="done", step="Scheduled", error=None)
            except Exception as e:  # noqa: BLE001
                set_item(i, status="error", step="Stopped", error=str(e)[:500])
    finally:
        filelink.stop()
        update_job(job_id, lambda j: j.update(
            status="error" if any(x.get("status") == "error" for x in j["items"]) else "done"))


# ---------------------------------------------------------------- wizard (home)
def plan_rows(d_from, d_to, tab_filter=""):
    """Every event in the uploaded schedule between two dates, with readiness checks."""
    s = load_settings()
    sheets_by_name = {}
    for sh in sorted(load_sheets(), key=lambda x: x["uploaded"]):
        if not sh["missing"]:
            sheets_by_name[sh["name"]] = sh
    active = {p["campaign_name"]: p for p in all_pushes() if not p.get("cancelled")}
    known = {l["list_name"] for l in known_lists()}
    initial_lists = set()
    excl = s["exclude_lists"][0] if s.get("exclude_lists") else None
    now = datetime.now(PKT)
    r2_ready = bool(filelink._r2_settings())
    rows = []
    for tab in load_schedule()["tabs"]:
        for ev in tab["events"]:
            if ev["kind"] == "initial":
                initial_lists.add((tab["tab"], ev["list_name"], ev["date"]))
    for tab in load_schedule()["tabs"]:
        if tab_filter and tab["tab"] != tab_filter:
            continue
        for ev in tab["events"]:
            d = date.fromisoformat(ev["date"])
            if not (d_from <= d <= d_to):
                continue
            t = tab.get("time") or s["defaults"]["time"]
            hh, mm = (int(x) for x in t.split(":"))
            when = datetime(d.year, d.month, d.day, hh, mm, tzinfo=PKT)
            kind = ev["kind"]
            name = f"{tab['name']} {planner.LABEL[kind]} {d:%d-%m-%y}"
            msg = tab["templates"].get(kind) or template_for(s, tab["category"], kind)
            problems, notes = [], []
            sheet = None
            if when <= now:
                problems.append("time already passed")
            if not tab.get("number"):
                problems.append("no sending number in row 1")
            if not msg:
                problems.append(f"no {planner.LABEL[kind]} message for {tab['category']} (add it in Settings)")
            elif "stop" not in msg.lower():
                problems.append("message has no STOP text")
            if kind == "initial":
                sheet = sheets_by_name.get(ev["list_name"])
                if not sheet:
                    problems.append(f"contact file '{ev['list_name']}.csv' not uploaded")
                elif not sheet.get("link"):
                    notes.append("CSV sent via Cloudflare R2" if r2_ready else
                                 "CSV file: needs Cloudflare R2 set up in Settings to import")
            else:
                earlier_initial = any(tn == tab["tab"] and ln == ev["list_name"] and di < ev["date"]
                                      for tn, ln, di in initial_lists)
                if ev["list_name"] in known:
                    notes.append("list exists")
                elif earlier_initial:
                    notes.append("uses the list from its Initial (that Initial must run first, in this run or before)")
                else:
                    notes.append("list looked up in TrueDialog by name")
            done = active.get(name)
            rows.append({
                "key": f"{tab['tab']}|{ev['date']}|{kind}|{ev['list_name']}",
                "tab": tab["tab"], "sender": tab["name"], "category": tab["category"],
                "number": tab.get("number"), "date": ev["date"], "time": t, "kind": kind,
                "label": planner.LABEL[kind], "list_name": ev["list_name"], "campaign_name": name, "message": msg,
                "sheet_id": sheet["id"] if sheet else None, "count": sheet["valid"] if sheet else None,
                "exclude": [excl["id"]] if (kind != "initial" and excl) else [],
                "exclude_name": excl["name"] if (kind != "initial" and excl) else "",
                "problems": problems, "notes": notes, "done_push": done["push_id"] if done else None,
            })
    # a Followup that needs its Initial's list: that Initial must already be scheduled, or be ready in this view
    scheduled_initial = {p["list_name"] for p in all_pushes() if p["kind"] == "initial" and not p.get("cancelled")}
    ready_initial = {(r["tab"], r["list_name"]) for r in rows if r["kind"] == "initial" and not r["problems"]}
    for r in rows:
        if r["kind"] != "initial" and not r["done_push"] and r["list_name"] not in known \
                and r["list_name"] not in scheduled_initial and (r["tab"], r["list_name"]) not in ready_initial:
            r["problems"].append("its Initial is not scheduled yet")
    rows.sort(key=lambda r: (r["date"], r["time"], r["tab"], r["kind"] != "initial"))
    return rows


@app.route("/")
def home():
    sched = load_schedule()
    tabs = sched["tabs"]
    all_dates = sorted(ev["date"] for t in tabs for ev in t["events"])
    today = date.today()
    d_from = request.args.get("from") or today.isoformat()
    default_to = max(all_dates[-1], today.isoformat()) if all_dates else (today + timedelta(days=7)).isoformat()
    d_to = request.args.get("to") or default_to
    tab_filter = request.args.get("tab", "")
    rows = plan_rows(date.fromisoformat(d_from), date.fromisoformat(d_to), tab_filter) if tabs else []
    sheets = load_sheets()
    running = [j for j in load_jobs() if j.get("status") == "running"]
    return render_template("plan.html", tabs=tabs, rows=rows, d_from=d_from, d_to=d_to, tab_filter=tab_filter,
                           first_date=all_dates[0] if all_dates else "", last_date=all_dates[-1] if all_dates else "",
                           sheet_count=len([x for x in sheets if not x["missing"]]), running=running,
                           uploaded=sched.get("uploaded"))


def set_tab_name(t, short):
    short = re.sub(r"^\s*TD\s+", "", short).strip()
    t["tab"], t["name"] = f"TD {short}", short
    t["category"] = short.split()[0] if short else ""


def fix_tab_name(t, s):
    """A CSV saved without '(TD Med Opera)' in its file name: take the name from the known sending number."""
    if re.match(r"^\s*TD\s", t["tab"]):
        return
    known = next((n["name"] for n in s["numbers"] if n["number"] == t.get("number")), None)
    if known:
        set_tab_name(t, known)


@app.route("/schedule/rename", methods=["POST"])
def rename_tab():
    sched = load_schedule()
    old, new_name = request.form["tab"], request.form.get("name", "").strip()
    if new_name:
        for t in sched["tabs"]:
            if t["tab"] == old:
                set_tab_name(t, new_name)
                s = load_settings()
                for n in s["numbers"]:
                    if n["number"] == t.get("number"):
                        n["name"] = t["name"]
                save_settings(s)
        save_schedule(sched)
        flash(f"Renamed to '{new_name}'. Campaign names and templates now use it.", "ok")
    return redirect(url_for("home"))


@app.route("/upload-schedule", methods=["POST"])
def upload_schedule():
    s = load_settings()
    sched = load_schedule()
    got = []
    for f in request.files.getlist("schedule"):
        if not f or not f.filename:
            continue
        try:
            tabs = planner.parse_upload(f.filename, f.read(), s["defaults"].get("times_pm", True))
        except Exception as e:  # noqa: BLE001
            flash(f"{f.filename}: could not be read ({e})", "err")
            continue
        if not tabs:
            flash(f"{f.filename}: no sending number or schedule found.", "err")
        for t in tabs:
            fix_tab_name(t, s)
            sched["tabs"] = [x for x in sched["tabs"] if x["tab"] != t["tab"]] + [t]
            got.append(t)
            if t["number"] and not any(n["number"] == t["number"] for n in s["numbers"]):
                s["numbers"].append({"number": t["number"], "name": t["name"]})
    if got:
        sched["uploaded"] = datetime.now().isoformat(timespec="seconds")
        save_schedule(sched)
        save_settings(s)
        flash("Schedule loaded: " + ", ".join(f"{t['tab']} ({len(t['events'])} sends)" for t in got), "ok")
    return redirect(url_for("home"))


@app.route("/schedule/clear", methods=["POST"])
def clear_schedule():
    save_schedule({"tabs": []})
    flash("Schedule sheet removed from the dashboard (nothing changed in TrueDialog).", "ok")
    return redirect(url_for("home"))


@app.route("/plan/review", methods=["POST"])
def plan_review():
    f = request.form
    keys = set(f.getlist("key"))
    rows = [r for r in plan_rows(date.fromisoformat(f["from"]), date.fromisoformat(f["to"]), f.get("tab", ""))
            if r["key"] in keys]
    problems = [f"{r['campaign_name']}: {', '.join(r['problems'])}" for r in rows if r["problems"]]
    if not rows:
        problems.append("Nothing was selected.")
    names = [r["campaign_name"] for r in rows]
    if len(names) != len(set(names)):
        problems.append("Two selected sends would get the same campaign name.")
    items = [{"kind": r["kind"], "list_name": r["list_name"], "sheet_id": r["sheet_id"], "count": r["count"],
              "date": r["date"], "time": r["time"], "tz": "Asia/Karachi", "channel": "+" + (r["number"] or ""),
              "sender": r["sender"], "campaign_name": r["campaign_name"], "message": r["message"],
              "exclude": r["exclude"], "status": "waiting", "step": "Waiting"} for r in rows]
    job = {"id": uuid.uuid4().hex[:10], "created": datetime.now().isoformat(timespec="seconds"), "kind": "plan",
           "channel": items[0]["channel"] if items else "", "sender": ", ".join(sorted({i["sender"] for i in items})),
           "time": items[0]["time"] if items else "", "tz": "Asia/Karachi", "message": "", "status": "draft",
           "items": items}
    with lock:
        jobs = load_jobs()
        jobs.append(job)
        save_jobs(jobs)
    return render_template("review.html", job=job, problems=problems, settings=load_settings(),
                           total=sum(i.get("count") or 0 for i in items if i["kind"] == "initial"))


@app.route("/manual")
def manual():
    s = load_settings()
    sheets = [x for x in sorted(load_sheets(), key=lambda x: x["uploaded"], reverse=True) if not x["missing"]]
    lists = known_lists()
    upcoming = [p for p in all_pushes() if not p.get("cancelled") and p["date"] >= date.today().isoformat()]
    running = [j for j in load_jobs() if j.get("status") == "running"]
    return render_template("wizard.html", settings=s, sheets=sheets, lists=lists, tzs=TIME_ZONES,
                           upcoming=upcoming[:5], upcoming_total=len(upcoming), running=running,
                           default_date=(date.today() + timedelta(days=1)).isoformat())


@app.route("/new/<kind>")
def new(kind):
    return redirect(url_for("manual", mode=kind))


@app.route("/sheets", methods=["GET", "POST"])
def sheets():
    if request.method == "POST":
        added, errors = [], []
        for f in request.files.getlist("files"):
            if not f or not f.filename:
                continue
            if not f.filename.lower().endswith((".xlsx", ".csv")):
                errors.append(f"{f.filename}: only .xlsx or .csv files")
                continue
            try:
                header, rows = _rows_from_upload(f.filename, f.read())
                name = re.sub(r"\.(xlsx|csv)$", "", Path(f.filename).name, flags=re.I).strip()
                added.append(add_sheet(name, header, rows, "Uploaded file"))
            except Exception as e:  # noqa: BLE001
                errors.append(f"{f.filename}: could not be read ({e})")
        for link in [l for l in request.form.get("links", "").splitlines() if l.strip()]:
            try:
                added.append(sheet_from_link(link))
            except Exception as e:  # noqa: BLE001
                errors.append(f"Link could not be read ({e}). Is it shared as 'Anyone with the link'?")
        for e in errors:
            flash(e, "err")
        for a in added:
            if a["missing"]:
                flash(f"{a['name']}: missing columns {', '.join(a['missing'])}", "err")
        if added:
            flash(f"Added {len(added)} sheet(s): " + ", ".join(a["name"] for a in added), "ok")
        return redirect(request.form.get("next") or url_for("sheets"))
    return render_template("sheets.html", sheets=sorted(load_sheets(), key=lambda s: s["uploaded"], reverse=True))


@app.route("/sheets/<sid>/delete", methods=["POST"])
def delete_sheet(sid):
    with lock:
        save_sheets([x for x in load_sheets() if x["id"] != sid])
    p = SHEETS_DIR / f"{sid}.csv"
    if p.exists():
        p.unlink()
    flash("Sheet removed (nothing changed in TrueDialog).", "ok")
    return redirect(request.form.get("next") or url_for("sheets"))


@app.route("/review", methods=["POST"])
def review():
    s = load_settings()
    f = request.form
    mode = f["mode"]
    num = f["channel"]
    sender = next((n["name"] for n in s["numbers"] if n["number"] == num), "")
    start = date.fromisoformat(f["date"])
    spread = f.get("spread", "daily")
    exclude = [int(f["exclude"])] if f.get("exclude", "none") != "none" else []
    auto_fu = mode == "initial" and f.get("auto_fu") == "on"
    fu_days = int(f.get("fu_days") or 4)
    fu_exclude = [int(f["fu_exclude"])] if f.get("fu_exclude", "none") != "none" else []
    picked = f.getlist("pick")
    if mode == "initial":
        by_id = {x["id"]: x for x in load_sheets()}
        sources = [{"sheet_id": p, "list_name": by_id[p]["name"], "count": by_id[p]["valid"]}
                   for p in picked if p in by_id]
    else:
        lists = {str(l["list_id"]): l for l in known_lists()}
        sources = [{"list_id": lists[p]["list_id"], "list_name": lists[p]["list_name"], "count": lists[p]["count"]}
                   for p in picked if p in lists]
    items = []
    for n, src in enumerate(sources):
        d = start + timedelta(days=n if spread == "daily" else 0)
        items.append({**src, "kind": mode, "date": d.isoformat(), "campaign_name": campaign_name(sender, mode, d),
                      "exclude": exclude, "status": "waiting", "step": "Waiting"})
    if auto_fu:
        for idx in range(len(items)):
            ini = items[idx]
            d = date.fromisoformat(ini["date"]) + timedelta(days=fu_days)
            items.append({"kind": "followup", "parent": idx, "list_name": ini["list_name"], "count": ini["count"],
                          "date": d.isoformat(), "campaign_name": campaign_name(sender, "followup", d),
                          "exclude": fu_exclude, "status": "waiting", "step": "Waiting"})
    msg, fu_msg = f["message"].strip(), f.get("fu_message", "").strip()
    problems = []
    if not items:
        problems.append("No sheet or list was selected.")
    if start <= date.today():
        problems.append("The first date must be after today.")
    for label, m in [("Message", msg)] + ([("Followup message", fu_msg)] if auto_fu else []):
        if "stop" not in m.lower():
            problems.append(f"{label} has no STOP opt-out text.")
        if len(m) > 160:
            problems.append(f"{label} is {len(m)} characters (over 160 = more than 1 SMS each).")
    names = [i["campaign_name"] for i in items]
    if len(names) != len(set(names)):
        problems.append("Two campaigns would get the same name. Choose 'One per day'.")
    job = {"id": uuid.uuid4().hex[:10], "created": datetime.now().isoformat(timespec="seconds"), "kind": mode,
           "channel": "+" + num, "sender": sender, "time": f["time"], "tz": f["tz"], "message": msg,
           "fu_message": fu_msg if auto_fu else "", "status": "draft", "items": items}
    with lock:
        jobs = load_jobs()
        jobs.append(job)
        save_jobs(jobs)
    return render_template("review.html", job=job, problems=problems, settings=s,
                           total=sum(i.get("count") or 0 for i in items))


@app.route("/run/<job_id>", methods=["POST"])
def start(job_id):
    job = get_job(job_id)
    if job["status"] != "draft":
        return redirect(url_for("progress", job_id=job_id))
    if request.form.get("confirm") != "on" or request.form.get("yes", "").strip() != "YES":
        return render_template("review.html", job=job, problems=["Tick the box and type YES to schedule."],
                               settings=load_settings(), total=sum(i.get("count") or 0 for i in job["items"]))
    update_job(job_id, lambda j: j.update(status="running"))
    threading.Thread(target=run_job, args=(job_id,), daemon=True).start()
    return redirect(url_for("progress", job_id=job_id))


@app.route("/retry/<job_id>", methods=["POST"])
def retry(job_id):
    update_job(job_id, lambda j: j.update(status="running"))
    threading.Thread(target=run_job, args=(job_id,), daemon=True).start()
    return redirect(url_for("progress", job_id=job_id))


@app.route("/progress/<job_id>")
def progress(job_id):
    return render_template("progress.html", job=get_job(job_id))


@app.route("/api/job/<job_id>")
def api_job(job_id):
    return jsonify(get_job(job_id))


# ---------------------------------------------------------------- scheduled / history
@app.route("/scheduled")
def scheduled():
    return render_template("scheduled.html", pushes=all_pushes())


@app.route("/api/push/<int:push_id>")
def api_push(push_id):
    try:
        p = td().get(f"/action-pushCampaign/{push_id}")
        s = (p.get("schedules") or [{}])[0]
        return jsonify({"status": p.get("status"), "process": s.get("processStatus"),
                        "when": f"{(s.get('startFrom') or '')[:10]} {s.get('runAt') or ''} {s.get('timeZone') or ''}"})
    except Exception as e:  # noqa: BLE001
        return jsonify({"status": "unknown", "error": str(e)[:200]})


@app.route("/cancel/<int:push_id>", methods=["POST"])
def cancel(push_id):
    if request.form.get("yes", "").strip() != "CANCEL":
        return redirect(url_for("scheduled"))
    td().call("DELETE", f"/action-pushCampaign/{push_id}")
    with lock:
        jobs = load_jobs()
        for j in jobs:
            for it in j["items"]:
                if it.get("push_id") == push_id:
                    it["cancelled"] = True
                    it["step"] = "Cancelled"
        save_jobs(jobs)
    flash(f"Push {push_id} cancelled in TrueDialog.", "ok")
    return redirect(url_for("scheduled"))


@app.route("/history")
def history():
    jobs = [j for j in load_jobs() if j.get("status") != "draft"]
    jobs.sort(key=lambda j: j["created"], reverse=True)
    rows = all_pushes()
    stats = {"pushes": len([r for r in rows if not r.get("cancelled")]),
             "contacts": sum(r.get("count") or 0 for r in rows if not r.get("cancelled") and r["kind"] == "initial"),
             "cancelled": len([r for r in rows if r.get("cancelled")]),
             "sheets": len([s for s in load_sheets() if s["used"]])}
    return render_template("history.html", jobs=jobs, stats=stats)


@app.route("/history.csv")
def history_csv():
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Send date", "Time", "Time zone", "Type", "Campaign", "List", "List ID", "Contacts", "From",
                "Campaign ID", "Push ID", "Status", "Job created"])
    for j in load_jobs():
        if j.get("status") == "draft":
            continue
        for it in j["items"]:
            w.writerow([it.get("date"), it.get("time", j["time"]), it.get("tz", j["tz"]), it.get("kind", j["kind"]),
                        it.get("campaign_name"), it.get("list_name"), it.get("list_id"), it.get("count"),
                        it.get("channel", j["channel"]), it.get("campaign_id"),
                        it.get("push_id"), "Cancelled" if it.get("cancelled") else it.get("step"), j["created"]])
    return Response(out.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": f"attachment; filename=sms_history_{date.today()}.csv"})


# ---------------------------------------------------------------- settings
@app.route("/settings/r2-test", methods=["POST"])
def r2_test():
    ok, msg = filelink.r2_check()
    flash(msg, "ok" if ok else "err")
    return redirect(url_for("settings"))


@app.route("/settings", methods=["GET", "POST"])
def settings():
    s = load_settings()
    if request.method == "POST":
        a = (request.form.getlist("action") or [""])[-1]   # a clicked button's value wins over the hidden field
        if a == "add_number":
            num = re.sub(r"\D", "", request.form.get("number", ""))
            name = request.form.get("name", "").strip()
            if len(num) == 10:
                num = "1" + num
            if len(num) != 11 or not name:
                flash("Enter an 11-digit US number (1XXXXXXXXXX) and a name.", "err")
            else:
                s["numbers"] = [n for n in s["numbers"] if n["number"] != num] + [{"number": num, "name": name}]
                flash(f"Saved +{num} · {name}", "ok")
        elif a == "del_number":
            s["numbers"] = [n for n in s["numbers"] if n["number"] != request.form["number"]]
            flash("Number removed.", "ok")
        elif a == "save_template":
            tid = request.form.get("id") or "t-" + uuid.uuid4().hex[:6]
            t = {"id": tid, "name": request.form["name"].strip(), "kind": request.form["kind"],
                 "category": request.form.get("category", "Med").strip() or "Med",
                 "text": request.form["text"].strip()}
            if not t["name"] or not t["text"]:
                flash("A template needs a name and a message.", "err")
            else:
                s["templates"] = [x for x in s["templates"] if x["id"] != tid] + [t]
                flash(f"Template '{t['name']}' saved.", "ok")
        elif a == "del_template":
            s["templates"] = [x for x in s["templates"] if x["id"] != request.form["id"]]
            flash("Template removed.", "ok")
        elif a == "add_exclude":
            try:
                lid = int(request.form["list_id"])
                s["exclude_lists"] = [x for x in s["exclude_lists"] if x["id"] != lid] + \
                                     [{"id": lid, "name": request.form["name"].strip() or str(lid)}]
                flash("Exclude list saved.", "ok")
            except ValueError:
                flash("List ID must be a number.", "err")
        elif a == "del_exclude":
            s["exclude_lists"] = [x for x in s["exclude_lists"] if str(x["id"]) != request.form["list_id"]]
            flash("Exclude list removed.", "ok")
        elif a == "defaults":
            s["defaults"] = {"time": request.form["time"], "tz": request.form["tz"],
                             "followup_days": int(request.form.get("followup_days") or 4),
                             "times_pm": request.form.get("times_pm") == "on"}
            flash("Defaults saved.", "ok")
        save_settings(s)
        return redirect(url_for("settings"))
    return render_template("settings.html", settings=s, tzs=TIME_ZONES, r2_ready=bool(filelink._r2_settings()))


if __name__ == "__main__":
    load_settings()
    print("Dashboard: http://127.0.0.1:5000   (Ctrl+C to stop)")
    app.run(host="127.0.0.1", port=5000, debug=False)
