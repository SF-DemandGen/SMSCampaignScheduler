"""Read-only: show how recent UI-made imports, pushes, campaigns and lists look in the API.
Only GET requests. Creates, changes or sends nothing."""
import json
from test_connection import get, load_settings

s = load_settings()
acc = s["TD_ACCOUNT_ID"]
K, S = s["TD_API_KEY"], s["TD_API_SECRET"]


def show(title, path, last=2, maxlen=2500):
    status, body = get(path, K, S)
    print(f"\n=== {title}: GET {path} -> {status}")
    if isinstance(body, list):
        print(f"count: {len(body)}")
        items = sorted(body, key=lambda x: x.get("id", 0) if isinstance(x, dict) else 0)[-last:]
        for it in items:
            print(json.dumps(it, indent=1)[:maxlen])
    else:
        print(json.dumps(body, indent=1)[:maxlen] if not isinstance(body, str) else body[:maxlen])
    return body


show("UI import 461052997", f"/account/{acc}/action-importContacts/461052997")
show("Recent pushes", f"/account/{acc}/action-pushCampaign", last=2)
show("UI two-way campaign ACC PEAK INITIAL", f"/account/{acc}/campaign/7087077", maxlen=4000)
lists = show("Contact lists", f"/account/{acc}/contactlist", last=2, maxlen=1500)
if isinstance(lists, list):
    for name in ("Leads List", "Support test 8.6.26"):
        hits = [l for l in lists if isinstance(l, dict) and name.lower() in str(l.get("name", "")).lower()]
        print(f"\nlists matching '{name}':", [(l.get("id"), l.get("name")) for l in hits][:10])
show("Channel detail", f"/account/{acc}/channel", last=5, maxlen=1500)
