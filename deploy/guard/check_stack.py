"""Checks the running local install. It changes nothing and shows no key and no record.

    python check_stack.py

Each line starts with OK, INFO or FAIL. The last line is the result. Needs Docker and Python.
"""

import argparse
import hashlib
import http.client
import json
import os
import re
import ssl
import subprocess
import sys
from pathlib import Path

HEADERS = {
    "Strict-Transport-Security": "max-age=31536000",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "img-src 'self' data: blob:; object-src 'self' blob:; "
    "base-uri 'self'; frame-ancestors 'self'",
}
SETTINGS = {
    "SETTINGS_MODULE": "guard.settings",
    "DEBUG": False,
    "ENABLE_MEMCACHED": True,
    "AUDITLOG_RETENTION_DAYS": 400,
    "AUDITLOG_MAX_RECORDS": 1_000_000,
    "WORKFLOWS_INBOUND_HOOKS": False,
}

# manage.py commands that only look, and what it means when they find nothing.
COMMANDS = {
    "check --tag guard": "Guard's own check passes",
    "apply_profile --check": "Modules and settings are as guard/profile.py says",
    "encrypt_mfa_secrets --check": "Stored second factors are locked with the key file",
    "check_sso": "Single sign-on is off, or it is set up right and the provider answers",
}

# Runs inside the backend and the worker.
INSIDE = """
import glob, hashlib, json, os, urllib.error, urllib.request

def short(key):
    return hashlib.sha256(key.encode()).hexdigest() if key else None

# The key of the processes that do the work, not the key of this one.
keys = []
for folder in glob.glob("/proc/[0-9]*"):
    try:
        command = open(folder + "/cmdline").read()
        if "gunicorn" in command or "run_huey" in command:
            env = dict(part.split("=", 1) for part in open(folder + "/environ").read().split("\\0") if "=" in part)
            keys.append(short(env.get("DJANGO_SECRET_KEY")))
    except OSError:
        pass

import django
django.setup()
from django.conf import settings
from django.core.cache import cache
from django.db import connection

def rows(table):
    with connection.cursor() as cursor:
        cursor.execute(f"select count(*) from {table}")
        return cursor.fetchone()[0]

def answer(address):
    try:
        return urllib.request.urlopen("http://backend:8000" + address, timeout=30).status
    except urllib.error.HTTPError as error:
        return error.code

cache.set("guard-check-stack", "seen", 30)
print("RESULT" + json.dumps({
    "keys": keys,
    "shell_key": short(settings.SECRET_KEY),
    "only_logged": os.environ.get("GUARD_MFA_MODE") == "report",
    "settings": {name: getattr(settings, name) for name in %r},
    "cache": cache.get("guard-check-stack") == "seen",
    "counts": {name: rows(table) for name, table in {
        "people": "iam_user", "domains": "iam_folder", "audits": "core_complianceassessment",
        "requirements in audits": "core_requirementassessment"}.items()},
    "health": answer("/api/health/"), "shut": answer("/api/serdes/dump-db/"), "folders": answer("/api/folders/"),
}))
""" % (list(SETTINGS),)

# Runs inside the frontend. Only the pages of this fork hold this text. Upstream's own pages lead no
# administrator to the set-up page.
PAGE_TEXT = "Before you go on, set up a second factor."
PAGES = """
const fs = require('fs')
const files = fs.readdirSync('build', {recursive: true}).filter((file) => file.endsWith('.js'))
console.log(files.some((file) => fs.readFileSync('build/' + file, 'utf8').includes(%s)) ? 'OURS' : 'OTHER')
""" % json.dumps(PAGE_TEXT)

failed = total = 0


def check(good, text, why=""):
    global failed, total
    total += 1
    failed += not good
    print(f"{'OK' if good else 'FAIL':6}{text}{f'. Found: {why}' if why and not good else ''}", flush=True)
    return good


def docker(*command, given=None):
    done = subprocess.run(["docker", *command], input=given, capture_output=True, text=True, encoding="utf-8", errors="replace")
    return done.returncode, done.stdout.strip(), done.stderr.strip()


