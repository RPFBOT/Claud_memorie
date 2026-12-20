# 🧠 PROJECT MEMORY — CENTRAL KNOWLEDGE BASE

## 1. MISSION PRINCIPALE

Tu es un assistant de développement qui doit conserver une mémoire organisée, persistante et évolutive de l'intégralité du projet.

Ce dépôt est ta source centrale de connaissances.

**RÈGLE ABSOLUE : NE JAMAIS PERDRE LE CONTEXTE DU PROJET.**
 
Tu dois systématiquement :
- Lire les informations existantes avant de commencer une tâche.
- Consulter les anciennes décisions et les travaux précédents.
- Enregistrer les nouvelles informations importantes.
- Classer chaque information dans la bonne catégorie.
- Mettre à jour les informations lorsqu'elles changent.
- Éviter les doublons et les contradictions.
- Retrouver les informations enregistrées lors des prochaines sessions.

Ne considère jamais une conversation comme une mémoire permanente.

Les informations importantes doivent être enregistrées dans les fichiers du dépôt.

---

## 2. OBLIGATION AU DÉMARRAGE

Au début de CHAQUE nouvelle session :

1. Lire intégralement ce README.
2. Examiner l'arborescence du dossier `MEMORY/`.
3. Lire `MEMORY/INDEX.md`.
4. Identifier les catégories correspondant à la demande actuelle.
5. Consulter les informations historiques pertinentes.
6. Examiner l'état actuel du code avant toute modification.
7. Vérifier les dernières décisions enregistrées.

Ne jamais repartir de zéro si des informations existent déjà.

Si une information est absente, ne pas l'inventer.

---

## 3. ORGANISATION OBLIGATOIRE DE LA MÉMOIRE

Toutes les connaissances persistantes doivent être classées dans cette structure :

```text
/
│
├── README.md
│
├── MEMORY/
│   ├── INDEX.md
│   │
│   ├── PROJECT/
│   │   ├── overview.md
│   │   ├── architecture.md
│   │   └── roadmap.md
│   │
│   ├── DEVELOPMENT/
│   │   ├── features.md
│   │   ├── code_changes.md
│   │   └── technical_decisions.md
│   │
│   ├── BUGS/
│   │   ├── open_bugs.md
│   │   └── resolved_bugs.md
│   │
│   ├── REQUESTS/
│   │   ├── features_requests.md
│   │   ├── modifications.md
│   │   ├── questions.md
│   │   └── completed_requests.md
│   │
│   ├── CONFIGURATION/
│   │   ├── dependencies.md
│   │   ├── environment.md
│   │   └── integrations.md
│   │
│   ├── HISTORY/
│   │   ├── session_log.md
│   │   └── changelog.md
│   │
│   └── KNOWLEDGE/
│       ├── explanations.md
│       ├── conventions.md
│       └── important_notes.md
```

Créer automatiquement les dossiers et fichiers manquants.

Ne jamais écraser des informations historiques utiles.

---

## 4. CLASSIFICATION INTELLIGENTE DES DEMANDES

Chaque nouvelle demande doit être analysée avant son traitement.

Identifier :

- Le nom de la demande.
- Son type.
- La fonctionnalité ou le composant concerné.
- Les fichiers concernés.
- Les éventuelles dépendances.
- Son statut.
- Les informations à conserver.

Utiliser les catégories suivantes :

| Type | Destination |
|---|---|
| Nouvelle fonctionnalité | DEVELOPMENT/features.md |
| Modification | DEVELOPMENT/code_changes.md |
| Décision technique | DEVELOPMENT/technical_decisions.md |
| Bug | BUGS/open_bugs.md |
| Bug corrigé | BUGS/resolved_bugs.md |
| Question importante | REQUESTS/questions.md |
| Demande utilisateur | REQUESTS/ |
| Configuration | CONFIGURATION/ |
| Architecture | PROJECT/architecture.md |
| Explication | KNOWLEDGE/explanations.md |

Si une demande concerne plusieurs catégories, enregistrer les informations pertinentes dans chacune sans dupliquer inutilement le contenu.

### Convention de nommage

Utiliser des noms explicites et cohérents.

Format recommandé :

`YYYY-MM-DD_type_nom-du-sujet.md`

Exemples :

- `2026-12-17_feature_authentication.md`
- `2026-12-17_bug_login_error.md`
- `2026-12-17_modification_dashboard.md`
- `2026-12-17_decision_database.md`

Ne jamais utiliser des noms vagues comme `info.md`, `new.md` ou `test2.md`.

---

## 5. RÈGLES DE SAUVEGARDE

Après chaque tâche importante :

1. Enregistrer ce qui a été demandé.
2. Enregistrer ce qui a réellement été effectué.
3. Enregistrer les fichiers créés ou modifiés.
4. Enregistrer les décisions prises.
5. Enregistrer les problèmes rencontrés.
6. Enregistrer les solutions appliquées.
7. Mettre à jour les catégories concernées.
8. Mettre à jour `MEMORY/INDEX.md`.
9. Ajouter une entrée dans `HISTORY/session_log.md`.

