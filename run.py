r"""TrueDialog: import contacts + create two-way campaigns + SCHEDULE pushes (never send now).

  python run.py                 -> DRY RUN. Prints the plan. Makes no API calls.
  python run.py --live          -> Prints the plan, asks you to type YES, then for each event:
                                   import -> create campaign -> PAUSE (check in TrueDialog, type YES)
                                   -> schedule push. Stops at the first error.
  python run.py --live --only 1 -> limit to batch 1 (comma list allowed, e.g. --only 1,2)

Every created ID is written to logs\created_<timestamp>.json so it can be found or removed later.
"""
import argparse
import base64
import csv
import io
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).parent
INPUT = ROOT / "input"
LOGS = ROOT / "logs"
BASE = "https://api.truedialog.com/api/v2.1"

# ---- fixed settings (from the team's existing UI-made imports/campaigns/pushes) ----
SUBSCRIPTION_ID = 26635            # Software_Finder
TIME_ZONE = "Asia/Karachi"         # same as UI pushes
DIALOG_TYPE = 2                    # "Two way" in the UI
QUESTION_TYPE = 3
LEADS_LIST_ID = 215042             # "Leads List" - excluded on FOLLOWUP pushes only
FIELD_MAP = [("First Name", "FirstName"), ("Last Name", "LastName"), ("Phone", "PhoneNumber")]
NAME_DATE = "send"                 # campaign name date: "send" (schedule date) or "created" (today)


# ------------------------------------------------------------------ settings / API
def load_settings():
    out = {}
    for line in (ROOT / "settings.env").read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    return out


class TD:
    def __init__(self, s):
        self.acc = int(s["TD_ACCOUNT_ID"])
        tok = base64.b64encode(f'{s["TD_API_KEY"]}:{s["TD_API_SECRET"]}'.encode()).decode()
        self.headers = {"Authorization": f"Basic {tok}", "Accept": "application/json",
                        "Content-Type": "application/json"}

    def call(self, method, path, body=None):
        url = f"{BASE}/account/{self.acc}{path}"
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(url, data=data, method=method, headers=self.headers)
        try:
            with urllib.request.urlopen(req, timeout=240) as r:
                raw = r.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"{method} {path} -> {e.code}: {e.read().decode(errors='replace')[:800]}")

    def get(self, p): return self.call("GET", p)
    def post(self, p, b): return self.call("POST", p, b)


# ------------------------------------------------------------------ input parsing
def sheet_to_csv_url(url):
    """Turn a Google Sheet share link into its CSV export link. Other URLs are returned as-is."""
    m = re.search(r"docs\.google\.com/spreadsheets/d/([\w-]+)", url)
    if not m:
        return url
    gid = re.search(r"[#&?]gid=(\d+)", url)
    return f"https://docs.google.com/spreadsheets/d/{m.group(1)}/export?format=csv" + (f"&gid={gid.group(1)}" if gid else "")


def parse_schedule(path):
    rows = list(csv.reader(path.open(encoding="utf-8-sig")))
    channel = run_at = None
    for cell in rows[0]:
        c = cell.strip()
        if re.fullmatch(r"\+?1?\d{10,11}", c):
            channel = "+" + c.lstrip("+")
        elif re.fullmatch(r"\d{1,2}:\d{2}", c):
            run_at = c
    base_name = rows[1][1].strip()
    batch_cols = {i: c.strip() for i, c in enumerate(rows[2]) if c.strip().isdigit()}
    templates, events = {}, []
    for r in rows[3:]:
        for i, cell in enumerate(r):
            c = cell.strip()
            nxt = r[i + 1].strip() if i + 1 < len(r) else ""
            if c.endswith(":") and nxt:
                templates[c.rstrip(":").strip().lower()] = nxt
        if r and r[0].strip():
            d = datetime.strptime(r[0].strip(), "%m/%d/%Y").date()
            for i, batch in batch_cols.items():
                kind = r[i].strip().lower() if i < len(r) else ""
                if kind in ("initial", "followup"):
                    events.append({"date": d, "batch": batch, "kind": kind})
    return {"channel": channel, "run_at": run_at, "base_name": base_name,
            "templates": templates, "events": sorted(events, key=lambda e: (e["date"], e["kind"]))}


def load_config():
    cfg = json.loads((INPUT / "config.json").read_text(encoding="utf-8"))
    cfg["templates"] = {k.lower(): v for k, v in cfg.get("templates", {}).items()}
    return cfg


