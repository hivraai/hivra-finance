"""HIVRA Finance Terminal: the FINOS Workspace API and its worker in ONE container.

Railway attaches a volume to one service only, and the API and the worker must share
the folder of uploaded files, so both run here. On every start: migrations, the
organization and administrator from scripts/cfgs/*.toml, then the worker and the API.
If either process stops, the other is stopped too and the container exits, so Railway
restarts the pair together.
"""

import os
import pathlib
import signal
import subprocess
import sys

os.chdir("/opt/code")

storage = pathlib.Path(os.environ.get("FOLDER_STORAGE_PATH", "/opt/code/local_storage"))
storage.mkdir(parents=True, exist_ok=True)

# The organization and its first administrator come from the environment, so no address
# is committed. init_users finds the organization by name: never change the name.
# TERMINAL_ADMIN_EMAIL may list several addresses, comma-separated (the team's own logins).
admins = [a.strip() for a in os.environ.get("TERMINAL_ADMIN_EMAIL", "").split(",") if "@" in a]
if not admins:
    sys.exit("[terminal] TERMINAL_ADMIN_EMAIL is not set")
cfgs = pathlib.Path("scripts/cfgs")
cfgs.mkdir(parents=True, exist_ok=True)
cfgs.joinpath("hivra.toml").write_text(
    '[entity]\nname = "HIVRA Finance"\n\n'
    + "".join(f'[[admins]]\nemail = "{a}"\nfirst_name = "HIVRA"\nlast_name = "Admin"\n\n' for a in admins)
)

user_create = pathlib.Path("user_create.json")
if not user_create.exists():
    user_create.write_text("{}")

py = sys.executable
print("[terminal] migrations", flush=True)
subprocess.run([py, "-m", "alembic", "upgrade", "head"], check=True)
print("[terminal] organization and administrator", flush=True)
subprocess.run([py, "-m", "scripts.init_users"], check=True)


# ── HIVRA setup, idempotent on every start ──────────────────────────────────────────────────
# 1. The OpenBB data engine (service terminal-data, private network) as the organization's
#    data backend, so every member has its panels without connecting anything.
# 2. Our widget plugins (baked into the image under WIDGET_PLUGINS_DIR): approved and enabled.
#    hivra-table draws the engine's `table` panels, hivra-charts its `chart` panels.
# A failure here is logged and the terminal still starts.
import json  # noqa: E402


def admin(*args: str):
    r = subprocess.run([py, "-m", "scripts.workspace_admin", *args, "--json"], capture_output=True, text=True)
    if r.returncode != 0:
        print(f"[terminal] admin {' '.join(args[:3])} failed: {(r.stderr or r.stdout)[-400:]}", flush=True)
        return None
    out = r.stdout
    # The tool may print a line before its JSON: decode from the first bracket.
    for i, ch in enumerate(out):
        if ch in "[{":
            try:
                return json.JSONDecoder().raw_decode(out[i:])[0]
            except ValueError:
                continue
    return out


def find_entity(value):
    if isinstance(value, dict):
        if value.get("name") == "HIVRA Finance" and value.get("uuid"):
            return value["uuid"]
        value = list(value.values())
    if isinstance(value, list):
        for item in value:
            found = find_entity(item)
            if found:
                return found
    return None


try:
    entity = find_entity(admin("entity", "list"))
    # init_users only sets the superuser flag on an existing login; the admin pages also need the
    # organization's admin user type, so each listed admin gets it (no-op when already admin).
    for email in admins[1:] if entity else []:
        admin("user", "move", "--entity-uuid", entity, "--email", email, "--role", "admin")
    # Two OpenBB engines: official sources on OpenBB 2.x, licensed vendors (Tiingo) on 1.x.
    engines = {
        "HIVRA Data": os.environ.get("TERMINAL_DATA_URL", "http://terminal-data.railway.internal:6900").strip(),
        "HIVRA Markets": os.environ.get("TERMINAL_MARKETS_URL", "http://terminal-markets.railway.internal:6900").strip(),
    }
    if entity:
        current = admin("data-backend", "list", entity) or []
        if isinstance(current, dict):
            current = current.get("items") or current.get("data") or []
        rows = [b for b in current if isinstance(b, dict)] if isinstance(current, list) else []
        print(f"[terminal] organization data backends: {[(b.get('name'), b.get('url')) for b in rows]}", flush=True)
        names = {b.get("name"): str(b.get("url") or "").rstrip("/") for b in rows}
        roles = [r.strip() for r in os.environ.get("TERMINAL_DATA_ROLES", "Agent User").split(",") if r.strip()]
        for name, url in engines.items():
            if not url:
                continue
            # Re-adding drops the roles' access to it, so touch it only when the address really changed.
            if names.get(name) != url.rstrip("/"):
                if name in names:
                    admin("data-backend", "delete", entity, "--name", name)
                admin("data-backend", "add", entity, "--name", name, "--url", url)
                print(f"[terminal] data backend {name} -> {url}", flush=True)
            # Members' role gets the source and every panel it has no entry for yet.
            subprocess.run([py, "terminal_grant_data.py", entity, name, url, *roles])
    plugins_dir = pathlib.Path(os.environ.get("WIDGET_PLUGINS_DIR", ""))
    if plugins_dir.is_dir():
        admin("plugin", "rescan")
        for plugin_dir in sorted(p for p in plugins_dir.iterdir() if p.is_dir()):
            for version_dir in sorted(v for v in plugin_dir.iterdir() if v.is_dir()):
                admin("plugin", "approve", plugin_dir.name, version_dir.name, "--acknowledge")
            admin("plugin", "enable", plugin_dir.name, "--all")
            print(f"[terminal] plugin {plugin_dir.name} approved and enabled", flush=True)
except Exception as exc:  # setup must never keep the terminal down
    print(f"[terminal] HIVRA setup skipped: {exc}", flush=True)

print("[terminal] starting worker and API", flush=True)
children = [
    subprocess.Popen([py, "base_workers.py"]),
    subprocess.Popen([py, "run.py"]),
]


def stop_all(*_):
    for child in children:
        if child.poll() is None:
            child.terminate()


signal.signal(signal.SIGTERM, stop_all)
signal.signal(signal.SIGINT, stop_all)

_, status = os.wait()
stop_all()
for child in children:
    try:
        child.wait(timeout=25)
    except subprocess.TimeoutExpired:
        child.kill()
code = os.waitstatus_to_exitcode(status)
print(f"[terminal] a process stopped (exit {code}); stopping the container", flush=True)
sys.exit(code or 1)
