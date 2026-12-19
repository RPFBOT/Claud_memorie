# 🤖 Bot Discord Tout-en-Un

Bot Discord complet en JavaScript pur — aucune base de données, tout stocké en JSON local.

---

## ✨ Fonctionnalités

| Module | Ce que ça fait |
|--------|----------------|
| 🔧 `/setup` | Wizard qui crée **tout** le serveur (salons, catégories, rôles) selon 3 templates |
| ⭐ Leveling | XP par message, niveaux, classement, rôles automatiques |
| 🛡️ AutoMod | Anti-spam, anti-liens, anti-caps, mots interdits — action configurable |
| 👋 Bienvenue | Message de bienvenue, au revoir, DM, autorole |
| 🎫 Tickets | Panel interactif, catégories, transcript auto à la fermeture |
| 🎉 Giveaways | Créer, terminer, reroll — participation par bouton |
| 📊 Sondages | Jusqu'à 10 options, votes anonymes, barre de progression |
| 🔨 Modération | ban, kick, mute, unmute, warn, clearwarn, clear |
| 📋 Logs | Suppression messages, arrivées/départs, bans, kicks, warns |
| 🎮 Fun | 8ball, dé, pile-ou-face, pierre-feuille-ciseaux |
| ℹ️ Info | Infos serveur, infos membre, avatar |

---

## 🚀 Installation

### 1. Créer l'application Discord

