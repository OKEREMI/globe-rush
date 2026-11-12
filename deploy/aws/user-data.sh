#!/bin/bash
# First boot of the Globe Rush staging server (Amazon Linux 2023, arm64).
# Installs the tools only: no secrets here. Config comes later from SSM
# (render-config.sh) and the code from GitHub with a read-only deploy key.
set -euxo pipefail

dnf -y update
dnf -y install docker git amazon-cloudwatch-agent

# Docker Compose v5.6.1 (2026-10-21), checksum-verified.
mkdir -p /usr/local/lib/docker/cli-plugins
curl -fsSL -o /usr/local/lib/docker/cli-plugins/docker-compose \
  https://github.com/docker/compose/releases/download/v5.6.1/docker-compose-linux-aarch64
echo "42cfa75f51ad0ccf290bad37899e0038a8c10a0069e85233ecc1d53e3ff1347d  /usr/local/lib/docker/cli-plugins/docker-compose" | sha256sum -c -
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose

# Docker buildx v0.38.1 (2026-10-20), checksum-verified. Compose 5 needs
# buildx 0.17+; Amazon Linux ships 0.12.2. /usr/local/lib/docker/cli-plugins
# is searched before the system folder, so this one wins.
curl -fsSL -o /usr/local/lib/docker/cli-plugins/docker-buildx \
  https://github.com/docker/buildx/releases/download/v0.38.1/buildx-v0.38.1.linux-arm64
echo "3b83b3731916ba433feccaaa689fe5bcdc81c641d92c8e6c2ea865dfa141c97a  /usr/local/lib/docker/cli-plugins/docker-buildx" | sha256sum -c -
chmod +x /usr/local/lib/docker/cli-plugins/docker-buildx

# Keep container logs small.
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'JSON'
{ "log-driver": "json-file", "log-opts": { "max-size": "20m", "max-file": "5" } }
JSON
systemctl enable --now docker

# 2 GB swap: the server has 2 GiB of memory.
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap defaults 0 0' >> /etc/fstab
fi

# Folders: the code and the root-only config.
mkdir -p /opt/globe-rush /etc/globe-rush/tls
chmod 700 /etc/globe-rush

echo "globe-rush first boot done" > /var/log/globe-rush-first-boot.log
