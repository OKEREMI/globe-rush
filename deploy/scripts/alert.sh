#!/usr/bin/env bash
# Emails the owner (SNS topic) when a systemd job fails: backup.sh alert <unit>.
set -euo pipefail
CONFIG=${GR_CONFIG_DIR:-/etc/globe-rush}
# shellcheck disable=SC1091
source "$CONFIG/ops.env"
unit=${1:-unknown}
aws sns publish --region "$AWS_REGION" --topic-arn "$ALERT_TOPIC_ARN" \
  --subject "Globe Rush: $unit failed" \
  --message "$(journalctl -u "$unit" -n 40 --no-pager 2>/dev/null || echo "see journalctl -u $unit")" >/dev/null
