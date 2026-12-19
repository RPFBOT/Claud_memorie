#!/usr/bin/env bash
# Certificat Let's Encrypt pour rpf-bot.duckdns.org avec validation DNS (DuckDNS) : aucun port 80 ni 443 à ouvrir.
# Usage (en root) :  DuckDNS_Token='ton-token-duckdns' bash deploy/install-cert.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Lance ce script en root (sudo)."; exit 1; }
: "${DuckDNS_Token:?Définis DuckDNS_Token (token affiché sur https://www.duckdns.org)}"
DOMAIN="rpf-bot.duckdns.org"

# Installation d'acme.sh (renouvellement automatique par cron)
[ -d /root/.acme.sh ] || curl -fsSL https://get.acme.sh | sh -s email="${ACME_EMAIL:-}"
ACME=/root/.acme.sh/acme.sh
$ACME --set-default-ca --server letsencrypt

# Émission via l'API DuckDNS (dns_duckdns). --dnssleep laisse le temps au DNS de se propager.
export DuckDNS_Token
$ACME --issue --dns dns_duckdns -d "$DOMAIN" --dnssleep 120

# Installation dans /etc/rpf-bot/tls et rechargement automatique à chaque renouvellement
# (le bot relit le certificat tout seul toutes les 24 h ; le restart garantit une prise en compte immédiate)
$ACME --install-cert -d "$DOMAIN" \
  --fullchain-file /etc/rpf-bot/tls/fullchain.pem \
  --key-file /etc/rpf-bot/tls/privkey.pem \
  --reloadcmd "chown root:rpfbot /etc/rpf-bot/tls/*.pem && chmod 640 /etc/rpf-bot/tls/privkey.pem && chmod 644 /etc/rpf-bot/tls/fullchain.pem && (systemctl try-restart rpf-bot || true)"

echo "Certificat installé. Renouvellement automatique : crontab -l (tâche acme.sh)."
