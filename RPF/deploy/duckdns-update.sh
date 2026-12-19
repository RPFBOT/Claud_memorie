#!/usr/bin/env bash
# Met à jour l'IP de rpf-bot.duckdns.org (l'IP publique Proximus peut changer). À lancer toutes les 5 minutes par cron/systemd timer.
# Le token est lu dans /etc/rpf-bot/duckdns.token (chmod 600, propriétaire root), jamais dans le script.
set -euo pipefail
TOKEN="$(cat /etc/rpf-bot/duckdns.token)"
curl -fsS --max-time 20 "https://www.duckdns.org/update?domains=rpf-bot&token=${TOKEN}&ip=" >/dev/null
