const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { getUser, saveUser } = require('../../utils/store');
const { embed, log } = require('../../utils/helpers');
const ms = require('ms');

const data = new SlashCommandBuilder()
  .setName('mod')
  .setDescription('🔨 Modération')
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
  .addSubcommand(s => s.setName('ban').setDescription('Bannir un membre')
    .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true))
    .addStringOption(o => o.setName('raison').setDescription('Raison'))
    .addIntegerOption(o => o.setName('jours').setDescription('Jours de messages à supprimer (0-7)').setMinValue(0).setMaxValue(7)))
  .addSubcommand(s => s.setName('kick').setDescription('Expulser un membre')
    .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true))
    .addStringOption(o => o.setName('raison').setDescription('Raison')))
  .addSubcommand(s => s.setName('mute').setDescription('Mettre en sourdine')
    .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true))
    .addStringOption(o => o.setName('durée').setDescription('Durée ex: 10m 1h 1d').setRequired(true))
    .addStringOption(o => o.setName('raison').setDescription('Raison')))
  .addSubcommand(s => s.setName('unmute').setDescription('Enlever la sourdine')
    .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true)))
  .addSubcommand(s => s.setName('warn').setDescription('Avertir un membre')
    .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true))
    .addStringOption(o => o.setName('raison').setDescription('Raison').setRequired(true)))
  .addSubcommand(s => s.setName('warnings').setDescription('Voir les avertissements')
    .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true)))
  .addSubcommand(s => s.setName('clearwarn').setDescription('Effacer les avertissements')
    .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true)))
  .addSubcommand(s => s.setName('clear').setDescription('Supprimer des messages')
    .addIntegerOption(o => o.setName('nombre').setDescription('Nombre (1-1000)').setRequired(true).setMinValue(1).setMaxValue(1000)));

async function execute(interaction) {
  if (!interaction.guild) return;
  const sub    = interaction.options.getSubcommand();
  const target = interaction.options.getMember('membre');
  const raison = interaction.options.getString('raison') ?? 'Aucune raison';
  const reply  = (e) => interaction.reply({ embeds: [e], ephemeral: true });

  if (sub === 'ban') {
    if (!target) return reply(embed({ desc: '❌ Membre introuvable.', color: 'error' }));
    const jours = interaction.options.getInteger('jours') ?? 0;
    await target.ban({ reason: raison, deleteMessageSeconds: jours * 86400 });
    require('../../modules/analytics/store').inc(interaction.guild.id, 'ban');
    await reply(embed({ title: '🔨 Banni', desc: `**${target.user.tag}** banni.\nRaison: ${raison}`, color: 'error' }));
    await log(interaction.guild, 'ban', embed({ title: '🔨 Ban', desc: `**${target.user.tag}** banni par ${interaction.user.tag}\nRaison: ${raison}`, color: 'error', timestamp: true }));
  }

  else if (sub === 'kick') {
    if (!target) return reply(embed({ desc: '❌ Membre introuvable.', color: 'error' }));
    await target.kick(raison);
    require('../../modules/analytics/store').inc(interaction.guild.id, 'kick');
    await reply(embed({ title: '👢 Expulsé', desc: `**${target.user.tag}** expulsé.\nRaison: ${raison}`, color: 'warning' }));
    await log(interaction.guild, 'kick', embed({ title: '👢 Kick', desc: `**${target.user.tag}** expulsé par ${interaction.user.tag}`, color: 'warning', timestamp: true }));
  }

  else if (sub === 'mute') {
    if (!target) return reply(embed({ desc: '❌ Membre introuvable.', color: 'error' }));
    const dur = ms(interaction.options.getString('durée', true));
    if (!dur) return reply(embed({ desc: '❌ Durée invalide (ex: 10m, 1h, 1d)', color: 'error' }));
    await target.timeout(dur, raison);
    require('../../modules/analytics/store').inc(interaction.guild.id, 'mute');
    await reply(embed({ title: '🔇 Sourdine', desc: `**${target.user.tag}** mis en sourdine.\nDurée: ${interaction.options.getString('durée')} | Raison: ${raison}`, color: 'warning' }));
  }

  else if (sub === 'unmute') {
    if (!target) return reply(embed({ desc: '❌ Membre introuvable.', color: 'error' }));
    await target.timeout(null);
    await reply(embed({ title: '🔊 Sourdine levée', desc: `**${target.user.tag}** peut de nouveau parler.`, color: 'success' }));
  }

  else if (sub === 'warn') {
    if (!target) return reply(embed({ desc: '❌ Membre introuvable.', color: 'error' }));
    const u = getUser(interaction.guild.id, target.id);
    u.warnings = u.warnings ?? [];
    u.warnings.push({ reason: raison, by: interaction.user.id, at: Date.now() });
    saveUser(u);
    await reply(embed({ title: '⚠️ Avertissement', desc: `**${target.user.tag}** a reçu un warn (#${u.warnings.length}).\nRaison: ${raison}`, color: 'warning' }));
    await target.user.send(`⚠️ Tu as reçu un avertissement sur **${interaction.guild.name}** : ${raison}`).catch(() => {});
    await log(interaction.guild, 'warn', embed({ title: '⚠️ Warn', desc: `**${target.user.tag}** averti par ${interaction.user.tag}\nRaison: ${raison}`, color: 'warning', timestamp: true }));
  }

  else if (sub === 'warnings') {
    if (!target) return reply(embed({ desc: '❌ Membre introuvable.', color: 'error' }));
    const u = getUser(interaction.guild.id, target.id);
    if (!u.warnings?.length) return reply(embed({ desc: `**${target.user.tag}** n'a aucun avertissement.`, color: 'success' }));
    const list = u.warnings.map((w, i) => `**#${i+1}** ${w.reason} — <t:${Math.floor(w.at/1000)}:R>`).join('\n');
    await reply(embed({ title: `⚠️ Avertissements — ${target.user.tag}`, desc: list, color: 'warning' }));
  }

  else if (sub === 'clearwarn') {
    if (!target) return reply(embed({ desc: '❌ Membre introuvable.', color: 'error' }));
    const u = getUser(interaction.guild.id, target.id);
    u.warnings = [];
    saveUser(u);
    await reply(embed({ desc: `✅ Avertissements de **${target.user.tag}** effacés.`, color: 'success' }));
  }

  else if (sub === 'clear') {
    const nb = interaction.options.getInteger('nombre', true);
    await interaction.deferReply({ ephemeral: true });
    const deleted = await interaction.channel.bulkDelete(nb, true).catch(() => null);
    await interaction.editReply({ embeds: [embed({ desc: `✅ ${deleted?.size ?? 0} messages supprimés.`, color: 'success' })] });
  }
}

module.exports = { data, execute };
