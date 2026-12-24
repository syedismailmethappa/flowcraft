#!/usr/bin/env bash
# Views recent logs from FlowCraft AI production services.
# Usage:
#   ./scripts/oracle/logs.sh                # all services (last 100 lines)
#   ./scripts/oracle/logs.sh celery-worker  # single service
#   ./scripts/oracle/logs.sh backend 200    # single service, custom tail
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${REPO_ROOT}/docker-compose.prod.yml"
ENV_FILE="${REPO_ROOT}/.env.production"

SERVICE="${1:-}"
LINES="${2:-100}"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "ERROR: Missing ${ENV_FILE}." >&2
  exit 1
fi

if [[ -n "${SERVICE}" ]]; then
  exec docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" logs -f --tail="${LINES}" "${SERVICE}"
else
  exec docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" logs -f --tail="${LINES}"
fi
