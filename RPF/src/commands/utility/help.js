const { SlashCommandBuilder } = require('discord.js');
const { embed } = require('../../utils/helpers');

const CMDS = {
  '⚙️ Admin': [
    '`/setup`              → Crée salons, catégories et rôles automatiquement',
    '`/config info`        → Voir la config actuelle',
    '`/config module`      → Activer ou désactiver un module',
    '`/config welcome`     → Messages de bienvenue (salon, message, autorole)',
    '`/config logs`        → Salon de logs',
    '`/config leveling`    → Système XP (salon, cooldown)',
    '`/config automod`     → Automod (action, spam, mots bannis)',
    '`/config tickets`     → Panel de tickets (salon, logs)',
    '`/perm give`          → Autoriser un membre ou un rôle sur une commande',
    '`/perm remove`        → Retirer cette autorisation',
    '`/perm list`          → Voir qui a accès à une commande',
  ],
  '🔨 Modération': [
    '`/mod ban`            → Bannir un membre',
    '`/mod kick`           → Expulser un membre',
    '`/mod mute`           → Mettre en sourdine (timeout)',
    '`/mod unmute`         → Lever la sourdine',
    '`/mod warn`           → Avertir un membre',
    '`/mod warnings`       → Voir les avertissements',
    '`/mod clearwarn`      → Effacer les avertissements',
    '`/mod clear`          → Supprimer des messages',
  ],
  '🎫 Ticket': [
    '`!mv`                 → Déplacer le ticket',
    '`!rename`             → Renommer le ticket',
    '`!close`              → Fermer le ticket',
  ],
  '📡 Streams': [
    '`/stream ajouter`     → Suivre une chaîne YouTube, Twitch ou Kick',
    '`/stream retirer`     → Ne plus suivre une chaîne',
    '`/stream liste`       → Voir les chaînes suivies',
    '`/stream defaut`      → Salon et rôle à mentionner par défaut',
    '`/stream test`        → Envoyer une alerte de test',
  ],
  '🎭 Rôles réaction': [
    '`/reactionrole create` → Créer un panel de rôles',
    '`/reactionrole add`    → Ajouter un rôle (emoji) au panel',
    '`/reactionrole remove` → Retirer un rôle du panel',
    '`/reactionrole delete` → Supprimer un panel',
    '`/reactionrole list`   → Lister les panels',
  ],
  '📅 Calendrier': [
    '`/anniversaire set`      → Ajouter un anniversaire',
    '`/anniversaire retirer`  → Retirer un anniversaire',
    '`/anniversaire voir`     → Voir l\'anniversaire d\'un membre',
    '`/anniversaire liste`    → Lister les anniversaires',
    '`/calendrier salon`      → Afficher le calendrier dans un salon',
    '`/calendrier ajouter`    → Ajouter un événement',
    '`/calendrier retirer`    → Retirer un événement',
    '`/calendrier liste`      → Lister les événements',
    '`/calendrier info`       → Détail d\'un événement',
    '`/calendrier alertes`    → Salon des alertes d\'événements',
  ],
  '⭐ Leveling': [
    '`/rank show`          → Ton rang XP (ou celui d\'un membre)',
    '`/rank top`           → Classement XP du serveur',
    '`/rank setxp`         → [Admin] Définir l\'XP d\'un membre',
  ],
  '🎉 Giveaway': [
    '`/giveaway create`    → Créer un giveaway',
    '`/giveaway end`       → Terminer un giveaway maintenant',
    '`/giveaway reroll`    → Nouveau tirage au sort',
    '`/giveaway list`      → Lister les giveaways actifs',
  ],
  '📊 Sondages & Info': [
    '`/poll`               → Créer un sondage interactif',
    '`/info server`        → Informations sur le serveur',
    '`/info user`          → Informations sur un membre',
    '`/info avatar`        → Voir l\'avatar d\'un membre',
  ],
  '🎮 Fun': [
    '`/ping`               → Ping un membre ou un rôle plusieurs fois',
    '`/fun 8ball`          → Boule magique',
    '`/fun dice`           → Lancer un dé',
    '`/fun coinflip`       → Pile ou face',
    '`/fun rps`            → Pierre Feuille Ciseaux',
  ],
  '💥 Split': [
    '`/split run`          → Répartir les membres en vocal selon un preset',
    '`/split unsplit`      → Ramener tout le monde dans un salon',
    '`/split preset`       → Gérer les presets (create, delete, use, list, rename, duplicate)',
    '`/split voc`          → Gérer les salons vocaux du split (add, remove, list)',
    '`/split assign`       → Assigner un membre à un salon (set, remove, list, clear)',
  ],
  '🛡️ Anti-raid': [
    '`/antiraid statut`    → Voir les réglages et les derniers incidents',
    '`/antiraid activer`   → Activer ou désactiver la surveillance',
    '`/antiraid reglages`  → Seuil d\'arrivées, fenêtre, âge du compte, réaction',
    '`/antiraid logs`      → Salon des alertes et rôle à mentionner',
    '`/antiraid test`      → Envoyer une alerte de test',
  ],
  '🎵 Musique': [
    '`/music play`         → Jouer un titre (nom, lien YouTube ou SoundCloud, playlist)',
    '`/music pause`        → Mettre en pause (`/music resume` pour reprendre)',
    '`/music skip`         → Passer au titre suivant',
    '`/music precedent`    → Revenir au titre précédent',
    '`/music stop`         → Arrêter, vider la file et quitter',
    '`/music queue`        → Voir la file d\'attente',
    '`/music nowplaying`   → Voir le titre en cours',
    '`/music volume`       → Régler le volume (1 à 100)',
    '`/music loop`         → Répéter le titre ou la file',
    '`/music shuffle`      → Mélanger la file',
    '`/music remove`       → Retirer un titre de la file',
    '`/music reglages`     → [Admin] Rôle DJ, volume, file, salon du message de statut',
  ],
  '🔊 Vocaux temporaires': [
    '`/vocal nom`          → Renommer ton vocal temporaire',
    '`/vocal limite`       → Limiter le nombre de membres',
    '`/vocal verrouiller`  → Fermer ton vocal aux autres (`/vocal deverrouiller` pour rouvrir)',
    '`/vocal config`       → [Admin] statut, activer, hub, categorie, modele, limitedefaut',
    '*Les réponses du bot sont toujours privées. Les droits par commande ou sous-commande se règlent dans Permissions sur le site.*',
  ],
};

