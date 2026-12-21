#!/usr/bin/env bash
# ÉTAPE 2 (après « c'est bon ») : sauvegarde RPF/ puis le remplace par RPF-next/.
# Usage : tools/promote.sh
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f RPF-next/STAGING.md ] || { echo "Aucun candidat dans RPF-next/"; exit 1; }
msg=$(sed -n 's/^Changement : //p' RPF-next/STAGING.md)
tools/backup.sh "Avant validation : $msg"
for d in src public; do rm -rf "RPF/$d" && cp -r "RPF-next/$d" "RPF/$d"; done
for f in SECURITE.md package.json package-lock.json; do [ -f "RPF-next/$f" ] && cp "RPF-next/$f" "RPF/$f"; done
rm -rf RPF-next
echo "- $(date +%Y-%m-%d) : validé et mis en production dans RPF/ : $msg" >> MEMORY/HISTORY/changelog.md
echo "RPF/ mis à jour. Reste à commit et push."
