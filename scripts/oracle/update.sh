#!/usr/bin/env bash
# Safely updates a running FlowCraft AI production deployment:
# 1. Backs up PostgreSQL (and media)
# 2. Fast-forwards Git branch (if clean working tree)
# 3. Rebuilds & restarts containers (migrate service runs automatically)
# 4. Checks service health
# Never runs 'docker compose down -v' or deletes volumes.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${REPO_ROOT}/docker-compose.prod.yml"
ENV_FILE="${REPO_ROOT}/.env.production"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERROR: Missing ${ENV_FILE}." >&2
  exit 1
fi

cd "${REPO_ROOT}"

echo "[FlowCraft] Step 1/4: Creating pre-update backup..."
"${REPO_ROOT}/scripts/oracle/backup.sh"

echo "[FlowCraft] Step 2/4: Checking Git repository status..."
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
    echo "ERROR: Tracked local modifications detected. Commit/stash changes before running update.sh." >&2
    exit 1
  fi
  if git remote get-url origin >/dev/null 2>&1; then
    echo "[FlowCraft] Pulling latest commits (--ff-only)..."
    git pull --ff-only
  else
    echo "[FlowCraft] No 'origin' remote configured; skipping git pull."
  fi
fi

echo "[FlowCraft] Step 3/4: Rebuilding and rolling out updated containers..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" build
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" up -d

echo "[FlowCraft] Step 4/4: Running health check..."
sleep 5
"${REPO_ROOT}/scripts/oracle/check-health.sh"
