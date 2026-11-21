#!/usr/bin/env bash
# Container entrypoint: migrate, then run the API (private) and the web app (public).
# If either process exits, stop the other and exit so the platform restarts the container.
set -euo pipefail

cd /app/backend
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[start] applying database migrations"
  ./node_modules/.bin/prisma migrate deploy
fi

echo "[start] starting API on 127.0.0.1:4000"
PORT=4000 LISTEN_HOST=127.0.0.1 node dist/main.js &
api=$!

echo "[start] starting web app on 0.0.0.0:${PORT:-10000}"
cd /app/frontend
HOSTNAME=0.0.0.0 PORT="${PORT:-10000}" node server.js &
web=$!

trap 'kill -TERM "$api" "$web" 2>/dev/null || true' TERM INT

set +e
wait -n "$api" "$web"
code=$?
kill -TERM "$api" "$web" 2>/dev/null
wait
exit "$code"
