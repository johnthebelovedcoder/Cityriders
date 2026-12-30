#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu 22.04/24.04 VPS (run as root).
# Installs Node, pnpm, PM2 and Caddy, adds swap and a basic firewall.
set -euo pipefail

SWAP_GB="${SWAP_GB:-2}"

# Swap: safety net against out-of-memory kills on a 4 GB box.
if ! swapon --show | grep -q /swapfile; then
  fallocate -l "${SWAP_GB}G" /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-swap.conf
  sysctl -p /etc/sysctl.d/99-swap.conf
fi

apt-get update
apt-get install -y curl ca-certificates gnupg rsync ufw debian-keyring debian-archive-keyring apt-transport-https

# Node 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs
# Keep pnpm in step with "packageManager" in the root package.json
npm install -g pnpm@12.21.0 pm2

# Caddy
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
apt-get update
apt-get install -y caddy

# Deploy user, app and secrets folders
id deploy >/dev/null 2>&1 || adduser --disabled-password --gecos '' deploy
mkdir -p /srv/cityrider /etc/cityrider
chown deploy:deploy /srv/cityrider
chmod 750 /etc/cityrider && chown root:deploy /etc/cityrider
mkdir -p /home/deploy/.ssh && chmod 700 /home/deploy/.ssh && chown deploy:deploy /home/deploy/.ssh

# Firewall: SSH + web only. Postgres/Node ports stay private.
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

# PM2 restarts apps on reboot
su - deploy -c 'pm2 startup systemd -u deploy --hp /home/deploy' | tail -1 | bash || true

echo "Done. Next: add the CI public key to /home/deploy/.ssh/authorized_keys,"
echo "create /etc/cityrider/api.env and web.env, copy deploy/Caddyfile to /etc/caddy/Caddyfile."
