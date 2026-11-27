"""Read-only connection test for the TrueDialog API. Creates or sends nothing."""
import base64
import json
import urllib.error
import urllib.request
from pathlib import Path

BASE = "https://api.truedialog.com/api/v2.1"


def load_settings():
    settings = {}
    for line in (Path(__file__).parent / "settings.env").read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            settings[k.strip()] = v.strip()
    return settings


def get(path, key, secret):
    token = base64.b64encode(f"{key}:{secret}".encode()).decode()
    req = urllib.request.Request(
        BASE + path,
        headers={"Authorization": f"Basic {token}", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=240) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors="replace")[:500]


if __name__ == "__main__":
    s = load_settings()
    status, body = get("/account", s["TD_API_KEY"], s["TD_API_SECRET"])
    print("GET /account ->", status)
    print(json.dumps(body, indent=2)[:3000] if not isinstance(body, str) else body)
