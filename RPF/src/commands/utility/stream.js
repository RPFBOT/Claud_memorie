const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { embed } = require('../../utils/helpers');
const store = require('../../modules/streams/store');
const { providers } = require('../../modules/streams/providers');
const { send, LABELS } = require('../../modules/streams/notifier');

const PLATFORMS = [{ name: 'YouTube', value: 'youtube' }, { name: 'Twitch', value: 'twitch' }, { name: 'Kick', value: 'kick' }];

const data = new SlashCommandBuilder()
  .setName('stream')
  .setDescription('📡 Alertes de stream et de vidéos (YouTube, Twitch, Kick)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .setDMPermission(false)
  .addSubcommand(s => s.setName('ajouter').setDescription('Suivre une chaîne')
    .addStringOption(o => o.setName('plateforme').setDescription('Plateforme').setRequired(true).addChoices(...PLATFORMS))
    .addStringOption(o => o.setName('chaine').setDescription('Nom, @pseudo ou lien de la chaîne').setRequired(true).setMaxLength(200))
    .addChannelOption(o => o.setName('salon').setDescription('Salon des alertes (sinon le salon par défaut)'))
    .addRoleOption(o => o.setName('role').setDescription('Rôle à mentionner (sinon le rôle par défaut)'))
    .addStringOption(o => o.setName('message').setDescription('Message perso : {role} {streamer} {platform} {title} {game} {url}').setMaxLength(500)))
  .addSubcommand(s => s.setName('retirer').setDescription('Ne plus suivre une chaîne')
    .addStringOption(o => o.setName('chaine').setDescription('Nom ou identifiant (voir /stream liste)').setRequired(true)))
  .addSubcommand(s => s.setName('liste').setDescription('Chaînes suivies sur ce serveur'))
  .addSubcommand(s => s.setName('defaut').setDescription('Salon et rôle par défaut des alertes')
    .addChannelOption(o => o.setName('salon').setDescription('Salon par défaut').setRequired(true))
    .addRoleOption(o => o.setName('role').setDescription('Rôle par défaut (vide = aucune mention)')))
  .addSubcommand(s => s.setName('test').setDescription('Envoyer une alerte de test')
    .addStringOption(o => o.setName('chaine').setDescription('Nom ou identifiant').setRequired(true)));

async function execute(interaction) {
  const guild = interaction.guild;
  if (!guild) return;
  const sub = interaction.options.getSubcommand();
  const reply = (desc, color = 'info', extra = {}) => interaction.editReply({ embeds: [embed({ desc, color, ...extra })] });
  await interaction.deferReply({ ephemeral: true });

  if (sub === 'ajouter') {
    const platform = interaction.options.getString('plateforme', true);
    const provider = providers[platform];
    if (!provider.available()) return reply(`❌ ${LABELS[platform]} n'est pas activé sur ce bot (clés API manquantes dans le .env).`, 'error');
    const salon = interaction.options.getChannel('salon');
    const role = interaction.options.getRole('role');
    if (salon && !salon.isTextBased()) return reply('❌ Choisis un salon textuel.', 'error');
    try {
      const r = await provider.resolve(interaction.options.getString('chaine', true));
      let seenVideos = [];
      if (platform === 'youtube') {
        const c = await provider.check({ externalId: r.externalId, notifyLive: false }).catch(() => ({ videos: [] }));
        seenVideos = (c.videos || []).map(v => v.id); // les vidéos existantes ne seront pas annoncées
      }
      const entry = store.addEntry(guild.id, {
        platform, ...r, channelId: salon?.id || null,
        roleId: role ? (role.id === guild.id ? 'everyone' : role.id) : null,
        message: interaction.options.getString('message') || '', seenVideos,
      });
      const g = store.getGuild(guild.id);
      const warn = (entry.channelId || g.channelId) ? '' : '\n⚠️ Aucun salon défini : utilise `/stream defaut` ou le dashboard.';
      return reply(`✅ **${entry.name}** (${LABELS[platform]}) ajoutée. Identifiant : \`${entry.id}\`${warn}`, 'success');
    } catch (err) { return reply(`❌ ${err.message}`, 'error'); }
  }

  if (sub === 'retirer') {
    const e = store.findEntry(guild.id, interaction.options.getString('chaine', true));
    if (!e) return reply('❌ Chaîne introuvable. Utilise `/stream liste`.', 'error');
    store.removeEntry(guild.id, e.id);
    return reply(`✅ **${e.name}** (${LABELS[e.platform]}) retirée.`, 'success');
  }

  if (sub === 'liste') {
    const g = store.getGuild(guild.id);
    const list = Object.values(g.entries);
    if (!list.length) return reply('Aucune chaîne suivie. Ajoute-en avec `/stream ajouter`.', 'warning');
    const lines = list.map(e => `**${e.name}** · ${LABELS[e.platform]} · \`${e.id}\` · ${e.isLive ? '🔴 en direct' : 'hors ligne'}${e.channelId ? ` · <#${e.channelId}>` : ''}`);
    const def = `Salon par défaut : ${g.channelId ? `<#${g.channelId}>` : 'aucun'} · Rôle par défaut : ${g.roleId ? (g.roleId === 'everyone' || g.roleId === 'here' ? `@${g.roleId}` : `<@&${g.roleId}>`) : 'aucun'}`;
    return reply(lines.join('\n') + '\n\n' + def, 'info', { title: '📡 Chaînes suivies' });
  }

  if (sub === 'defaut') {
    const salon = interaction.options.getChannel('salon', true);
    if (!salon.isTextBased()) return reply('❌ Choisis un salon textuel.', 'error');
    const role = interaction.options.getRole('role');
    store.setDefaults(guild.id, { channelId: salon.id, roleId: role ? (role.id === guild.id ? 'everyone' : role.id) : null });
    return reply(`✅ Alertes envoyées dans ${salon}${role ? ` avec ${role.id === guild.id ? '@everyone' : role}` : ' sans mention'}.`, 'success');
  }

  if (sub === 'test') {
    const e = store.findEntry(guild.id, interaction.options.getString('chaine', true));
    if (!e) return reply('❌ Chaîne introuvable. Utilise `/stream liste`.', 'error');
    try {
      await send(guild, e, store.getGuild(guild.id), 'live', { title: 'Alerte de test', url: e.url, game: 'Test' });
      return reply('✅ Alerte de test envoyée.', 'success');
    } catch (err) { return reply(`❌ ${err.message}`, 'error'); }
  }
}

module.exports = { data, execute };
