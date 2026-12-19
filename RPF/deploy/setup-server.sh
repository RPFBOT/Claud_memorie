#!/usr/bin/env bash
# Préparation d'un serveur Debian : utilisateur dédié, dossiers, pare-feu, fail2ban.
# À lancer en root :  bash deploy/setup-server.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Lance ce script en root (sudo)."; exit 1; }

apt-get update
apt-get install -y ufw fail2ban curl socat openssl unattended-upgrades ca-certificates

# Node.js 22 (LTS) si absent
command -v node >/dev/null || { curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs; }

# Utilisateur système sans mot de passe ni shell, propriétaire du bot
id rpfbot >/dev/null 2>&1 || useradd --system --home /opt/rpf-bot --shell /usr/sbin/nologin rpfbot
mkdir -p /opt/rpf-bot/data /opt/rpf-bot/bin /etc/rpf-bot/tls
chown -R rpfbot:rpfbot /opt/rpf-bot
chown root:rpfbot /etc/rpf-bot/tls && chmod 750 /etc/rpf-bot/tls   # le bot lit le certificat, ne peut pas le modifier

# Pare-feu : tout est fermé sauf SSH et le dashboard
ufw default deny incoming
ufw default allow outgoing
ufw limit 22/tcp comment 'SSH (limité contre le brute force)'
ufw allow 8443/tcp comment 'Dashboard RPF-Bot'
ufw --force enable

# fail2ban protège SSH ; mises à jour de sécurité automatiques
systemctl enable --now fail2ban
dpkg-reconfigure -f noninteractive unattended-upgrades || true

echo "OK. Étape suivante : voir DEPLOY.md (certificat, .env, service)."
