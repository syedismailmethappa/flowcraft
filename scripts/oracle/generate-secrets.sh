#!/usr/bin/env bash
# Generates missing secrets inside .env.production without ever overwriting existing values.
# Works on Ubuntu ARM64 and AMD64 using Python 3 stdlib (cryptography optional with valid Fernet fallback).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
EXAMPLE_FILE="${REPO_ROOT}/.env.production.example"
ENV_FILE="${1:-${REPO_ROOT}/.env.production}"

if [[ ! -f "${ENV_FILE}" ]]; then
  if [[ ! -f "${EXAMPLE_FILE}" ]]; then
    echo "ERROR: Missing ${EXAMPLE_FILE}." >&2
    exit 1
  fi
  cp "${EXAMPLE_FILE}" "${ENV_FILE}"
  chmod 600 "${ENV_FILE}"
  echo "[FlowCraft] Created ${ENV_FILE} from template."
fi

python3 - "${ENV_FILE}" <<'PY'
import base64
import secrets
import sys
from pathlib import Path
from urllib.parse import quote

env_path = Path(sys.argv[1])
lines = env_path.read_text(encoding="utf-8").splitlines()

values = {}
for line in lines:
    stripped = line.strip()
    if not stripped or stripped.startswith("#") or "=" not in stripped:
        continue
    k, v = stripped.split("=", 1)
    values[k.strip()] = v.strip()

def set_if_empty(key: str, val: str, changed: list[str]) -> str:
    cur = values.get(key, "")
    if not cur:
        values[key] = val
        changed.append(key)
        return val
    return cur

changed: list[str] = []

set_if_empty("DJANGO_SECRET_KEY", secrets.token_urlsafe(50), changed)
# Valid Fernet key is URL-safe base64 encoding of 32 random bytes
fernet_key = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode("ascii")
set_if_empty("FIELD_ENCRYPTION_KEY", fernet_key, changed)

pg_db = values.get("POSTGRES_DB") or "flowcraft"
pg_user = values.get("POSTGRES_USER") or "flowcraft"
pg_pass = set_if_empty("POSTGRES_PASSWORD", secrets.token_urlsafe(32), changed)
encoded_user = quote(pg_user, safe="")
encoded_pass = quote(pg_pass, safe="")
expected_db_url = f"postgresql://{encoded_user}:{encoded_pass}@postgres:5432/{pg_db}"
if not values.get("DATABASE_URL"):
    values["DATABASE_URL"] = expected_db_url
    changed.append("DATABASE_URL")

redis_pass = set_if_empty("REDIS_PASSWORD", secrets.token_urlsafe(24), changed)
current_redis_url = values.get("REDIS_URL", "")
if not current_redis_url or current_redis_url == "redis://redis:6379/0":
    values["REDIS_URL"] = f"redis://:{quote(redis_pass, safe='')}@redis:6379/0"
    changed.append("REDIS_URL")

out_lines = []
seen = set()
for line in lines:
    stripped = line.strip()
    if stripped and not stripped.startswith("#") and "=" in stripped:
        k = stripped.split("=", 1)[0].strip()
        if k in values:
            out_lines.append(f"{k}={values[k]}")
            seen.add(k)
            continue
    out_lines.append(line)

for k in changed:
    if k not in seen:
        out_lines.append(f"{k}={values[k]}")

env_path.write_text("\n".join(out_lines) + "\n", encoding="utf-8")
if changed:
    print("[FlowCraft] Generated missing values for:", ", ".join(changed))
else:
    print("[FlowCraft] All secret fields already populated; nothing overwritten.")
PY

chmod 600 "${ENV_FILE}"
echo "[FlowCraft] Permissions secured (chmod 600) on ${ENV_FILE}."
echo "[FlowCraft] Remember to back up FIELD_ENCRYPTION_KEY securely and fill in host/domain/API keys."
