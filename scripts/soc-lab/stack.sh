#!/usr/bin/env bash
# Throwaway SOC-Lite stack for APORIA end-to-end validation (Days 24-26). Everything lives in one private directory and
# one compose project; `down` removes only those. Secrets are generated, written to files (mode 600) and never printed.
#
#   scripts/soc-lab/stack.sh up      build nothing; start the stack from an already built backend image
#   scripts/soc-lab/stack.sh down    remove the project (containers, volumes, networks), the directory; keeps images
#   scripts/soc-lab/stack.sh compose <args...>   run docker compose against the project (restart, stop, logs ...)
#
# Environment: LAB (default /tmp/aporia-lab), PROJECT (aporia-lab-e2e), IMAGE (backend image, required for `up`),
#              FRONTEND_PORT (18093), SOC_DIR (~/Projects/soc-lite), DETECTION_INTERVAL (0 = on demand).
set -euo pipefail
LAB=${LAB:-/tmp/aporia-lab}; PROJECT=${PROJECT:-aporia-lab-e2e}; PORT=${FRONTEND_PORT:-18093}
SOC_DIR=${SOC_DIR:-$HOME/Projects/soc-lite}; INTERVAL=${DETECTION_INTERVAL:-0}
P=(docker compose -p "$PROJECT" -f "$SOC_DIR/docker-compose.yml" -f "$LAB/override.yml" --env-file "$LAB/stack.env")
rnd() { openssl rand -hex "${1:-24}"; }

case "${1:-}" in
  up)
    : "${IMAGE:?set IMAGE to the backend image tag}"
    umask 077; mkdir -p "$LAB"
    cat > "$LAB/stack.env" <<ENV
MONGO_INITDB_ROOT_USERNAME=root$(rnd 3)
MONGO_INITDB_ROOT_PASSWORD=$(rnd)
MONGO_APP_USERNAME=app$(rnd 3)
MONGO_APP_PASSWORD=$(rnd)
MONGO_APP_DB=soc_lab
SOC_JWT_SECRET=$(rnd 32)
SOC_ENVIRONMENT=development
SOC_DETECTION_INTERVAL_SECONDS=$INTERVAL
FRONTEND_PORT=$PORT
ENV
    printf 'services:\n  backend:\n    image: %s\n' "$IMAGE" > "$LAB/override.yml"
    "${P[@]}" up -d --no-build >/dev/null 2>&1
    for _ in $(seq 1 60); do curl -sf "http://127.0.0.1:$PORT/api/v1/health" >/dev/null 2>&1 && break; sleep 2; done
    curl -sf "http://127.0.0.1:$PORT/api/v1/health" >/dev/null
    rnd 16 > "$LAB/admin.pw"; rnd 24 > "$LAB/cron.secret"
    printf '%s\n%s\n' "$(cat "$LAB/admin.pw")" "$(cat "$LAB/admin.pw")" |
      "${P[@]}" exec -T backend python -m app.cli create-admin --username labadmin --email labadmin@example.com >/dev/null
    LAB="$LAB" PORT="$PORT" python3 - <<'PY'
import json, os, urllib.request
lab, port = os.environ["LAB"], os.environ["PORT"]
base = f"http://127.0.0.1:{port}/api/v1"
def call(method, path, body=None, headers=None):
    req = urllib.request.Request(base + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={"content-type": "application/json", **(headers or {})})
    return json.load(urllib.request.urlopen(req, timeout=30))
token = call("POST", "/auth/login", {"username": "labadmin", "password": open(f"{lab}/admin.pw").read().strip()})["access_token"]
auth = {"authorization": f"Bearer {token}"}
src = call("POST", "/sources", {"name": "aporia-test", "kind": "generic_http", "allowed_apps": ["aporia-web", "aporia-admin"]}, auth)
key = call("POST", f"/sources/{src['id']}/keys", {"name": "lab"}, auth)["api_key"]
open(f"{lab}/ingest.key", "w").write(key + "\n")
PY
    chmod 600 "$LAB"/*; echo "stack up: http://127.0.0.1:$PORT (project $PROJECT, files in $LAB)" ;;
  down)
    "${P[@]}" down -v 2>&1 | tail -1; rm -rf "$LAB"; echo "stack removed (image kept; remove it with docker rmi)" ;;
  compose) shift; "${P[@]}" "$@" ;;
  *) echo "usage: $0 up|down|compose ..." >&2; exit 2 ;;
esac
