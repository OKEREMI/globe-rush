#!/usr/bin/env bash
# Builds and starts the stack on this machine with throwaway values, runs the
# migrations, checks /health and that a made-up session is refused, then
# removes everything. Never touches AWS or real secrets.
set -euo pipefail
cd "$(dirname "$0")/.."
DIR=$(mktemp -d)
export GR_CONFIG_DIR="$DIR"
# Its own network range, so it never clashes with a live stack (172.28.0.0/24).
export GR_SUBNET=172.30.0.0/24
export GR_API_PORT=3198   # not the live API's 3000
PROJECT=globe-rush-smoke
compose() { docker compose -p "$PROJECT" -f docker-compose.yml -f docker-compose.local.yml "$@"; }
# Backup files belong to the container's postgres user: remove them from a
# container, so cleanup also works where this script isn't root (CI).
cleanup() {
  compose down -v --remove-orphans >/dev/null 2>&1 || true
  docker run --rm -v "$DIR:/scratch" --entrypoint sh globe-rush-postgres:17 -c 'rm -rf /scratch/* /scratch/.[!.]*' >/dev/null 2>&1 || true
  rm -rf "$DIR" 2>/dev/null || true
}
trap cleanup EXIT

key() { openssl rand -base64 32; }
pw() { openssl rand -hex 16; }
OWNER=$(pw); APP=$(pw); PG=$(pw)
mkdir -p "$DIR/backups" "$DIR/tls" && chmod 777 "$DIR/backups"
cat > "$DIR/postgres.env" <<ENV
POSTGRES_PASSWORD=$PG
GLOBERUSH_OWNER_PASSWORD=$OWNER
GLOBERUSH_APP_PASSWORD=$APP
ENV
cat > "$DIR/pgbackrest.conf" <<CONF
[global]
repo1-type=posix
repo1-path=/var/lib/pgbackrest
repo1-cipher-type=aes-256-cbc
repo1-cipher-pass=$(pw)
log-level-console=warn
[globerush]
pg1-path=/var/lib/postgresql/data
CONF
cat > "$DIR/api.env" <<ENV
APP_ENV=development
DATABASE_URL=postgresql://globerush_app:$APP@postgres:5432/globerush
MIGRATION_DATABASE_URL=postgresql://globerush_owner:$OWNER@postgres:5432/globerush
REDIS_URL=redis://redis:6379
JWT_SECRET=$(key)
PHONE_ENCRYPTION_KEY=$(key)
PHONE_HASH_KEY=$(key)
STAFF_SECRET_KEY=$(key)
PAYOUT_ENCRYPTION_KEY=$(key)
SMS_PROVIDER=dev
ENV

bash scripts/s3-tls-check.sh
compose up -d postgres redis >/dev/null
compose run --rm migrate >/dev/null && echo "migrations: ok"
compose up -d api >/dev/null
for _ in $(seq 1 30); do curl -fsS http://127.0.0.1:3199/health >/dev/null 2>&1 && break; sleep 2; done
curl -fsS http://127.0.0.1:3199/health && echo
code=$(curl -s -o /dev/null -w '%{http_code}' -H 'authorization: Bearer not-a-real-token' http://127.0.0.1:3199/v1/home)
[ "$code" = 401 ] && echo "made-up token refused: ok" || { echo "expected 401, got $code"; exit 1; }
# Only Caddy may set the player's address: a forged X-Forwarded-For arriving
# any other way (here: the published port, like the Session Manager tunnel)
# must be ignored.
curl -fsS -H 'X-Forwarded-For: 9.9.9.9' http://127.0.0.1:3199/health >/dev/null
sleep 1
if compose logs api 2>/dev/null | grep -q '"remoteAddress":"9.9.9.9"'; then
  echo "FAILED: the API believed a forged X-Forwarded-For"; exit 1
fi
echo "forged X-Forwarded-For ignored: ok"
echo "smoke test passed"
