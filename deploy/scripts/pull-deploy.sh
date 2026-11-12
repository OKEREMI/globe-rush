#!/usr/bin/env bash
# Pull deploys (option A): run by globe-rush-pull-deploy.timer every 5 minutes.
# Deploys the newest release tag (v1.2.3) if it isn't what's running. To
# release: push a tag from your computer, e.g. `git tag v0.1.0 && git push origin v0.1.0`.
# No AWS keys outside AWS: the server fetches with its read-only deploy key.
set -euo pipefail
REPO=/opt/globe-rush
cd "$REPO"
# shellcheck disable=SC1091
source "$REPO/deploy/scripts/git-ssh.sh"
git fetch --quiet --tags --prune origin
latest=$(git tag --list 'v[0-9]*' --sort=-v:refname | head -1)
[ -n "$latest" ] || { echo "no release tags yet"; exit 0; }
current=$(cat "$REPO/releases/current-ref" 2>/dev/null || true)
[ "$latest" = "$current" ] && exit 0
echo "deploying $latest (running: ${current:-nothing})"
# The deploy script from the tag itself, so a release can change how it deploys.
git show "$latest:deploy/scripts/deploy.sh" > /run/globe-rush-deploy.sh
exec bash /run/globe-rush-deploy.sh "$latest"