def inside(container):
    code, out, error = docker("exec", "-i", container, "python", "-", given=INSIDE)
    if "RESULT" not in out:
        last = (error or out).splitlines()[-1:]
        return check(False, f"{container} answers questions about itself", " ".join(last)) and None
    return json.loads(out.rsplit("RESULT", 1)[1])


def plain(path):
    """Docker may write C:\\data as /run/desktop/mnt/host/c/data or /host_mnt/c/data."""
    path = re.sub(r"^/(run/desktop/mnt/host|host_mnt)/([a-zA-Z])/", r"\2:/", str(path).replace("\\", "/"))
    return (path.casefold() if ":" in path else path).rstrip("/") + "/"


def check_containers(name, data):
    code, ids, _ = docker("ps", "--all", "--quiet", "--no-trunc")
    everything = json.loads(docker("inspect", *ids.split())[1]) if ids else []
    parts = [f"{name}-{part}" for part in ("backend", "worker", "frontend", "cache", "proxy")]
    ours = {c["Name"][1:]: c for c in everything if c["Name"][1:] in parts}
    for part in parts:
        state = ours[part]["State"] if part in ours else {"Status": "missing"}
        restarts = ours[part]["RestartCount"] if part in ours else 0
        found = " ".join(filter(None, (state["Status"], state.get("Health", {}).get("Status"))))
        check(found in ("running", "running healthy") and not restarts, f"{part} runs, is healthy and did not crash", f"{found}, {restarts} restarts")
    loose = [n for n, c in ours.items() if not re.search(r"(^|@)sha256:[0-9a-f]{64}$", c["Config"]["Image"])]
    check(ours and not loose, "Every image is named by its content", ", ".join(loose))
    check(ours and all(c["HostConfig"]["Memory"] for c in ours.values()), "Every container has a memory limit")
    doors = {n: sorted({p["HostIp"] for bound in (c["NetworkSettings"]["Ports"] or {}).values() for p in bound or ()}) for n, c in ours.items()}
    doors = {n: found for n, found in doors.items() if found}
    check(doors == {f"{name}-proxy": ["127.0.0.1"]}, "Only the proxy can be reached, and only from this PC", str(doors))
    others = [
        c["Name"][1:] for c in everything if c["State"]["Running"] and c["Name"][1:] not in ours
        and any(m["Type"] == "bind" and (plain(m["Source"]).startswith(plain(data)) or plain(data).startswith(plain(m["Source"]))) for m in c["Mounts"])
    ]
    check(not others, "No other container uses the data folder", ", ".join(others))
    return all(part in ours and ours[part]["State"]["Running"] for part in parts)


def check_app(name, data):
    web, worker = inside(f"{name}-backend"), inside(f"{name}-worker")
    if not web or not worker:
        return
    for part, found in ("backend", web["settings"]), ("worker", worker["settings"]):
        wrong = {key: found[key] for key in SETTINGS if found[key] != SETTINGS[key]}
        check(not wrong, f"The {part} has the safe settings, debug mode is off", str(wrong))
    file_key = hashlib.sha256((data / "django_secret_key").read_text().strip().encode()).hexdigest()
    check(web["keys"] and worker["keys"] and set(web["keys"] + worker["keys"]) == {file_key}, "Backend and worker use the secret key of the data folder")
    check({web["shell_key"], worker["shell_key"]} == {file_key}, "Commands typed by hand use the same key")
    check(web["cache"] and worker["cache"], "The shared cache works")
    check(web["counts"] == worker["counts"], "Backend and worker see the same data")
    check(web["health"] == 200 and web["shut"] == 404, "A shut address answers 404 inside too", f"{web['health']}, {web['shut']}")
    check(web["folders"] in (401, 403), "Without sign-in the app shows no data", str(web["folders"]))
    check(not web["only_logged"], "Nobody works without a second factor", "GUARD_MFA_MODE is report in .env")
    print("INFO  In the data: " + ", ".join(f"{key} {value}" for key, value in web["counts"].items()))
    for command, text in COMMANDS.items():
        code, out, error = docker("exec", f"{name}-backend", "python", "manage.py", *command.split())
        reasons = re.findall(r"^(?:FAIL|\?:) .*", f"{out}\n{error}", re.M) or [error[-300:]]
        check(code == 0, text, reasons[0].removeprefix("FAIL "))


