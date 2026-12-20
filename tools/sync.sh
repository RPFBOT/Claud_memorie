#!/usr/bin/env bash
# Met à jour RPF/ depuis un dossier source, en sauvegardant d'abord l'ancienne version.
# Usage : tools/sync.sh <dossier-source-du-bot> "description du changement"
set -euo pipefail
cd "$(dirname "$0")/.."
src="${1:?dossier source manquant}"; msg="${2:?description manquante}"
[ -d "$src/src" ] || { echo "Dossier source invalide : $src"; exit 1; }
[ "${SKIP_BACKUP:-0}" = 1 ] || tools/backup.sh "Avant : $msg"
for d in src public; do
  rm -rf "RPF/$d" && cp -r "$src/$d" "RPF/$d"
  find "RPF/$d" \( -name '*.old' -o -name '_archive' \) -prune -exec rm -rf {} +
done
for f in SECURITE.md package.json package-lock.json; do [ -f "$src/$f" ] && cp "$src/$f" "RPF/$f"; done
# Garde-fou : aucun secret ni donnée dans le dépôt
if find RPF \( -name '.env' -o -name '.env.local' -o -name '.env.production' -o -path 'RPF/data' \) | grep -q .; then echo "ERREUR : .env ou data/ présent dans RPF/"; exit 1; fi
echo "- $(date +%Y-%m-%d) : $msg" >> MEMORY/HISTORY/changelog.md
echo "RPF/ mis à jour. Pense à : git add -A && git commit"
