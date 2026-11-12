#!/usr/bin/env bash
# Backups on the server (run by the systemd timers in deploy/systemd).
#   backup.sh full   weekly pgBackRest full backup to S3
#   backup.sh diff   daily pgBackRest differential backup to S3
#   backup.sh dump   daily pg_dump, encrypted with openssl, to S3 (a second, independent copy)
#   backup.sh check  hourly: WAL archiving works and the newest backup is under 26 hours old
# WAL itself is archived continuously by PostgreSQL (archive_command, at least every 60 s).
# S3 access uses the server's instance role; passphrases live in /etc/globe-rush (from SSM).
set -euo pipefail
CONFIG=${GR_CONFIG_DIR:-/etc/globe-rush}
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source "$CONFIG/ops.env"   # BACKUP_BUCKET, ALERT_TOPIC_ARN, AWS_REGION
compose() { docker compose --project-directory "$PWD" -f docker-compose.yml "$@"; }
br() { compose exec -T -u postgres postgres pgbackrest --stanza=globerush "$@"; }

case "${1:-}" in
  full|diff)
    br --type="$1" backup
    ;;
  dump)
    key="dumps/$(date -u +%Y/%m)/globerush-$(date -u +%Y%m%dT%H%M%SZ).dump.enc"
    compose exec -T -u postgres postgres pg_dump -Fc -d globerush \
      | openssl enc -aes-256-cbc -pbkdf2 -salt -pass "file:$CONFIG/dump-passphrase" \
      | aws s3 cp - "s3://$BACKUP_BUCKET/$key" --region "$AWS_REGION" --only-show-errors
    echo "dump uploaded: $key"
    ;;
  check)
    br check
    newest=$(br info --output=json | python3 -c "import json,sys; b=json.load(sys.stdin)[0]['backup']; print(b[-1]['timestamp']['stop'] if b else 0)")
    age=$(( $(date +%s) - newest ))
    if [ "$age" -gt $((26 * 3600)) ]; then echo "newest backup is $((age / 3600)) hours old"; exit 1; fi
    echo "archiving works; newest backup $((age / 3600)) hours old"
    # Heartbeat: the "backup check missing" alarm fires if this stops arriving.
    aws cloudwatch put-metric-data --region "$AWS_REGION" --namespace GlobeRush --metric-name BackupCheckOk --value 1 >/dev/null
    ;;
  *)
    echo "usage: backup.sh full|diff|dump|check" >&2; exit 2
    ;;
esac
