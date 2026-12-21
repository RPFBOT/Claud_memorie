#!/usr/bin/env bash
# ÉTAPE 1 : dépose le nouveau code dans RPF-next/ (copie à tester). RPF/ n'est pas touché.
# Usage : tools/stage.sh <dossier-source-du-bot> "description du changement"
set -euo pipefail
cd "$(dirname "$0")/.."
src="${1:?dossier source manquant}"; msg="${2:?description manquante}"
[ -d "$src/src" ] || { echo "Dossier source invalide : $src"; exit 1; }
# Si un ancien candidat existe, on le garde dans BACKUPS avant de le remplacer
if [ -d RPF-next/src ]; then
  mkdir -p BACKUPS; zip -qr "BACKUPS/candidat_$(date +%Y-%m-%d_%H%M).zip" RPF-next -x "*/.env" -x "*/data/*" -x "*/node_modules/*"
  echo "Ancien candidat sauvegardé dans BACKUPS/."
fi
rm -rf RPF-next && mkdir -p RPF-next
for d in src public; do cp -r "$src/$d" "RPF-next/$d"; done
for f in SECURITE.md package.json package-lock.json; do [ -f "$src/$f" ] && cp "$src/$f" "RPF-next/$f"; done
find RPF-next \( -name '*.old' -o -name '_archive' \) -prune -exec rm -rf {} +
if find RPF-next \( -name '.env' -o -name '.env.*' -o -path 'RPF-next/data' \) | grep -q .; then echo "ERREUR : .env ou data/ dans RPF-next/"; rm -rf RPF-next; exit 1; fi
printf '# Version candidate (à tester)\n\nDate : %s\nChangement : %s\n\nCe dossier n'"'"'est PAS la version validée (voir RPF/). Quand tu dis « c'"'"'est bon », `tools/promote.sh` sauvegarde RPF/ puis le remplace par ce contenu.\n' "$(date '+%Y-%m-%d %H:%M')" "$msg" > RPF-next/STAGING.md
echo "Candidat déposé dans RPF-next/ : $msg"
