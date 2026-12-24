#!/usr/bin/env bash
# Displays FlowCraft AI container status, public health check, disk usage, and memory stats.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${REPO_ROOT}/docker-compose.prod.yml"
ENV_FILE="${REPO_ROOT}/.env.production"

echo "=== FlowCraft AI Production Health Check ==="
if [[ -f "${ENV_FILE}" && -f "${COMPOSE_FILE}" ]]; then
  echo "--- Containers ---"
  docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" ps
fi

echo ""
echo "--- API Health (via Nginx) ---"
if command -v curl >/dev/null 2>&1; then
  HTTP_URL="${1:-http://127.0.0.1/api/health/}"
  curl -sS -i --max-time 8 "${HTTP_URL}" || echo "WARNING: Could not reach ${HTTP_URL}"
else
  echo "curl not installed; skipping HTTP check."
fi

echo ""
echo ""
echo "--- System Resources ---"
df -h / /var/lib/docker 2>/dev/null || df -h /
free -h || true
