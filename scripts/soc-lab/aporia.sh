#!/usr/bin/env bash
# Runs the production build of APORIA against a throwaway SOC-Lite lab created by stack.sh, and prints the environment
# the Playwright suites need. Secrets are read from the lab's private files and never printed.
#
#   scripts/soc-lab/aporia.sh start   serve `pnpm build` output on port 3100 against the lab (background; pid in $LAB)
#   scripts/soc-lab/aporia.sh stop    stop that server only (by its recorded pid)
#   scripts/soc-lab/aporia.sh env     print `export ...` lines (paths and URLs only) for the Playwright suites
#
# Environment: LAB (default /tmp/aporia-lab), PROJECT (aporia-lab-e2e), FRONTEND_PORT (18093), APP_PORT (3100).
# Build first with a throwaway secret:  BETTER_AUTH_SECRET=$(openssl rand -hex 32) BETTER_AUTH_URL=http://localhost:3100 pnpm build
set -euo pipefail
LAB=${LAB:-/tmp/aporia-lab}; PROJECT=${PROJECT:-aporia-lab-e2e}; SOC_PORT=${FRONTEND_PORT:-18093}; APP_PORT=${APP_PORT:-3100}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
case "${1:-}" in
  start)
    [ -f "$LAB/ingest.key" ] || { echo "no lab at $LAB: run scripts/soc-lab/stack.sh up first" >&2; exit 1; }
    lsof -ti ":$APP_PORT" >/dev/null 2>&1 && { echo "port $APP_PORT is in use; stop that server first" >&2; exit 1; }
    cd "$ROOT"
    BETTER_AUTH_SECRET=$(openssl rand -hex 32) BETTER_AUTH_URL="http://localhost:$APP_PORT" \
    SOC_LITE_URL="http://127.0.0.1:$SOC_PORT" SOC_LITE_API_KEY="$(cat "$LAB/ingest.key")" SOC_LITE_ENV=test \
    CRON_SECRET="$(cat "$LAB/cron.secret")" EMAIL_OUTBOX=1 \
      nohup pnpm exec next start -p "$APP_PORT" >> "$LAB/aporia.log" 2>&1 &
    echo $! > "$LAB/aporia.pid"
    for _ in $(seq 1 30); do curl -sf -o /dev/null "http://localhost:$APP_PORT/" && break; sleep 1; done
    curl -sf -o /dev/null "http://localhost:$APP_PORT/" && echo "APORIA up: http://localhost:$APP_PORT (log $LAB/aporia.log)" ;;
  stop)
    if [ -f "$LAB/aporia.pid" ]; then
      pid=$(cat "$LAB/aporia.pid")
      # pnpm starts next as a child: stop the child processes of our pid, then the pid itself
      pkill -P "$pid" 2>/dev/null || true; kill "$pid" 2>/dev/null || true; rm -f "$LAB/aporia.pid"
    fi
    for pid in $(lsof -ti ":$APP_PORT" 2>/dev/null); do ps -o command= -p "$pid" | grep -q "next" && kill "$pid" || true; done
    echo "APORIA stopped" ;;
  env)
    cat <<ENV
export PW_ORIGIN=http://localhost:$APP_PORT SOC_E2E_URL=http://127.0.0.1:$SOC_PORT SOC_E2E_ADMIN_USER=labadmin
export SOC_E2E_ADMIN_FILE=$LAB/admin.pw SOC_E2E_KEY_FILE=$LAB/ingest.key SOC_E2E_CRON_FILE=$LAB/cron.secret
export SOC_E2E_SERVER_LOG=$LAB/aporia.log SOC_E2E_ENV_FILE=$LAB/stack.env SOC_E2E_DIR=\${SOC_DIR:-\$HOME/Projects/soc-lite} SOC_E2E_PROJECT=$PROJECT
ENV
    ;;
  *) echo "usage: $0 start|stop|env" >&2; exit 2 ;;
esac
