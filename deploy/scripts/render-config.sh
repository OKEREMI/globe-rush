#!/usr/bin/env bash
# Writes the server's config folder from SSM Parameter Store (SecureString,
# path /globe-rush/<env>/). Files are root-only (600); values are never printed.
# Usage (on the server, as root): render-config.sh prod
set -euo pipefail
ENVNAME=${1:?usage: render-config.sh <env>}
CONFIG=${GR_CONFIG_DIR:-/etc/globe-rush}
REGION=${AWS_REGION:-eu-north-1}
umask 077
mkdir -p "$CONFIG/tls"
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
aws ssm get-parameters-by-path --region "$REGION" --path "/globe-rush/$ENVNAME/" --recursive --with-decryption \
  --query 'Parameters[].[Name,Value]' --output json > "$tmp"
# Each parameter name says where it goes: /globe-rush/prod/<file>/<KEY>.
python3 - "$tmp" "$CONFIG" "$ENVNAME" <<'PY'
import json, os, sys
params, config, env = json.load(open(sys.argv[1])), sys.argv[2], sys.argv[3]
files = {}
for name, value in params:
    parts = name.split('/')[3:]          # ['api.env', 'JWT_SECRET'] or ['dump-passphrase']
    if len(parts) == 2 and parts[0].endswith('.env'):
        files.setdefault(parts[0], []).append(f"{parts[1]}={value}")
    elif len(parts) == 1:
        files[parts[0]] = value
    elif len(parts) == 2 and parts[0] == 'tls':
        files[f"tls/{parts[1]}"] = value
# Files read inside a container by a non-root user belong to that user's id
# (still mode 600, so nobody else can read them): pgBackRest runs as the
# postgres user, id 999 in the postgres image. Everything else stays root-only.
OWNERS = {'pgbackrest.conf': (int(os.environ.get('PG_UID', '999')), int(os.environ.get('PG_GID', '999')))}
for target, content in files.items():
    path = os.path.join(config, target)
    with open(path, 'w') as fh:
        fh.write('\n'.join(content) + '\n' if isinstance(content, list) else content.rstrip('\n') + '\n')
    os.chmod(path, 0o600)
    if target in OWNERS:
        os.chown(path, *OWNERS[target])
print(f"wrote {len(files)} config files from {len(params)} parameters (values not shown)")
PY
