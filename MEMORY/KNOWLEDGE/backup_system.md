# Système de backup du dépôt

Règle (demandée par l'utilisateur) : avant tout ajout, modification ou nouvelle version d'un fichier du dépôt, on sauvegarde l'ancienne version.

- `tools/backup.sh "raison"` : crée `BACKUPS/vNNN_date_heure.zip` (RPF/, MEMORY/, tools/, README) et ajoute une ligne à `BACKUPS/INDEX.md`. À lancer AVANT toute modification.
- `tools/sync.sh <dossier-du-bot> "description"` : fait le backup, remplace `src/`, `public/`, `SECURITE.md`, `package*.json` de `RPF/`, note le changement dans `MEMORY/HISTORY/changelog.md`.
- Les sauvegardes excluent `.env`, `data/` et `node_modules/` : jamais de secrets ni de données.
- Restaurer : `unzip -o BACKUPS/<fichier>.zip` à la racine du dépôt.
- Les backups ne sont jamais supprimés automatiquement.
