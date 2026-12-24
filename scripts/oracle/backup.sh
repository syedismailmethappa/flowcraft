#!/usr/bin/env bash
# Creates a timestamped PostgreSQL backup (and optional media archive) in ./backups/.
# Never deletes persistent volumes or existing database data.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${REPO_ROOT}/docker-compose.prod.yml"
ENV_FILE="${REPO_ROOT}/.env.production"
BACKUP_DIR="${REPO_ROOT}/backups"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERROR: Missing ${ENV_FILE}." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

PG_USER="$(grep -E '^POSTGRES_USER=' "${ENV_FILE}" | tail -n1 | cut -d'=' -f2- || true)"
PG_DB="$(grep -E '^POSTGRES_DB=' "${ENV_FILE}" | tail -n1 | cut -d'=' -f2- || true)"
PG_USER="${PG_USER:-flowcraft}"
PG_DB="${PG_DB:-flowcraft}"

TS="$(date -u +%Y%m%d-%H%M%S)"
DB_BACKUP="${BACKUP_DIR}/flowcraft-db-${TS}.sql.gz"
MEDIA_BACKUP="${BACKUP_DIR}/flowcraft-media-${TS}.tar.gz"

echo "[FlowCraft] Backing up PostgreSQL database '${PG_DB}' to ${DB_BACKUP}..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" exec -T postgres \
  pg_dump -U "${PG_USER}" -d "${PG_DB}" --clean --if-exists --no-owner --no-privileges \
  | gzip -9 > "${DB_BACKUP}"
chmod 600 "${DB_BACKUP}"

if docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" ps --services --filter "status=running" | grep -qx "backend"; then
  echo "[FlowCraft] Backing up media volume to ${MEDIA_BACKUP}..."
  docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" exec -T backend \
    tar -C /app/media -czf - . > "${MEDIA_BACKUP}"
  chmod 600 "${MEDIA_BACKUP}"
fi

echo "[FlowCraft] Backup complete:"
ls -lh "${DB_BACKUP}"
[[ -f "${MEDIA_BACKUP}" ]] && ls -lh "${MEDIA_BACKUP}"
echo "[FlowCraft] Tip: Copy backups off-server regularly and preserve FIELD_ENCRYPTION_KEY securely."
