const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { embed } = require('../../utils/helpers');
const store = require('../../modules/music/store');
const source = require('../../modules/music/source');
const player = require('../../modules/music/player');
const { getConfig } = require('../../utils/store');
const { canManage } = require('../../utils/permissions');
const panel = require('../../modules/music/panel');

const data = new SlashCommandBuilder()
  .setName('music')
  .setDescription('🎵 Musique dans ton salon vocal')
  .setDMPermission(false)
  .addSubcommand(s => s.setName('play').setDescription('Jouer un titre (nom, lien YouTube ou SoundCloud, playlist)')
    .addStringOption(o => o.setName('titre').setDescription('Nom du titre ou lien').setRequired(true).setMaxLength(300)))
  .addSubcommand(s => s.setName('pause').setDescription('Mettre en pause'))
  .addSubcommand(s => s.setName('resume').setDescription('Reprendre la lecture'))
  .addSubcommand(s => s.setName('skip').setDescription('Passer au titre suivant'))
  .addSubcommand(s => s.setName('stop').setDescription('Arrêter, vider la file et quitter'))
  .addSubcommand(s => s.setName('queue').setDescription('Voir la file d\'attente'))
  .addSubcommand(s => s.setName('nowplaying').setDescription('Voir le titre en cours'))
  .addSubcommand(s => s.setName('volume').setDescription('Régler le volume')
    .addIntegerOption(o => o.setName('niveau').setDescription('1 à 100').setRequired(true).setMinValue(1).setMaxValue(100)))
  .addSubcommand(s => s.setName('loop').setDescription('Répéter')
    .addStringOption(o => o.setName('mode').setDescription('Mode').setRequired(true).addChoices(
      { name: 'Désactivé', value: 'off' }, { name: 'Le titre', value: 'track' }, { name: 'Toute la file', value: 'queue' })))
  .addSubcommand(s => s.setName('precedent').setDescription('Revenir au titre précédent'))
  .addSubcommand(s => s.setName('shuffle').setDescription('Mélanger la file'))
  .addSubcommand(s => s.setName('remove').setDescription('Retirer un titre de la file')
    .addIntegerOption(o => o.setName('position').setDescription('Position dans la file (voir /music queue)').setRequired(true).setMinValue(1)))
  .addSubcommand(s => s.setName('reglages').setDescription('[Admin] Rôle DJ, volume par défaut, taille de la file')
    .addRoleOption(o => o.setName('dj').setDescription('Rôle DJ : seul lui (et les admins) contrôle la musique'))
    .addBooleanOption(o => o.setName('sans_dj').setDescription('Retirer le rôle DJ (tout le monde contrôle)'))
    .addIntegerOption(o => o.setName('volume_defaut').setDescription('Volume au démarrage (1 à 100)').setMinValue(1).setMaxValue(100))
    .addIntegerOption(o => o.setName('file_max').setDescription('Titres maximum dans la file (1 à 500)').setMinValue(1).setMaxValue(500))
    .addIntegerOption(o => o.setName('quitter_vide').setDescription('Quitter après X minutes si seul (1 à 60)').setMinValue(1).setMaxValue(60))
    .addBooleanOption(o => o.setName('annonces').setDescription('Annoncer chaque nouveau titre dans le salon'))
    .addChannelOption(o => o.setName('salon_statut').setDescription('Salon du message de statut avec les boutons').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addBooleanOption(o => o.setName('sans_statut').setDescription('Retirer le message de statut')));

const reply = (i, text, extra = {}) => (i.deferred || i.replied) ? i.editReply({ content: text, ...extra }) : i.reply({ content: text, ephemeral: true, ...extra });
const isAdmin = m => m.permissions.has(PermissionFlagsBits.ManageGuild);

async function execute(interaction) {
  const sub = interaction.options.getSubcommand();
  const g = interaction.guild;
  const cfg = store.get(g.id);
  if (getConfig(g.id)?.modules?.music === false) return reply(interaction, 'Le module musique est désactivé sur ce serveur.');

  if (sub === 'reglages') {
    if (!canManage(interaction)) return reply(interaction, 'Réservé aux membres avec « Gérer le serveur » ou autorisés dans le panel.');
    const o = interaction.options, patch = {};
    if (o.getRole('dj')) patch.djRoleId = o.getRole('dj').id;
    if (o.getBoolean('sans_dj')) patch.djRoleId = null;
    if (o.getInteger('volume_defaut') !== null) patch.defaultVolume = o.getInteger('volume_defaut');
    if (o.getInteger('file_max') !== null) patch.maxQueue = o.getInteger('file_max');
    if (o.getInteger('quitter_vide') !== null) patch.leaveEmptyMinutes = o.getInteger('quitter_vide');
    if (o.getBoolean('annonces') !== null) patch.announce = o.getBoolean('annonces');
    if (o.getChannel('salon_statut')) patch.statusChannelId = o.getChannel('salon_statut').id;
    if (o.getBoolean('sans_statut')) patch.statusChannelId = null;
    const c = Object.keys(patch).length ? store.update(g.id, patch) : cfg;
    if ('statusChannelId' in patch && c.statusChannelId) panel.refresh(g, player.get(g.id)).catch(() => {});
    return interaction.reply({ ephemeral: true, embeds: [embed({ title: 'Réglages musique', color: 'info', fields: [
      { name: 'Rôle DJ', value: c.djRoleId ? `<@&${c.djRoleId}>` : 'aucun', inline: true },
      { name: 'Volume par défaut', value: `${c.defaultVolume} %`, inline: true },
      { name: 'File maximum', value: String(c.maxQueue), inline: true },
      { name: 'Quitter si seul', value: `${c.leaveEmptyMinutes} min`, inline: true },
      { name: 'Annonces', value: c.announce ? 'oui' : 'non', inline: true },
      { name: 'Salon du statut', value: c.statusChannelId ? `<#${c.statusChannelId}>` : 'aucun', inline: true },
    ] })] });
  }

  const voiceChannel = interaction.member.voice?.channel;
  const session = player.get(g.id);

  if (sub === 'queue' || sub === 'nowplaying') {
    const st = player.stateOf(g.id);
    if (!st.current) return reply(interaction, 'Rien n\'est en cours de lecture.');
    const lines = st.queue.slice(0, 10).map((t, i) => `${i + 1}. ${t.title} (${player.fmt(t.duration)})`).join('\n');
    return interaction.reply({ ephemeral: true, embeds: [embed({
      title: sub === 'queue' ? 'File d\'attente' : 'En cours',
      desc: `**${st.current.title}** (${player.fmt(st.current.duration)})${st.paused ? ' · en pause' : ''}\n\n${lines || 'File vide.'}${st.queueLength > 10 ? `\n… et ${st.queueLength - 10} autres` : ''}`,
      footer: `Volume ${st.volume} % · répétition : ${{ off: 'non', track: 'titre', queue: 'file' }[st.loop]}`, color: 'info' })] });
  }

  // Droits de contrôle
  const needsDj = cfg.djRoleId && !isAdmin(interaction.member) && !interaction.member.roles.cache.has(cfg.djRoleId);
  if (needsDj) return reply(interaction, `Seuls les membres avec le rôle <@&${cfg.djRoleId}> peuvent contrôler la musique.`, { allowedMentions: { parse: [] } });
  if (!voiceChannel) return reply(interaction, 'Rejoins d\'abord un salon vocal.');

  if (sub === 'play') {
    await interaction.deferReply();
    try {
      const tracks = await source.resolve(interaction.options.getString('titre'));
      const me = g.members.me;
      const perms = voiceChannel.permissionsFor(me);
      if (!perms?.has(PermissionFlagsBits.Connect) || !perms?.has(PermissionFlagsBits.Speak)) return interaction.editReply('Je n\'ai pas le droit de me connecter ou de parler dans ce salon.');
      const s = await player.ensure(g, voiceChannel, interaction.channel);
      const { added, dropped } = s.add(tracks, interaction.member.displayName);
      if (!added.length) return interaction.editReply('La file d\'attente est pleine.');
      const wasIdle = !s.current;
      if (wasIdle) await s.next();
      const first = added[0];
      return interaction.editReply({ content: added.length > 1 ? `**${added.length}** titres ajoutés${dropped ? ` (${dropped} ignorés : file pleine)` : ''}.` : `${wasIdle ? 'Lecture' : 'Ajouté à la file'} : **${first.title}** (${player.fmt(first.duration)})`, allowedMentions: { parse: [] } });
    } catch (e) { return interaction.editReply(`Impossible de lire : ${String(e.message).slice(0, 300)}`); }
  }

  if (!session) return reply(interaction, 'Rien n\'est en cours de lecture.');
  if (session.voiceChannelId !== voiceChannel.id) return reply(interaction, 'Tu dois être dans le même salon vocal que le bot.');

  switch (sub) {
    case 'pause': session.pause(); return reply(interaction, 'Pause.');
    case 'resume': session.resume(); return reply(interaction, 'Lecture reprise.');
    case 'skip': session.skip(); return reply(interaction, 'Titre suivant.');
    case 'precedent': return reply(interaction, session.previous() ? 'Titre précédent.' : 'Aucun titre précédent.');
    case 'stop': session.destroy(); return reply(interaction, 'Lecture arrêtée.');
    case 'volume': session.setVolume(interaction.options.getInteger('niveau')); return reply(interaction, `Volume : ${session.volume} %`);
    case 'loop': session.setLoop(interaction.options.getString('mode')); return reply(interaction, `Répétition : ${{ off: 'désactivée', track: 'le titre', queue: 'toute la file' }[session.loop]}`);
    case 'shuffle': session.shuffle(); return reply(interaction, 'File mélangée.');
    case 'remove': { const t = session.remove(interaction.options.getInteger('position')); return reply(interaction, t ? `Retiré : ${t.title}` : 'Position invalide.', { allowedMentions: { parse: [] } }); }
  }
}

module.exports = { data, execute };