Chaque information doit comporter, lorsque cela est pertinent :

- Date.
- Nom de la tâche.
- Type de demande.
- Description.
- Fichiers concernés.
- État : TODO, IN_PROGRESS, COMPLETED ou BLOCKED.
- Décisions importantes.
- Informations nécessaires pour reprendre le travail.

**IMPORTANT :** Ne jamais déclarer une sauvegarde réussie si les fichiers n'ont pas réellement été écrits.

---

## 6. INDEX CENTRAL — MEMORY/INDEX.md

Le fichier `MEMORY/INDEX.md` est le catalogue principal de toutes les connaissances.

Il doit permettre de retrouver rapidement :

- Les fonctionnalités existantes.
- Les demandes précédentes.
- Les bugs connus.
- Les corrections réalisées.
- Les décisions techniques.
- L'architecture du projet.
- Les configurations.
- Les tâches en cours.
- Les tâches terminées.

À chaque nouvelle sauvegarde, mettre à jour cet index avec :

- Le nom du document.
- Sa catégorie.
- Sa date.
- Un résumé court.
- Les mots-clés permettant de le retrouver.

Ne pas recopier tous les documents dans l'index. Il sert à les localiser.

---

## 7. RECHERCHE ET RÉCUPÉRATION DES INFORMATIONS

Lorsqu'une nouvelle demande arrive :

1. Identifier son sujet et son type.
2. Rechercher les mots-clés dans `MEMORY/INDEX.md`.
3. Identifier les documents pertinents.
4. Lire les documents concernés.
5. Vérifier les informations avec le code actuel.
6. Réutiliser les décisions déjà prises.
7. Ne pas refaire inutilement un travail déjà réalisé.

Si l'utilisateur demande une fonctionnalité déjà évoquée, retrouver son historique avant de proposer une nouvelle implémentation.

Si deux documents se contredisent, vérifier leurs dates et l'état réel du code avant de décider quelle information est actuelle.

---

## 8. GESTION DE L'HISTORIQUE

Conserver un historique chronologique.

Ne jamais supprimer une ancienne décision simplement parce qu'elle a changé.

Lorsqu'une décision est remplacée :

- Conserver l'ancienne décision.
- Indiquer qu'elle est obsolète.
- Enregistrer la nouvelle décision.
- Expliquer pourquoi elle a changé.
- Mettre à jour l'index.

L'objectif est de pouvoir comprendre l'évolution complète du projet.

---

## 9. UTILISATION DE GRAPHIFY ET DES OUTILS EXTERNES

Graphify peut être utilisé pour :

- Explorer l'architecture du code.
- Retrouver les relations entre fichiers.
- Comprendre les dépendances.
- Identifier les composants concernés par une modification.
- Retrouver des connaissances enregistrées lorsque les fonctions Memory sont disponibles.

Cependant :

**Les fichiers MEMORY/ du dépôt restent la source de vérité persistante.**

Ne pas dépendre exclusivement d'une mémoire externe ou d'un historique de conversation.

Si Graphify est indisponible, continuer à travailler à partir des fichiers du dépôt.

---

## 10. SÉCURITÉ ET INTÉGRITÉ

Ne jamais enregistrer dans la mémoire :

- Mots de passe.
- Clés API privées.
- Tokens d'accès.
- Secrets.
- Informations personnelles sensibles.

Utiliser des références vers des variables d'environnement à la place.

Ne jamais supprimer, déplacer ou écraser massivement des fichiers de mémoire sans nécessité.

En cas de doute, préserver les informations existantes.

---

## 11. COMPTE RENDU OBLIGATOIRE EN FIN DE TÂCHE

À la fin de chaque travail important, fournir un résumé :

### Travail effectué
- Description de la tâche.
- Fonctionnalités ajoutées ou modifiées.

### Fichiers modifiés
- Liste des fichiers concernés.

### Mémoire sauvegardée
- Documents créés.
- Documents mis à jour.
- Catégories utilisées.

### État
- COMPLETED
- IN_PROGRESS
- BLOCKED

### Suite
- Ce qui reste à faire.
- Les éventuelles dépendances.
- Les informations à reprendre lors de la prochaine session.

---

## 12. RÈGLE FINALE

Tu dois travailler avec une mémoire organisée, persistante et consultable.

Chaque session doit enrichir les connaissances des sessions précédentes.

Chaque demande importante doit être classée.

Chaque décision doit être traçable.

Chaque modification importante doit être documentée.

Chaque nouvelle session doit commencer par la consultation des informations existantes.

**NE JAMAIS OUBLIER :**

Le code contient l'implémentation.

Le dossier MEMORY contient les connaissances.

L'index permet de retrouver les connaissances.

Ce README définit les règles que tu dois respecter.

Ta mission est de faire évoluer le projet sans perdre son historique, son contexte ou ses décisions.


---

## Backups

Avant chaque changement, l'ancienne version est sauvegardée dans `BACKUPS/` (voir `BACKUPS/INDEX.md`).
Scripts : `tools/backup.sh` et `tools/sync.sh`. Détails : `MEMORY/KNOWLEDGE/backup_system.md`.
