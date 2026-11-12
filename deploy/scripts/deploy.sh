#!/usr/bin/env bash
# Deploys one API image version (docs/devops/runbook.md, "Deploy").
# Usage (on the server): deploy.sh <ecr-image-uri:tag>
#  1. pulls the image   2. runs migrations (forward only; they must keep the
#  previous version working)   3. swaps the API container   4. waits for
#  /health   5. records the release so rollback.sh can go back one.
set -euo pipefail
IMAGE=${1:?usage: deploy.sh <image:tag>}
cd "$(dirname "$0")/.."
RELEASES=/opt/globe-rush/releases
mkdir -p "$RELEASES"
compose() { API_IMAGE="$IMAGE" docker compose -f docker-compose.yml "$@"; }
registry=${IMAGE%%/*}
aws ecr get-login-password --region "${AWS_REGION:-eu-north-1}" | docker login --username AWS --password-stdin "$registry" >/dev/null
docker pull -q "$IMAGE" >/dev/null
compose run --rm migrate
compose up -d --no-deps api
for _ in $(seq 1 30); do
  if compose exec -T api node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
    [ -f "$RELEASES/current" ] && cp "$RELEASES/current" "$RELEASES/previous"
    echo "$IMAGE" > "$RELEASES/current"
    echo "deployed $IMAGE"
    exit 0
  fi
  sleep 2
done
echo "API not healthy after the deploy; rolling back" >&2
[ -f "$RELEASES/current" ] && API_IMAGE="$(cat "$RELEASES/current")" docker compose -f docker-compose.yml up -d --no-deps api
exit 1
