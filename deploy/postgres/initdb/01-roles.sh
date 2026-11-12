#!/usr/bin/env bash
# First start only: the owner role (runs migrations) and the limited app role
# (the API; it can't DELETE most rows and can never change the ledger).
# Passwords come from the container environment (SSM on the server).
set -euo pipefail
: "${GLOBERUSH_OWNER_PASSWORD:?}" "${GLOBERUSH_APP_PASSWORD:?}"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v owner_pw="$GLOBERUSH_OWNER_PASSWORD" -v app_pw="$GLOBERUSH_APP_PASSWORD" <<'SQL'
CREATE ROLE globerush_owner LOGIN PASSWORD :'owner_pw';
CREATE ROLE globerush_app LOGIN PASSWORD :'app_pw';
CREATE DATABASE globerush OWNER globerush_owner;
SQL
