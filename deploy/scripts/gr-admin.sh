#!/usr/bin/env bash
# gr-admin: opens the admin console from the owner's laptop (Ubuntu on WSL).
#
#   1. Starts the Session Manager port-forwarding tunnel with YOUR AWS profile
#      (laptop localhost:3300 -> the server's own 127.0.0.1:3000).
#   2. Waits until http://localhost:3300/health answers.
#   3. Opens http://localhost:3300/admin-ui in your Windows browser.
#   4. Keeps the tunnel open until you press Ctrl+C, then closes it.
#
# Nothing is opened in the firewall, and no key is read, printed or stored.
# Settings (rarely needed): GR_PROFILE (default globerush), GR_INSTANCE,
# GR_REGION, GR_LOCAL_PORT (default 3300), GR_WAIT_SECONDS (default 60).
set -euo pipefail

profile="${GR_PROFILE:-globerush}"
instance="${GR_INSTANCE:-i-0e16817a8ed5b9ec9}"
region="${GR_REGION:-eu-north-1}"
port="${GR_LOCAL_PORT:-3300}"
wait_seconds="${GR_WAIT_SECONDS:-60}"
url="http://localhost:${port}/admin-ui"

say() { printf 'gr-admin: %s\n' "$*"; }
fail() { say "$*" >&2; exit 1; }

command -v aws >/dev/null || fail "the AWS CLI isn't installed here."
command -v session-manager-plugin >/dev/null || fail "the Session Manager plugin isn't installed (docs/devops/domain-later.md, step 1)."
command -v curl >/dev/null || fail "curl isn't installed (sudo apt install curl)."

answers() { curl -fsS --max-time 2 "http://localhost:${port}/health" >/dev/null 2>&1; }
in_use() { (exec 3<>"/dev/tcp/127.0.0.1/${port}") 2>/dev/null; }
in_use && fail "something is already answering on port ${port}. Close the other tunnel (Ctrl+C in its window) or set GR_LOCAL_PORT."

# Its own process group, so Ctrl+C closes the AWS CLI and the plugin it starts.
say "opening the tunnel to ${instance} with profile ${profile}..."
setsid aws ssm start-session --profile "$profile" --region "$region" --target "$instance" \
  --document-name AWS-StartPortForwardingSession \
  --parameters "{\"portNumber\":[\"3000\"],\"localPortNumber\":[\"${port}\"]}" &
tunnel=$!

close() {
  trap - INT TERM EXIT
  if kill -0 "$tunnel" 2>/dev/null; then
    kill -TERM -- "-$tunnel" 2>/dev/null || kill -TERM "$tunnel" 2>/dev/null || true
    wait "$tunnel" 2>/dev/null || true
  fi
  say "tunnel closed."
}
trap close EXIT
trap 'exit 130' INT TERM

waited=0
until answers; do
  kill -0 "$tunnel" 2>/dev/null || fail "the tunnel stopped. Check the message above (expired keys? wrong profile? server stopped?)."
  [ "$waited" -lt "$wait_seconds" ] || fail "port ${port} didn't answer within ${wait_seconds} seconds."
  sleep 1
  waited=$((waited + 1))
done

say "the console is ready: ${url}"
open_browser() {
  if command -v wslview >/dev/null; then wslview "$1"
  elif command -v cmd.exe >/dev/null; then (cd /mnt/c 2>/dev/null || true; cmd.exe /c start "" "$1" >/dev/null 2>&1)
  elif command -v xdg-open >/dev/null; then xdg-open "$1"
  else return 1
  fi
}
open_browser "$url" || say "open ${url} in your browser."
say "keep this window open while you work. Press Ctrl+C to close the tunnel."
wait "$tunnel" || true
