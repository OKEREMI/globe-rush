#!/usr/bin/env bash
# Deploys one version of the API, built on the server (docs/devops/runbook.md).
# Usage (on the server, as root): deploy.sh <git tag or commit>
#  1. fetches the code (read-only deploy key) and checks out that version
#  2. builds the API image (and the database image if it changed)
#  3. runs migrations (forward only; written so the previous version still works)
#  4. swaps the API container and waits for /health
#  5. records the release so rollback.sh can go back one
# If the new version isn't healthy within a minute, it goes back by itself.
set -euo pipefail
REF=${1:?usage: deploy.sh <git tag, branch (origin/devops) or commit>}
REPO=/opt/globe-rush
RELEASES=$REPO/releases
cd "$REPO"
# shellcheck disable=SC1091
source "$REPO/deploy/scripts/git-ssh.sh"
# One deploy at a time (manual and pull deploys share this lock).
exec 9>/run/globe-rush-deploy.lock
flock -n 9 || { echo "another deploy is running" >&2; exit 1; }
git fetch --quiet --tags --prune origin
git checkout --quiet --detach "$REF"
SHA=$(git rev-parse --short=12 HEAD)
IMAGE="globe-rush-api:$SHA"
mkdir -p "$RELEASES"
compose() { API_IMAGE="$1" docker compose --project-directory "$REPO/deploy" -f "$REPO/deploy/docker-compose.yml" "${@:2}"; }

# Fresh config from SSM on every deploy (secrets or settings changed there take effect).
"$REPO/deploy/scripts/render-config.sh" "${GR_ENV:-staging}"
docker build -q -f server/Dockerfile -t "$IMAGE" . >/dev/null
compose "$IMAGE" build -q postgres
compose "$IMAGE" up -d postgres redis
compose "$IMAGE" run --rm migrate
compose "$IMAGE" up -d --no-deps api
# Caddy, if public (opened with the owner's yes): picks up any change to its
# config. API_HOST comes from ops.env (SSM /globe-rush/<env>/ops.env/API_HOST).
if docker ps --format '{{.Names}}' | grep -q '^globe-rush-caddy-'; then
  set -a; . /etc/globe-rush/ops.env; set +a
  compose "$IMAGE" --profile public up -d --no-deps caddy
fi
for _ in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:3000/health >/dev/null 2>&1; then
    [ -f "$RELEASES/current" ] && cp "$RELEASES/current" "$RELEASES/previous"
    echo "$IMAGE" > "$RELEASES/current"
    # "latest" always means what is running, for docker compose run (staff-create, migrate).
    docker tag "$IMAGE" globe-rush-api:latest
    echo "$REF" > "$RELEASES/current-ref"
    # Keep the three newest API images for rollback.
    docker images --format '{{.Repository}}:{{.Tag}}' globe-rush-api | grep -v ':latest$' | tail -n +4 | xargs -r docker rmi >/dev/null 2>&1 || true
    echo "deployed $REF ($IMAGE)"
    exit 0
  fi
  sleep 2
done
echo "API not healthy after the deploy; going back to the previous version" >&2
[ -f "$RELEASES/current" ] && compose "$(cat "$RELEASES/current")" up -d --no-deps api
exit 1