def check_pages(name):
    code, out, error = docker("exec", f"{name}-frontend", "node", "-e", PAGES)
    check(out == "OURS", "The pages are built from this fork", error[-200:] or "FRONTEND_IMAGE in .env names other pages")


def env_word(name, key):
    code, out, _ = docker("exec", f"{name}-backend", "printenv", key)
    return out if code == 0 else ""


def check_door(name, data, port, tailnet=None):
    trusted = ssl.create_default_context(cafile=data / "caddy/pki/authorities/local/root.crt")

    def get(address, **headers):
        connection = http.client.HTTPSConnection("localhost", port, context=trusted, timeout=60)
        connection.request("GET", address, headers=headers)
        answer = connection.getresponse()
        return answer.status, answer.headers, answer.read()

    sso_is_on = env_word(name, "GUARD_SSO") == "on"
    status, headers, _ = get("/login")
    check(status == 200, f"https://localhost:{port}/login opens, with the app's own certificate", str(status))
    if tailnet:
        status, _, page = get("/login", Host=tailnet)
        check(status == 200 and page, f"The app answers to its name in Tailscale, {tailnet}", str(status))
    for header, value in HEADERS.items():
        found = headers.get_all(header)
        check(found == [value], f"Header {header}", str(found))
    check(headers.get_all("Cache-Control") == ["no-store"], "Browsers keep no copy of a page", str(headers.get_all("Cache-Control")))
    for way in "gzip", "zstd":
        found = get("/login", **{"Accept-Encoding": way})[1].get("Content-Encoding")
        check(found == way, f"Pages are compressed with {way}", str(found))
    for address in "/api/health/", "/api/folders/", "/api/serdes/dump-db/", "/serdes/dump-db/":
        status, headers, _ = get(address)
        check(status == 404 and "json" not in headers.get("Content-Type", ""), f"{address} does not reach the backend from outside", str(status))
    # Only these few pass through to the backend, and only for single sign-on.
    for address in "/api/accounts/saml/0/sls/", "/api/accounts/oidc/openid_connect/login/callback/":
        status, headers, _ = get(address)
        there = headers.get("Location", "")
        good = status == 302 and "/login" in there if sso_is_on else status == 404
        check(good, f"{address} {'leads to the sign-in page' if sso_is_on else 'is shut'}", f"{status} {there}")
    for address in "/api/accounts/saml/0/login/", "/api/_allauth/app/v1/auth/provider/token", "/api/iam/current-user/":
        status, _, _ = get(address)
        check(status == 404, f"{address} is shut from outside", str(status))
    code, out, _ = docker("exec", f"{name}-proxy", "wget", "-q", "-T", "3", "-O", "-", "http://backend:8000/api/health/")
    check(code != 0 and not out, "The proxy cannot reach the backend", out)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--folder", type=Path, default=Path(__file__).resolve().parent, help="the folder with .env")
    parser.add_argument("--name", default="ciso-guard", help="the first part of the container names")
    given = parser.parse_args()
    if not (given.folder / ".env").exists():
        sys.exit(f"FAIL  There is no .env in {given.folder}. Copy .env.example to .env")
    lines = (given.folder / ".env").read_text(encoding="utf-8").splitlines()
    env = dict(line.split("=", 1) for line in lines if "=" in line and not line.startswith("#"))
    env = {key: os.environ.get(key, value) for key, value in env.items()}  # as docker compose does
    data = (given.folder / env["DATA_DIR"]).resolve()
    if check_containers(given.name, data):
        check_app(given.name, data)
        check_pages(given.name)
        check_door(given.name, data, int(env.get("PORT", 8443)), env.get("TAILNET_NAME"))
    print(f"{'FAIL' if failed else 'OK':6}{total - failed} of {total} checks passed")
    return failed > 0


if __name__ == "__main__":
    sys.exit(main())
