#!/usr/bin/env bash
# Goes back to the previous API image (docs/devops/runbook.md, "Rollback").
# Code only: migrations are forward-only and written so the previous version
# still works. To undo data, use the restore runbook instead.
set -euo pipefail
REPO=/opt/globe-rush
RELEASES=$REPO/releases
[ -f "$RELEASES/previous" ] || { echo "no previous release recorded" >&2; exit 1; }
previous=$(cat "$RELEASES/previous")
API_IMAGE="$previous" docker compose --project-directory "$REPO/deploy" -f "$REPO/deploy/docker-compose.yml" up -d --no-deps api
cp "$RELEASES/current" "$RELEASES/rolled-back-from"
echo "$previous" > "$RELEASES/current"
docker tag "$previous" globe-rush-api:latest
echo "rolled back to $previous"
