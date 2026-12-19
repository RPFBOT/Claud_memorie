# Corrigés (2026-12-18)
- Critique : permissions de commandes partagées entre serveurs. Corrigé par serveur avec migration automatique.
- Critique : panneaux de rôles-réactions modifiables entre serveurs. Contrôle d'appartenance ajouté.
- OAuth sans `state`, JWT sans émetteur, déconnexion sans révocation. Corrigés.
- Mon bug : `reactionRoles.getPanel is not a function`. Corrigé (utiliser le store). Trouvé grâce au test avec faux client.
- Messages d'erreur trop bavards : remplacés par `publicMsg(err)`.
