#!/usr/bin/env bash
# release: tags the newest main as the next version, so the staging server
# deploys it by itself (pull deploy, within 5 minutes).
#
#   ./deploy/scripts/release.sh patch    # v0.1.0 -> v0.1.1  (fixes)
#   ./deploy/scripts/release.sh minor    # v0.1.1 -> v0.2.0  (new features)
#   ./deploy/scripts/release.sh major    # v0.2.0 -> v1.0.0  (big changes)
#
# The first release is always v0.1.0. Before tagging it checks that you are on
# main, have no unsaved changes, are exactly up to date with GitHub, and that
# CI passed on this commit. It asks before pushing (add --yes to skip that).
# Server changes reach players with the tag; app changes need a new APK
# (docs/devops/runbook.md, "What reaches players").
set -euo pipefail

say() { printf 'release: %s\n' "$*"; }
fail() { say "$*" >&2; exit 1; }

bump="" yes=""
for arg in "$@"; do
  case "$arg" in
    patch | minor | major) bump="$arg" ;;
    --yes | -y) yes=1 ;;
    *) fail "unknown option '$arg'. Use: release.sh patch|minor|major [--yes]" ;;
  esac
done
[ -n "$bump" ] || fail "say which kind of release: release.sh patch (fixes), minor (features) or major."

cd "$(git rev-parse --show-toplevel)"

# 1. On main, nothing unsaved, exactly what GitHub has.
branch=$(git symbolic-ref --quiet --short HEAD || true)
[ "$branch" = main ] || fail "you are on '${branch:-a detached commit}'. Run: git checkout main && git pull"
[ -z "$(git status --porcelain)" ] || fail "you have unsaved changes. Commit or stash them first (git status shows them)."
git fetch --quiet --tags origin
head=$(git rev-parse HEAD)
remote=$(git rev-parse origin/main)
if [ "$head" != "$remote" ]; then
  if git merge-base --is-ancestor HEAD origin/main; then fail "main is behind GitHub. Run: git pull"; fi
  fail "your main has commits GitHub doesn't have. Push them (git push) and wait for CI first."
fi
existing=$(git tag --points-at HEAD --list 'v[0-9]*' | head -1)
[ -z "$existing" ] || fail "this commit is already released as ${existing}. Nothing to do."

# 2. CI passed on this exact commit.
command -v gh >/dev/null || fail "the GitHub CLI (gh) isn't installed, so CI can't be checked."
ci=$(gh run list --workflow ci.yml --branch main --commit "$head" --limit 1 --json status,conclusion \
  --jq 'if length == 0 then "none" else (.[0].status + " " + (.[0].conclusion // "")) end') \
  || fail "couldn't ask GitHub about CI (gh auth status shows whether you're signed in)."
case "$ci" in
  "completed success") say "CI passed on ${head:0:7}." ;;
  none) fail "CI hasn't run on ${head:0:7} yet. Wait a minute and try again." ;;
  completed*) fail "CI failed on ${head:0:7} (${ci#completed }). Fix it before releasing: gh run view --web" ;;
  *) fail "CI is still running on ${head:0:7}. Watch it with: gh run watch" ;;
esac

# 3. The next version.
latest=$(git tag --list 'v[0-9]*' --sort=-v:refname | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | head -1 || true)
if [ -z "$latest" ]; then
  next=v0.1.0
else
  IFS=. read -r major minor patch <<<"${latest#v}"
  case "$bump" in
    patch) next="v${major}.${minor}.$((patch + 1))" ;;
    minor) next="v${major}.$((minor + 1)).0" ;;
    major) next="v$((major + 1)).0.0" ;;
  esac
fi

say "last release: ${latest:-none}"
say "new release:  ${next} = ${head:0:7} \"$(git log -1 --format=%s HEAD)\""
if [ -z "$yes" ]; then
  read -r -p "release: push ${next}? The server deploys it within 5 minutes. [y/N] " answer
  case "$answer" in y | Y | yes | YES) ;; *) fail "nothing pushed." ;; esac
fi

git tag -a "$next" -m "Release ${next}"
git push --quiet origin "refs/tags/${next}" || { git tag -d "$next" >/dev/null; fail "the push failed (message above). Nothing was released."; }

cat <<EOF
release: pushed ${next}.

Watch the pull deploy (within 5 minutes):
  1. Open a shell on the server: EC2 -> Instances -> globe-rush-staging -> Connect -> Session Manager, then: sudo -i
  2. journalctl -u globe-rush-pull-deploy -f      (Ctrl+C to stop watching)
     It ends with "deployed ${next} (globe-rush-api:...)".
     If it says "API not healthy ... going back", the old version was put back by itself.
  3. cat /opt/globe-rush/releases/current-ref     (should say ${next})
  4. On your phone: https://playgloberush.duckdns.org/health shows {"status":"ok"}
If the timer isn't switched on yet, start it once by hand: systemctl start globe-rush-pull-deploy.service
EOF
