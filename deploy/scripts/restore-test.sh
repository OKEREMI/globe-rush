#!/usr/bin/env bash
# Tests both restores on this machine with throwaway data (docs/devops/recovery.md):
#  1. pgBackRest point-in-time restore: rows written before the target time
#     come back, rows written after it don't.
#  2. The daily encrypted pg_dump: decrypts and restores into a fresh
#     database with the same row count.
# Backups go to a local folder here; on AWS the same commands use S3.
set -euo pipefail
# Mode: "local" (default; a folder repository, used on this machine and in CI)
# or "s3" (on the server: the real bucket and cipher settings, but a separate,
# dated test folder and a throwaway database; the folder is deleted at the end).
MODE=${1:-local}
cd "$(dirname "$0")/.."
DIR=$(mktemp -d)
export GR_CONFIG_DIR="$DIR"
# Its own network range, so it never clashes with the live stack (172.28.0.0/24).
export GR_SUBNET=172.29.0.0/24
PROJECT=globe-rush-restore
FILES=(-f docker-compose.yml)
[ "$MODE" = local ] && FILES+=(-f docker-compose.local.yml)
compose() { docker compose -p "$PROJECT" "${FILES[@]}" "$@"; }
TESTPATH="/restore-test-$(date -u +%Y%m%dT%H%M%SZ)"
# Backup files belong to the container's postgres user: remove them from a
# container, so cleanup also works where this script isn't root (CI).
cleanup() {
  compose down -v --remove-orphans >/dev/null 2>&1 || true
  if [ "$MODE" = s3 ]; then
    bucket=$(sed -n 's/^repo1-s3-bucket=//p' /etc/globe-rush/pgbackrest.conf)
    aws s3 rm --recursive --quiet "s3://${bucket}${TESTPATH}/" --region eu-north-1 || true
  fi
  docker run --rm -v "$DIR:/scratch" --entrypoint sh globe-rush-postgres:17 -c 'rm -rf /scratch/* /scratch/.[!.]*' >/dev/null 2>&1 || true
  rm -rf "$DIR" 2>/dev/null || true
}
trap cleanup EXIT
pw() { openssl rand -hex 16; }
mkdir -p "$DIR/backups" && chmod 777 "$DIR/backups"
printf 'POSTGRES_PASSWORD=%s\nGLOBERUSH_OWNER_PASSWORD=%s\nGLOBERUSH_APP_PASSWORD=%s\n' "$(pw)" "$(pw)" "$(pw)" > "$DIR/postgres.env"
if [ "$MODE" = s3 ]; then
  # The real S3 settings and passphrase, pointed at a separate test folder.
  sed "s#^repo1-path=.*#repo1-path=${TESTPATH}#; s#^archive-async=.*#archive-async=n#" /etc/globe-rush/pgbackrest.conf > "$DIR/pgbackrest.conf"
  echo "testing against s3 (folder ${TESTPATH}, deleted afterwards)"
else
cat > "$DIR/pgbackrest.conf" <<CONF
[global]
repo1-type=posix
repo1-path=/var/lib/pgbackrest
repo1-cipher-type=aes-256-cbc
repo1-cipher-pass=$(pw)
start-fast=y
log-level-console=warn
[globerush]
pg1-path=/var/lib/postgresql/data
CONF
fi
chmod 644 "$DIR/pgbackrest.conf"
openssl rand -hex 32 > "$DIR/dump-passphrase"
sql() { compose exec -T -u postgres postgres psql -X -q -t -A -d globerush -c "$1"; }
br() { compose exec -T -u postgres postgres pgbackrest --stanza=globerush "$@"; }

compose up -d postgres >/dev/null
for _ in $(seq 1 30); do compose exec -T postgres pg_isready -U postgres >/dev/null 2>&1 && break; sleep 2; done
br stanza-create
br check
sql "CREATE TABLE money (id int PRIMARY KEY, kobo bigint NOT NULL);"
br --type=full backup
echo "full backup: ok"

sql "INSERT INTO money SELECT g, g*100 FROM generate_series(1,1000) g;"
sql "SELECT pg_switch_wal();" >/dev/null
sleep 2
TARGET=$(sql "SELECT to_char(clock_timestamp(), 'YYYY-MM-DD HH24:MI:SS.US+00');")
sleep 2
sql "INSERT INTO money SELECT g, g*100 FROM generate_series(1001,1500) g;"
sql "SELECT pg_switch_wal();" >/dev/null
sleep 5   # let the WAL reach the archive
echo "rows before restore: $(sql 'SELECT count(*) FROM money;') (target keeps 1000)"

# The daily dump, encrypted the same way as on the server.
compose exec -T -u postgres postgres pg_dump -Fc -d globerush \
  | openssl enc -aes-256-cbc -pbkdf2 -salt -pass "file:$DIR/dump-passphrase" > "$DIR/daily.dump.enc"

# Disaster: stop and destroy the database files, then restore to TARGET.
compose stop postgres >/dev/null
compose run --rm -T --no-deps -u postgres --entrypoint bash postgres -c "rm -rf /var/lib/postgresql/data/*"
compose run --rm -T --no-deps -u postgres --entrypoint pgbackrest postgres \
  --stanza=globerush --type=time "--target=$TARGET" --target-action=promote restore
compose up -d postgres >/dev/null
for _ in $(seq 1 60); do sql "SELECT 1" >/dev/null 2>&1 && break; sleep 2; done
after=$(sql 'SELECT count(*) FROM money;')
echo "rows after point-in-time restore: $after"
[ "$after" = 1000 ] || { echo "FAILED: expected 1000"; exit 1; }

# The encrypted dump restores into a fresh database with all 1500 rows.
sql "CREATE DATABASE dump_check;" >/dev/null 2>&1 || compose exec -T -u postgres postgres psql -q -c "CREATE DATABASE dump_check;"
openssl enc -d -aes-256-cbc -pbkdf2 -pass "file:$DIR/dump-passphrase" < "$DIR/daily.dump.enc" \
  | compose exec -T -u postgres postgres pg_restore -d dump_check --no-owner
dumped=$(compose exec -T -u postgres postgres psql -X -t -A -d dump_check -c 'SELECT count(*) FROM money;')
echo "rows from the decrypted daily dump: $dumped"
[ "$dumped" = 1500 ] || { echo "FAILED: expected 1500"; exit 1; }
echo "restore test passed"
