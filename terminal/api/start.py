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
admin = os.environ.get("TERMINAL_ADMIN_EMAIL", "").strip()
if not admin:
    sys.exit("[terminal] TERMINAL_ADMIN_EMAIL is not set")
cfgs = pathlib.Path("scripts/cfgs")
cfgs.mkdir(parents=True, exist_ok=True)
cfgs.joinpath("hivra.toml").write_text(
    '[entity]\nname = "HIVRA Finance"\n\n'
    f'[[admins]]\nemail = "{admin}"\nfirst_name = "HIVRA"\nlast_name = "Admin"\n'
)

user_create = pathlib.Path("user_create.json")
if not user_create.exists():
    user_create.write_text("{}")

py = sys.executable
print("[terminal] migrations", flush=True)
subprocess.run([py, "-m", "alembic", "upgrade", "head"], check=True)
print("[terminal] organization and administrator", flush=True)
subprocess.run([py, "-m", "scripts.init_users"], check=True)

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
