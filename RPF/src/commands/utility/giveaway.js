const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { createGiveaway, endGiveaway } = require('../../modules/giveaway/handler');
const { getGiveaways, saveGiveaway }  = require('../../utils/store');
const { embed } = require('../../utils/helpers');
const ms = require('ms');

const data = new SlashCommandBuilder()
  .setName('giveaway')
  .setDescription('🎉 Giveaways')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand(s => s.setName('create').setDescription('Créer un giveaway')
    .addStringOption(o => o.setName('lot').setDescription('Prix à gagner').setRequired(true))
    .addStringOption(o => o.setName('durée').setDescription('Durée (ex: 1h, 1d, 7d)').setRequired(true))
    .addIntegerOption(o => o.setName('gagnants').setDescription('Nombre de gagnants').setRequired(true).setMinValue(1).setMaxValue(20))
    .addChannelOption(o => o.setName('salon').setDescription('Salon (défaut: salon actuel)'))
    .addRoleOption(o => o.setName('rôle').setDescription('Rôle requis pour participer')))
  .addSubcommand(s => s.setName('end').setDescription('Terminer un giveaway immédiatement')
    .addStringOption(o => o.setName('id').setDescription('ID du giveaway').setRequired(true)))
  .addSubcommand(s => s.setName('reroll').setDescription('Retirer de nouveaux gagnants')
    .addStringOption(o => o.setName('id').setDescription('ID du giveaway').setRequired(true)))
  .addSubcommand(s => s.setName('list').setDescription('Lister les giveaways actifs'));

async function execute(interaction) {
  if (!interaction.guild) return;
  const sub = interaction.options.getSubcommand();

  if (sub === 'create') {
    const lot      = interaction.options.getString('lot', true);
    const durStr   = interaction.options.getString('durée', true);
    const winners  = interaction.options.getInteger('gagnants', true);
    const channel  = interaction.options.getChannel('salon') ?? interaction.channel;
    const role     = interaction.options.getRole('rôle');
    const durMs    = ms(durStr);

    if (!durMs) return interaction.reply({ embeds: [embed({ desc: '❌ Durée invalide. Exemples: `10m` `1h` `7d`', color: 'error' })], ephemeral: true });

    await interaction.deferReply({ ephemeral: true });
    const g = await createGiveaway(channel, interaction.guild.id, {
      prize: lot, winners, durationMs: durMs,
      hostId: interaction.user.id,
      requiredRole: role?.id,
    });
    await interaction.editReply({ embeds: [embed({ desc: `✅ Giveaway créé dans ${channel} ! ID: \`${g.id}\``, color: 'success' })] });
  }

  else if (sub === 'end') {
    const id = interaction.options.getString('id', true);
    const g  = getGiveaways(interaction.guild.id).find(x => x.id === id);
    if (!g)  return interaction.reply({ embeds: [embed({ desc: '❌ Giveaway introuvable.', color: 'error' })], ephemeral: true });
    await interaction.deferReply({ ephemeral: true });
    await endGiveaway(g, interaction.client);
    await interaction.editReply({ embeds: [embed({ desc: '✅ Giveaway terminé !', color: 'success' })] });
  }

  else if (sub === 'reroll') {
    const id = interaction.options.getString('id', true);
    const g  = getGiveaways(interaction.guild.id).find(x => x.id === id && x.ended);
    if (!g)  return interaction.reply({ embeds: [embed({ desc: '❌ Giveaway introuvable ou pas encore terminé.', color: 'error' })], ephemeral: true });
    g.ended = false;
    saveGiveaway(interaction.guild.id, g);
    await interaction.deferReply({ ephemeral: true });
    await endGiveaway(g, interaction.client);
    await interaction.editReply({ embeds: [embed({ desc: '✅ Nouveau tirage effectué !', color: 'success' })] });
  }

  else if (sub === 'list') {
    const active = getGiveaways(interaction.guild.id).filter(x => !x.ended);
    if (!active.length) return interaction.reply({ embeds: [embed({ desc: 'Aucun giveaway en cours.', color: 'warning' })], ephemeral: true });
    const lines = active.map(g => `• **${g.prize}** — ID: \`${g.id}\` — Fin: <t:${Math.floor(g.endsAt/1000)}:R> — 👥 ${g.participants.length}`);
    await interaction.reply({ embeds: [embed({ title: '🎉 Giveaways en cours', desc: lines.join('\n'), color: 'info' })], ephemeral: true });
  }
}

module.exports = { data, execute };
