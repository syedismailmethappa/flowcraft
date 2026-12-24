#!/usr/bin/env bash
# Validates .env.production, builds production images, applies migrations, and starts FlowCraft AI.
# Never deletes persistent volumes or overwrites existing secrets.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${REPO_ROOT}/docker-compose.prod.yml"
ENV_FILE="${REPO_ROOT}/.env.production"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: Docker is not installed. Run ./scripts/oracle/install-docker.sh first." >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: Docker Compose v2 plugin is required." >&2
  exit 1
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERROR: Missing ${ENV_FILE}. Run ./scripts/oracle/generate-secrets.sh and configure hosts first." >&2
  exit 1
fi

if [[ ! -f "${COMPOSE_FILE}" ]]; then
  echo "ERROR: Missing ${COMPOSE_FILE}." >&2
  exit 1
fi

# Validate mandatory env keys without printing secret values
REQUIRED_KEYS=(
  DJANGO_SECRET_KEY
  FIELD_ENCRYPTION_KEY
  DJANGO_ALLOWED_HOSTS
  FRONTEND_URL
  CORS_ALLOWED_ORIGINS
  CSRF_TRUSTED_ORIGINS
  POSTGRES_PASSWORD
  DATABASE_URL
)

for key in "${REQUIRED_KEYS[@]}"; do
  val="$(grep -E "^${key}=" "${ENV_FILE}" | tail -n1 | cut -d'=' -f2- || true)"
  if [[ -z "${val}" ]]; then
    echo "ERROR: Required variable '${key}' is empty in ${ENV_FILE}." >&2
    exit 1
  fi
done

echo "[FlowCraft] Validating Docker Compose configuration..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" config --quiet

echo "[FlowCraft] Building images and starting FlowCraft AI stack..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" up -d --build

echo "[FlowCraft] Waiting briefly for services to become healthy..."
sleep 5
"${REPO_ROOT}/scripts/oracle/check-health.sh"