const data = new SlashCommandBuilder()
  .setName('help')
  .setDescription('📖 Liste toutes les commandes')
  .addStringOption(o => o.setName('categorie').setDescription('Catégorie').addChoices(
    { name: '⚙️ Admin',       value: 'admin' },
    { name: '🔨 Modération',  value: 'mod'   },
    { name: '🎫 Ticket',      value: 'ticket'   },
    { name: '📡 Streams',      value: 'stream'   },
    { name: '🎭 Rôles réaction', value: 'rr'   },
    { name: '📅 Calendrier',      value: 'calen'   },
    { name: '⭐ Leveling',    value: 'xp'    },
    { name: '🎉 Giveaway',    value: 'gw'    },
    { name: '📊 Sondages',    value: 'polls' },
    { name: '🎮 Fun',         value: 'fun'   },
    { name: '💥 Split',         value: 'split'   },
    { name: '🛡️ Anti-raid',     value: 'antiraid' },
    { name: '🎵 Musique',       value: 'music'   },
    { name: '🔊 Vocaux temporaires', value: 'vocal' },
  ));

async function execute(interaction) {
  const cat = interaction.options.getString('categorie');

  if (!cat) {
    const fields = Object.entries(CMDS).map(([name, lines]) => ({
      name, value: lines.slice(0, 3).join('\n') + (lines.length > 3 ? `\n*…et ${lines.length - 3} autres*` : ''),
    }));
    return interaction.reply({
      embeds: [embed({
        title: '📖 Aide — Commandes disponibles',
        desc: 'Utilise `/help categorie` pour voir le détail d\'une catégorie.',
        fields,
        color: 'info',
        footer: 'Bot Discord tout-en-un',
      })],
      ephemeral: true,
    });
  }

  const MAP = { admin: '⚙️ Admin', mod: '🔨 Modération', ticket: '🎫 Ticket', stream: '📡 Streams', rr: '🎭 Rôles réaction', calen: '📅 Calendrier' , xp: '⭐ Leveling', gw: '🎉 Giveaway', polls: '📊 Sondages & Info', fun: '🎮 Fun', split: '💥 Split', antiraid: '🛡️ Anti-raid', music: '🎵 Musique', vocal: '🔊 Vocaux temporaires' };
  const key = MAP[cat];
  await interaction.reply({
    embeds: [embed({
      title: `📖 Aide — ${key}`,
      desc: CMDS[key].join('\n'),
      color: 'info',
    })],
    ephemeral: true,
  });
}

module.exports = { data, execute };
