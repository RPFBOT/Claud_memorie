const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { getUser, saveUser, getLeaderboard } = require('../../utils/store');
const { embed, xpForLevel, progressBar } = require('../../utils/helpers');

const data = new SlashCommandBuilder()
  .setName('rank')
  .setDescription('⭐ Système XP')
  .addSubcommand(s => s.setName('show').setDescription('Voir ton rang ou celui d\'un membre')
    .addUserOption(o => o.setName('membre').setDescription('Membre (optionnel)')))
  .addSubcommand(s => s.setName('top').setDescription('Classement XP du serveur'))
  .addSubcommand(s => s.setName('setxp').setDescription('[Admin] Définir l\'XP d\'un membre')
    .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true))
    .addIntegerOption(o => o.setName('xp').setDescription('XP').setRequired(true).setMinValue(0))
    .addIntegerOption(o => o.setName('niveau').setDescription('Niveau').setRequired(true).setMinValue(0)));

async function execute(interaction) {
  if (!interaction.guild) return;
  const sub = interaction.options.getSubcommand();

  if (sub === 'show') {
    const target = interaction.options.getUser('membre') ?? interaction.user;
    const u      = getUser(interaction.guild.id, target.id);
    const needed = xpForLevel(u.level);
    const lb     = getLeaderboard(interaction.guild.id);
    const rank   = lb.findIndex(x => x.userId === target.id) + 1;

    await interaction.reply({
      embeds: [embed({
        title: `📊 ${target.username}`,
        thumb: target.displayAvatarURL(),
        fields: [
          { name: '🏅 Rang',      value: `#${rank || '?'}`,                      inline: true },
          { name: '⭐ Niveau',    value: String(u.level),                         inline: true },
          { name: '✉️ Messages',  value: String(u.messages),                      inline: true },
          { name: `📈 XP — ${u.xp} / ${needed}`,
            value: `\`${progressBar(u.xp, needed)}\` ${Math.round(u.xp / needed * 100)}%` },
        ],
        color: 'info',
      })],
    });
  }

  if (sub === 'top') {
    const lb = getLeaderboard(interaction.guild.id).slice(0, 10);
    if (!lb.length) return interaction.reply({ embeds: [embed({ desc: 'Aucun membre dans le classement.', color: 'warning' })], ephemeral: true });

    const medals = ['🥇','🥈','🥉'];
    const lines  = await Promise.all(lb.map(async (u, i) => {
      const member = await interaction.guild.members.fetch(u.userId).catch(() => null);
      const name   = member?.user.username ?? 'Inconnu';
      return `${medals[i] ?? `**#${i+1}**`} **${name}** — Niv. ${u.level} (${u.xp} XP)`;
    }));

    await interaction.reply({
      embeds: [embed({
        title: '🏆 Classement XP',
        desc:  lines.join('\n'),
        color: 'info',
        footer: `${lb.length} membres`,
        timestamp: true,
      })],
    });
  }

  if (sub === 'setxp') {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator))
      return interaction.reply({ embeds: [embed({ desc: '❌ Admin uniquement.', color: 'error' })], ephemeral: true });

    const target = interaction.options.getUser('membre', true);
    const xp     = interaction.options.getInteger('xp', true);
    const level  = interaction.options.getInteger('niveau', true);
    const u      = getUser(interaction.guild.id, target.id);
    u.xp = xp; u.level = level;
    saveUser(u);
    await interaction.reply({ embeds: [embed({ desc: `✅ **${target.username}** → Niveau ${level}, ${xp} XP`, color: 'success' })], ephemeral: true });
  }
}

module.exports = { data, execute };