def fetch_contacts(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        text = r.read().decode("utf-8-sig")
    rows = list(csv.DictReader(io.StringIO(text)))
    good, bad, seen = [], [], set()
    for row in rows:
        digits = re.sub(r"\D", "", row.get("Phone", "") or "")
        if len(digits) == 10:
            digits = "1" + digits
        if len(digits) != 11 or not digits.startswith("1"):
            bad.append((row.get("Phone"), "not a valid US number"))
        elif digits in seen:
            bad.append((row.get("Phone"), "duplicate"))
        else:
            seen.add(digits)
            good.append(row)
    headers = list(rows[0].keys()) if rows else []
    return rows, good, bad, headers


# ------------------------------------------------------------------ plan
def build_plan(sched, cfg, only):
    plan, problems = [], []
    today = date.today()
    sender_name = cfg["sender_names"].get(sched["channel"].lstrip("+"))
    if not sender_name:
        problems.append(f"No name for sending number {sched['channel']} in config.json sender_names")
    for ev in sched["events"]:
        if only and ev["batch"] not in only:
            continue
        list_name = f"{sched['base_name']} {ev['batch']}"
        name_date = today if NAME_DATE == "created" else ev["date"]
        camp_name = f"{sender_name} {ev['kind'].capitalize()} {name_date:%d-%m-%y}"
        msg = sched["templates"].get(ev["kind"]) or cfg["templates"].get(ev["kind"])
        src = cfg["sources"].get(list_name)
        step = {**ev, "list_name": list_name, "campaign_name": camp_name, "message": msg,
                "source": sheet_to_csv_url(src) if src else None,
                "exclude": [LEADS_LIST_ID] if ev["kind"] == "followup" else [],
                "channel": sched["channel"], "run_at": sched["run_at"]}
        if ev["date"] <= today:
            problems.append(f"{camp_name}: send date {ev['date']} is not in the future")
        if not msg:
            problems.append(f"{camp_name}: no '{ev['kind']}' message")
        elif "stop" not in msg.lower():
            problems.append(f"{camp_name}: message has no STOP opt-out text")
        if ev["kind"] == "initial" and not src:
            step["skip"] = f"no contact link for '{list_name}' in config.json sources"
        if ev["kind"] == "followup" and not any(
                p["kind"] == "initial" and p["batch"] == ev["batch"] and not p.get("skip") for p in plan):
            step["skip"] = "its Initial is not in this run, so there is no list to reuse"
        plan.append(step)
    return plan, problems


def print_plan(sched, plan, problems, check_sources=True):
    print("=" * 72)
    print(f"Sending number: {sched['channel']}    Time: {sched['run_at']} {TIME_ZONE}")
    print(f"Subscription:   {SUBSCRIPTION_ID} (Software_Finder)")
    for st in plan:
        print("-" * 72)
        print(f"{st['date']:%a %d %b %Y}  batch {st['batch']}  {st['kind'].upper()}")
        if st.get("skip"):
            print(f"  SKIP: {st['skip']}")
            continue
        if st["kind"] == "initial":
            if check_sources:
                try:
                    rows, good, bad, headers = fetch_contacts(st["source"])
                    st["count"] = len(good)
                    missing = [h for h, _ in FIELD_MAP if h not in headers]
                    print(f"  1. IMPORT {len(rows)} rows from link ({len(good)} valid) -> new list '{st['list_name']}'")
                    for p, why in bad:
                        print(f"       will be rejected by checks: {p} ({why})")
                    if missing:
                        problems.append(f"{st['list_name']}: columns missing in sheet: {missing}")
                except Exception as e:  # noqa: BLE001
                    problems.append(f"{st['list_name']}: contact link could not be read ({e})")
            else:
                print(f"  1. IMPORT from link -> new list '{st['list_name']}'")
        else:
            print(f"  1. reuse list '{st['list_name']}' (created by the Initial import)")
        print(f"  2. CREATE two-way campaign '{st['campaign_name']}'")
        print(f"       message ({len(st['message'] or '')} chars): {st['message']}")
        print(f"       'TxtSTOPtoEnd' NOT appended (STOP text is already in the message)")
        excl = "Leads List" if st["exclude"] else "none"
        print(f"  3. SCHEDULE (One Time, not sent now): {st['date']} {st['run_at']} {TIME_ZONE}, "
              f"from {st['channel']}, exclude: {excl}")
    print("=" * 72)
    if problems:
        print("PROBLEMS:")
        for p in problems:
            print("  -", p)
    else:
        print("Checks passed.")


# ------------------------------------------------------------------ live steps
def confirm(prompt):
    ans = input(f"\n{prompt}\nType YES to continue, anything else stops: ").strip()
    if ans != "YES":
        print("Stopped. Nothing more will be done.")
        sys.exit(1)


def do_import(td, st):
    body = {
        "url": st["source"], "targetAccountId": td.acc, "execute": True,
        "subscriptions": [{"subscriptionId": SUBSCRIPTION_ID, "smsEnabled": True, "mmsEnabled": False,
                           "emailEnabled": True, "voiceEnabled": False}],
        "map": [{"name": h, "mapTo": f, "ignore": False, "createNew": False} for h, f in FIELD_MAP]
               + [{"name": "NPI", "mapTo": None, "ignore": True, "createNew": False}],
        "createList": True, "createdOnly": False, "listName": st["list_name"],
        "overrideSubscription": False,
    }
    action = td.post("/action-importContacts", body)
    aid = action["id"]
    print(f"     import action {aid} started, waiting for it to finish...")
    for _ in range(60):
        time.sleep(10)
        runs = td.get(f"/action/{aid}/execute") or []
        if runs and runs[-1].get("status") in ("Completed", "Failed", "Aborted"):
            run = runs[-1]
            break
    else:
        raise RuntimeError(f"import {aid} did not finish in 10 minutes")
    print(f"     status {run['status']}: total {run['totalItems']}, ok {run['processedItems']}, errors {run['erroredItems']}")
    # a few bad rows (bad phone, duplicate...) are left out by TrueDialog; the rest go ahead (same rule as the Worker)
    ok, bad = run.get("processedItems") or 0, run.get("erroredItems") or 0
    total = run.get("totalItems") or ok + bad
    if run["status"] != "Completed" or not ok or (total and bad / total > 0.05):
        raise RuntimeError(f"import {aid} not usable: {run}")
    if bad:
        print(f"     {bad} bad row(s) left out, continuing with {ok} contacts")
    lists = td.get("/contactlist") or []
    match = [l for l in lists if l.get("name") == st["list_name"]]
    if not match:
        raise RuntimeError(f"list '{st['list_name']}' not found after import")
    lid = max(match, key=lambda l: l["id"])["id"]
    print(f"     list '{st['list_name']}' id {lid}")
    return aid, lid


def do_campaign(td, st):
    # campaignSubtypeId 1 = "Two way" in the TrueDialog UI (0 = "Survey"); it can only be set when creating
    dialog = td.post("/campaign", {"subscriptionId": SUBSCRIPTION_ID, "name": st["campaign_name"],
                                   "campaignTypeId": DIALOG_TYPE, "campaignSubtypeId": 1})
    # same order as the TrueDialog UI: dialog -> hidden gateway -> hidden question
    import random
    gw = td.post("/campaign", {"subscriptionId": SUBSCRIPTION_ID, "campaignTypeId": 0, "hidden": True,
                               "name": f"UI_A-{td.acc}_SRVY-{dialog['id']}_CMP--{random.randint(1, 2_000_000_000)}"})
    question = td.post("/campaign", {
        "subscriptionId": SUBSCRIPTION_ID, "name": "New Question", "campaignTypeId": QUESTION_TYPE, "hidden": True,
        "content": {"name": "New Question", "description": "",
                    "templates": [{"languageId": 0, "channelTypeId": 0, "encodingTypeId": 0,
                                   "template": st["message"]}]}})
    for attempt in range(1, 4):      # TrueDialog sometimes answers 500 here right after creation
        time.sleep(3 * attempt)
        try:
            td.post(f"/campaign/{question['id']}/question", {"dialogId": dialog["id"], "questionTypeId": QUESTION_TYPE,
                                                            "label": "New Question", "description": "New Question"})
            break
        except RuntimeError as e:
            if "already has a question" in str(e):   # an earlier 500 had actually saved it
                break
            if "-> 500" not in str(e) or attempt == 3:
                raise
            print(f"     TrueDialog returned 500 linking the question, retrying ({attempt}/3)...")
    d0 = td.get(f"/campaign/{dialog['id']}/dialog") or {}
    if d0.get("firstQuestionId") != question["id"]:
        try:
            td.post(f"/campaign/{dialog['id']}/dialog", {"firstQuestionId": question["id"]})
        except RuntimeError:          # TrueDialog sometimes answers 500 although it saved the link
            time.sleep(4)
            if (td.get(f"/campaign/{dialog['id']}/dialog") or {}).get("firstQuestionId") != question["id"]:
                raise
    st["_gateway"] = gw["id"]
    # verify it looks like the UI-made campaigns
    q = td.get(f"/campaign/{question['id']}")
    tmpl = td.get(f"/content/{q['contentId']}/template") if q.get("contentId") else []
    d = td.get(f"/campaign/{dialog['id']}/dialog")
    ok = d.get("firstQuestionId") == question["id"] and tmpl and tmpl[0]["template"] == st["message"]
    print(f"     campaign {dialog['id']} '{st['campaign_name']}' (question {question['id']}) verified={ok}")
    if not ok:
        raise RuntimeError("campaign did not verify - stopping before any schedule")
    ensure_reply_handling(td, dialog["id"], question["id"], gateway_id=gw["id"])
    return dialog["id"], question["id"]


def ensure_reply_handling(td, dialog_id, question_id, gateway_id=None):
    """What the TrueDialog UI adds to every two-way campaign so replies count and open a chat:
    a hidden gateway campaign plus an answer on the question pointing to it with startChat=true."""
    answers = td.get(f"/campaign/{question_id}/question/answer") or []
    for a in answers:
        if a.get("startChat"):
            return a["nextCampaignId"]
    import random
    gw = {"id": gateway_id} if gateway_id else td.post("/campaign", {
        "subscriptionId": SUBSCRIPTION_ID, "campaignTypeId": 0, "hidden": True,
        "name": f"UI_A-{td.acc}_SRVY-{dialog_id}_CMP--{random.randint(1, 2_000_000_000)}"})
    td.post(f"/campaign/{question_id}/question/answer", {
        "nextCampaignId": gw["id"], "validator": "", "orderingId": 0, "value": None, "label": "New Answer",
        "description": "New Answer", "startChat": True, "targetAccounts": str(td.acc),
        "overrideAccountId": False, "reassignAccountId": False})
    after = td.get(f"/campaign/{question_id}/question/answer") or []
    if not any(a.get("startChat") and a.get("nextCampaignId") == gw["id"] for a in after):
        raise RuntimeError("reply handling (answer) did not save")
    return gw["id"]


def do_schedule(td, st, campaign_id, list_id):
    body = {
        "channels": [st["channel"]], "campaignId": campaign_id,
        "contactListIds": [list_id], "excludeListIds": st["exclude"],
        "roundRobinById": False, "globalRoundRobin": False, "ignoreSingleUse": False, "forceOptIn": False,
        "schedules": [{"scheduleTypeId": 2, "runAt": f"{st['run_at']}:00",
                       "startFrom": f"{st['date']:%Y-%m-%d}T00:00:00", "timeZone": TIME_ZONE}],
        "execute": False,   # NEVER send now
    }
    push = td.post("/action-pushCampaign", body)
    sch = (push.get("schedules") or [{}])[0]
    print(f"     push {push['id']} scheduled: {sch.get('startFrom')} {sch.get('runAt')} {sch.get('timeZone')}")
    return push["id"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--only", default="")
    args = ap.parse_args()
    only = {b.strip() for b in args.only.split(",") if b.strip()}

    sched = parse_schedule(INPUT / "schedule.csv")
    cfg = load_config()
    plan, problems = build_plan(sched, cfg, only)
    print("LIVE MODE" if args.live else "DRY RUN - nothing is sent to TrueDialog")
    print_plan(sched, plan, problems)
    if problems:
        print("Fix the problems above first. Nothing was sent to TrueDialog.")
        return 1
    if not args.live:
        print("Dry run only. Nothing was sent to TrueDialog.")
        return 0

    confirm("This will IMPORT contacts, CREATE campaigns and SCHEDULE pushes in TrueDialog as shown above.")
    td = TD(load_settings())
    LOGS.mkdir(exist_ok=True)
    log_path = LOGS / f"created_{datetime.now():%Y%m%d_%H%M%S}.json"
    created, lists = [], {}

    def save():
        log_path.write_text(json.dumps(created, indent=2, default=str))

    try:
        for st in plan:
            if st.get("skip"):
                continue
            print(f"\n>> {st['date']} batch {st['batch']} {st['kind'].upper()}")
            rec = {"date": st["date"], "batch": st["batch"], "kind": st["kind"]}
            created.append(rec)
            if st["kind"] == "initial":
                rec["import_action_id"], rec["list_id"] = do_import(td, st)
                lists[st["batch"]] = rec["list_id"]
                save()
            rec["campaign_id"], rec["question_campaign_id"] = do_campaign(td, st)
            save()
            confirm(f"Campaign '{st['campaign_name']}' created. Check it in TrueDialog (Send Messages > Campaigns).\n"
                    f"Next: SCHEDULE it for {st['date']} {st['run_at']} {TIME_ZONE} to list '{st['list_name']}'.")
            rec["push_id"] = do_schedule(td, st, rec["campaign_id"], lists[st["batch"]])
            save()
    except Exception as e:  # noqa: BLE001
        save()
        print(f"\nERROR - stopped: {e}\nCreated so far is in {log_path}")
        return 1
    print(f"\nDone. Created IDs saved in {log_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
