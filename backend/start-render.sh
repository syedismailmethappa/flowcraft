#!/bin/sh
set -e

echo "Running FlowCraft AI database migrations..."
if [ -n "${DATABASE_URL_UNPOOLED:-}" ]; then
    DATABASE_URL="$DATABASE_URL_UNPOOLED" python manage.py migrate --noinput
else
    python manage.py migrate --noinput
fi

echo "Collecting static files..."
python manage.py collectstatic --noinput

echo "Seeding workflow templates..."
python manage.py seed_templates

PORT_VALUE="${PORT:-8000}"
WORKERS_VALUE="${UVICORN_WORKERS:-1}"

echo "Starting Uvicorn on 0.0.0.0:${PORT_VALUE} with ${WORKERS_VALUE} worker(s)..."
exec python -m uvicorn config.asgi:application \
    --host 0.0.0.0 \
    --port "$PORT_VALUE" \
    --workers "$WORKERS_VALUE" \
    --proxy-headers \
    --forwarded-allow-ips='*' \
    --timeout-keep-alive 30 \
    --timeout-graceful-shutdown 20
