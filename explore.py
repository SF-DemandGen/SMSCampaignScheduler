"""Read-only: summarise channels, subscriptions, contact lists and campaigns. Creates or sends nothing."""
import json
from test_connection import get, load_settings

s = load_settings()
acc = s["TD_ACCOUNT_ID"]
for path in ["channel", "subscription", "contact-list", "campaign", "schedule"]:
    status, body = get(f"/account/{acc}/{path}", s["TD_API_KEY"], s["TD_API_SECRET"])
    print(f"\n=== GET /account/{acc}/{path} -> {status}")
    if isinstance(body, list):
        print(f"count: {len(body)}")
        for item in body[:5]:
            print(json.dumps(item)[:400])
    else:
        print(str(body)[:400])
