#!/usr/bin/env bash
# Backup de l'état actuel du dépôt AVANT toute modification.
# Usage : tools/backup.sh "raison du backup"
# Crée BACKUPS/vNNN_AAAA-MM-JJ_HHMM.zip (RPF/ + MEMORY/ + tools/) et ajoute une ligne à BACKUPS/INDEX.md.
set -euo pipefail
cd "$(dirname "$0")/.."
reason="${1:-sans raison précisée}"
mkdir -p BACKUPS
last=$(ls BACKUPS/v*.zip 2>/dev/null | sed -E 's#.*/v([0-9]+)_.*#\1#' | sort -n | tail -1 || true)
n=$(printf '%03d' $(( 10#${last:-0} + 1 )))
stamp=$(date +%Y-%m-%d_%H%M)
out="BACKUPS/v${n}_${stamp}.zip"
# Sécurité : jamais de secrets ni de données dans une sauvegarde
zip -qr "$out" RPF MEMORY tools README.md -x "*/.env" -x "*/.env.*" -x "*/data/*" -x "*/node_modules/*" -x "*.old"
size=$(du -h "$out" | cut -f1)
[ -f BACKUPS/INDEX.md ] || printf '# Backups\n\nChaque ligne = une copie de l'"'"'état du dépôt juste avant un changement.\nPour restaurer : `unzip -o BACKUPS/<fichier>.zip` à la racine du dépôt.\n\n| Version | Date | Taille | Raison |\n|---|---|---|---|\n' > BACKUPS/INDEX.md
echo "| v${n} | $(date '+%Y-%m-%d %H:%M') | ${size} | ${reason} |" >> BACKUPS/INDEX.md
echo "Backup créé : $out (${size})"
