#!/usr/bin/env bash
# Safely restores a PostgreSQL backup (.sql.gz or .sql) into the running postgres container.
# Requires explicit confirmation and never deletes persistent Docker volumes.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${REPO_ROOT}/docker-compose.prod.yml"
ENV_FILE="${REPO_ROOT}/.env.production"

if [[ $# -lt 1 ]]; then
  echo "Usage: ./scripts/oracle/restore.sh <path-to-backup.sql.gz|backup.sql>" >&2
  exit 1
fi

BACKUP_FILE="$1"
if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "ERROR: Backup file not found: ${BACKUP_FILE}" >&2
  exit 1
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERROR: Missing ${ENV_FILE}." >&2
  exit 1
fi

PG_USER="$(grep -E '^POSTGRES_USER=' "${ENV_FILE}" | tail -n1 | cut -d'=' -f2- || true)"
PG_DB="$(grep -E '^POSTGRES_DB=' "${ENV_FILE}" | tail -n1 | cut -d'=' -f2- || true)"
PG_USER="${PG_USER:-flowcraft}"
PG_DB="${PG_DB:-flowcraft}"

echo "WARNING: Restoring '${BACKUP_FILE}' will overwrite objects in database '${PG_DB}'."
read -r -p "Type YES to continue: " CONFIRM
if [[ "${CONFIRM}" != "YES" ]]; then
  echo "[FlowCraft] Restore aborted."
  exit 0
fi

echo "[FlowCraft] Stopping app workers temporarily during restore..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" stop backend celery-worker celery-beat

echo "[FlowCraft] Restoring database '${PG_DB}'..."
if [[ "${BACKUP_FILE}" == *.gz ]]; then
  gunzip -c "${BACKUP_FILE}" | docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" exec -T postgres \
    psql -v ON_ERROR_STOP=1 -U "${PG_USER}" -d "${PG_DB}"
else
  docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" exec -T postgres \
    psql -v ON_ERROR_STOP=1 -U "${PG_USER}" -d "${PG_DB}" < "${BACKUP_FILE}"
fi

echo "[FlowCraft] Restarting application services and checking migrations..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" up -d backend celery-worker celery-beat
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" exec -T backend python manage.py check --fail-level ERROR

echo "[FlowCraft] Restore finished successfully."