1. Va sur [discord.com/developers/applications](https://discord.com/developers/applications)
2. **New Application** → donne un nom → va dans **Bot**
3. **Add Bot** → copie le **Token**
4. Active les **Privileged Gateway Intents** :
   - ✅ Server Members Intent
   - ✅ Message Content Intent
5. Dans **OAuth2** → copie le **Client ID**

### 2. Inviter le bot

Va dans **OAuth2 → URL Generator** :
- Scopes : `bot` + `applications.commands`
- Permissions : `Administrator`

Copie le lien généré et ouvre-le dans ton navigateur.

### 3. Installer et lancer

```bash
# Cloner / extraire le projet, puis :
npm install

# Copier et remplir le fichier .env
cp .env.example .env
```

Ouvre `.env` et remplis :
```
DISCORD_TOKEN=ton_token_ici
CLIENT_ID=ton_client_id_ici
```

```bash
# Déployer les commandes slash sur Discord (à faire une seule fois)
npm run deploy

# Lancer le bot
npm start

# OU en mode développement (rechargement auto)
npm run dev
```

Tu verras dans la console :
```
[OK] Commande chargée : /setup
[OK] Commande chargée : /mod
... (toutes les commandes)
[OK] Connecté : TonBot#1234
[OK] Serveurs : 1
```

---

## ⚙️ Configuration dans Discord

Une fois le bot lancé, utilise ces commandes (admin uniquement) :

### Première utilisation
```
/setup   →  Crée automatiquement tout ton serveur
              Templates : Gaming 🎮 | Communauté 👥 | Business 💼
```

### Configuration manuelle
```
/config info           →  Voir la configuration actuelle
/config module         →  Activer/désactiver un module
/config welcome        →  Salon de bienvenue, message, autorole
/config logs           →  Salon de logs
/config leveling       →  XP par message, cooldown, salon level-up
/config automod        →  Action (warn/mute/kick), seuil spam, mots interdits
/config tickets        →  Envoyer le panel + configurer rôle support
```

---

## 📁 Structure des fichiers

```
bot/
├── src/
│   ├── index.js              ← Point d'entrée
│   ├── deploy.js             ← Déployer les commandes slash
│   ├── handlers/
│   │   ├── commands.js       ← Charge toutes les commandes automatiquement
│   │   └── events.js         ← Charge tous les événements automatiquement
│   ├── commands/
│   │   ├── admin/
│   │   │   ├── setup.js      ← /setup (wizard serveur)
│   │   │   └── config.js     ← /config
│   │   ├── mod/
│   │   │   └── mod.js        ← /mod (ban, kick, mute, warn, clear...)
│   │   ├── utility/
│   │   │   ├── rank.js       ← /rank (XP, classement)
│   │   │   ├── giveaway.js   ← /giveaway
│   │   │   ├── poll.js       ← /poll
│   │   │   ├── info.js       ← /info
│   │   │   └── help.js       ← /help
│   │   └── fun/
│   │       └── fun.js        ← /fun (8ball, dice, coinflip, rps)
│   ├── events/
│   │   ├── ready.js
│   │   ├── interactionCreate.js
│   │   ├── messageCreate.js
│   │   ├── guildMemberAdd.js
│   │   ├── guildMemberRemove.js
│   │   └── messageDelete.js
│   ├── modules/
│   │   ├── xp/xp.js          ← Logique XP
│   │   ├── automod/automod.js
│   │   ├── tickets/handler.js
│   │   ├── giveaway/handler.js + scheduler.js
│   │   └── polls/handler.js
│   └── utils/
│       ├── store.js           ← Lecture/écriture JSON (pas de BDD)
│       └── helpers.js         ← embed(), xp math, logs, etc.
├── data/                      ← Créé automatiquement au premier lancement
│   ├── guilds.json            ← Config de chaque serveur
│   ├── xp_GUILDID.json        ← XP et niveaux des membres
│   ├── tickets_GUILDID.json
│   ├── giveaways_GUILDID.json
│   └── polls_GUILDID.json
├── .env.example
├── .gitignore
└── package.json
```

---

## 🌐 Hébergement 24/7

### Railway (gratuit pour débuter)
1. [railway.app](https://railway.app) → New Project → Deploy from GitHub
2. Ajoute `DISCORD_TOKEN` et `CLIENT_ID` dans les variables
3. Déployé automatiquement !

### VPS (Hetzner, OVH, Scaleway — ~3-4€/mois)
```bash
# Installer Node.js 20
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs

# Installer PM2 (garde le bot en vie)
npm install -g pm2

# Lancer avec PM2
pm2 start src/index.js --name "discord-bot"
pm2 save && pm2 startup
```

---

## 🆘 Problèmes fréquents

**Les commandes n'apparaissent pas dans Discord**
→ Lance `npm run deploy` — les commandes globales peuvent prendre jusqu'à 1h

**Erreur "Used disallowed intents"**
→ Active les Privileged Intents dans le Developer Portal (voir étape 1)

**Le bot n'a pas les permissions**
→ Vérifie que le rôle du bot est au-dessus des rôles qu'il doit gérer

**Les données disparaissent**
→ Le dossier `data/` est dans `.gitignore` — normal. Sauvegarde-le sur ton VPS !

---

## 📡 Alertes de stream (YouTube, Twitch, Kick)

Pings configurables quand une chaîne démarre un direct ou (YouTube) publie une vidéo.

- Commande : `/stream ajouter | retirer | liste | defaut | test` (permission « Gérer le serveur »), ou onglet **Alertes stream** du dashboard.
- Par chaîne : salon, rôle à mentionner (rôle, `@everyone`, `@here` ou aucun), message perso avec `{role} {streamer} {platform} {title} {game} {url}`, direct et/ou vidéos.
- Vérification toutes les minutes. Un direct n'est annoncé qu'une fois ; les vidéos existantes à l'ajout et celles de plus de 24 h ne sont jamais annoncées.
- Clés à ajouter dans `.env` :
  - **YouTube** : rien (flux RSS public + page de la chaîne, donc moins fiable qu'une API officielle).
  - **Twitch** : `TWITCH_CLIENT_ID` et `TWITCH_CLIENT_SECRET` (dev.twitch.tv/console, application de type « Confidential »).
  - **Kick** : `KICK_CLIENT_ID` et `KICK_CLIENT_SECRET` (kick.com/settings/developer). Sans clés, le bot tente l'ancienne API publique, souvent bloquée.
- Après mise à jour : `npm run deploy` pour enregistrer `/stream`, puis redémarrer le bot.

---

## 📊 Page Infos du dashboard

Tableau de bord complet par serveur : membres, messages (par jour, par salon, heures de pointe), top 3 XP en podium et top 10, tickets (traités, temps moyen, par catégorie et par staff), ModMail, modération (avertissements, AutoMod, bans, kicks, mutes), arrivées et départs, giveaways, sondages, streams, état du bot (ping, uptime, mémoire, versions, modules).

- Périodes : 24 h, 7, 30 et 90 jours. Actualisation en direct toutes les 30 secondes (désactivable).
- Historique : les tickets, l'XP et les avertissements sont complets dès le premier jour. Les messages, arrivées, départs, commandes, bans, kicks et mutes sont comptés à partir de l'installation (`data/analytics.json`, 120 jours conservés).
- Rapport hebdomadaire : un résumé posté dans le salon, le jour et l'heure de ton choix (onglet Infos, bas de page). Le bouton « Envoyer maintenant » permet de le tester.
