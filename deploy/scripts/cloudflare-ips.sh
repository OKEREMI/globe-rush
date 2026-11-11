#!/usr/bin/env bash
# Prints Cloudflare's current IP ranges, to compare with deploy/caddy/Caddyfile
# and the server's security group (docs/devops/runbook.md, "Cloudflare ranges").
set -euo pipefail
echo "IPv4:"; curl -fsS https://www.cloudflare.com/ips-v4; echo
echo "IPv6:"; curl -fsS https://www.cloudflare.com/ips-v6; echo
