"""Temporary private links for contact files, so TrueDialog can download them during an import.

- A tiny file server on 127.0.0.1:5001 serves ONLY registered files at /f/<random token>.csv.
  It has no other pages; the dashboard itself (port 5000) is never exposed.
- A Cloudflare quick tunnel (tools/cloudflared.exe) gives that file server a temporary public https address.
- Links expire after 15 minutes or as soon as the import is finished; the tunnel is stopped after each job.
"""
import re
import secrets
import subprocess
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).parent
CLOUDFLARED = ROOT / "tools" / "cloudflared.exe"
PORT = 5001
TTL = 15 * 60

_files = {}          # token -> (path, expires_at)
_lock = threading.Lock()
_server = None
_tunnel = None
_public = None


class _Handler(BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
        m = re.fullmatch(r"/f/([A-Za-z0-9_-]{20,})\.csv", self.path.split("?")[0])
        entry = None
        if m:
            with _lock:
                entry = _files.get(m.group(1))
        if not entry or entry[1] < time.time():
            self.send_response(404)
            self.end_headers()
            return
        data = Path(entry[0]).read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/csv; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a):  # keep the console quiet
        pass


def _ensure_server():
    global _server
    if _server is None:
        _server = ThreadingHTTPServer(("127.0.0.1", PORT), _Handler)
        threading.Thread(target=_server.serve_forever, daemon=True).start()


def _ensure_tunnel():
    global _tunnel, _public
    if _tunnel and _tunnel.poll() is None and _public:
        return _public
    if not CLOUDFLARED.exists():
        raise RuntimeError("tools/cloudflared.exe is missing - cannot create a temporary file link")
    _tunnel = subprocess.Popen(
        [str(CLOUDFLARED), "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{PORT}"],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, creationflags=0x08000000)  # no window
    deadline = time.time() + 60
    while time.time() < deadline:
        line = _tunnel.stdout.readline()
        if "failed to request quick Tunnel" in (line or ""):
            stop()
            raise RuntimeError("This network blocks the Cloudflare tunnel (api.trycloudflare.com timed out). "
                               "Use a Google Sheet link for this sheet, or the online server version.")
        m = re.search(r"https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com", line or "")
        if m:
            _public = m.group(0)
            threading.Thread(target=lambda: [None for _ in _tunnel.stdout], daemon=True).start()  # drain
            break
    else:
        stop()
        raise RuntimeError("Cloudflare tunnel did not start within 60 seconds")
    # wait until the address actually answers (DNS can take a few seconds)
    for _ in range(30):
        try:
            urllib.request.urlopen(_public + "/f/ping", timeout=10)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return _public
        except Exception:  # noqa: BLE001
            pass
        time.sleep(2)
    raise RuntimeError("Temporary link address did not become reachable")


def _r2_settings():
    """R2 keys from settings.env (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET), or None."""
    env = {}
    p = ROOT / "settings.env"
    if p.exists():
        for line in p.read_text().splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip()
    keys = ("R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET")
    return {k: env[k] for k in keys} if all(env.get(k) for k in keys) else None


def _r2_client(cfg):
    import boto3
    from botocore.config import Config
    return boto3.client("s3", endpoint_url=f"https://{cfg['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                        aws_access_key_id=cfg["R2_ACCESS_KEY_ID"], aws_secret_access_key=cfg["R2_SECRET_ACCESS_KEY"],
                        region_name="auto", config=Config(signature_version="s3v4"))


def r2_check():
    """Upload, read back and delete a tiny test object. Returns (ok, message)."""
    cfg = _r2_settings()
    if not cfg:
        return False, "R2 keys are not in settings.env yet"
    try:
        s3 = _r2_client(cfg)
        key = f"tmp/check-{secrets.token_hex(8)}.csv"
        s3.put_object(Bucket=cfg["R2_BUCKET"], Key=key, Body=b"First Name,Last Name,Phone\n", ContentType="text/csv")
        url = s3.generate_presigned_url("get_object", Params={"Bucket": cfg["R2_BUCKET"], "Key": key}, ExpiresIn=120)
        with urllib.request.urlopen(url, timeout=30) as r:
            ok = r.status == 200
        s3.delete_object(Bucket=cfg["R2_BUCKET"], Key=key)
        return ok, "R2 works: upload, private link and delete all OK" if ok else "R2 link did not answer"
    except Exception as e:  # noqa: BLE001
        return False, f"R2 error: {e}"


def share(path):
    """Return (temporary public URL, token) for this file. Uses Cloudflare R2 when configured,
    otherwise the quick tunnel."""
    cfg = _r2_settings()
    if cfg:
        s3 = _r2_client(cfg)
        key = f"tmp/{secrets.token_urlsafe(24)}.csv"
        s3.put_object(Bucket=cfg["R2_BUCKET"], Key=key, Body=Path(path).read_bytes(), ContentType="text/csv")
        url = s3.generate_presigned_url("get_object", Params={"Bucket": cfg["R2_BUCKET"], "Key": key}, ExpiresIn=TTL)
        return url, "r2:" + key
    _ensure_server()
    base = _ensure_tunnel()
    token = secrets.token_urlsafe(24)
    with _lock:
        _files[token] = (str(path), time.time() + TTL)
    url = f"{base}/f/{token}.csv"
    # check that the link really serves the file before handing it to TrueDialog
    with urllib.request.urlopen(url, timeout=30) as r:
        if r.status != 200:
            raise RuntimeError("temporary link check failed")
    return url, token


def unshare(token):
    if token.startswith("r2:"):
        cfg = _r2_settings()
        if cfg:
            try:
                _r2_client(cfg).delete_object(Bucket=cfg["R2_BUCKET"], Key=token[3:])
            except Exception:  # noqa: BLE001  (the link expires after 15 minutes anyway)
                pass
        return
    with _lock:
        _files.pop(token, None)


def stop():
    """Close every link and the tunnel."""
    global _tunnel, _public
    with _lock:
        _files.clear()
    if _tunnel and _tunnel.poll() is None:
        _tunnel.terminate()
    _tunnel, _public = None, None
