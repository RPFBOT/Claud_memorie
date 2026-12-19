const { SlashCommandBuilder } = require('discord.js');
const { getUser } = require('../../utils/store');
const { embed }   = require('../../utils/helpers');

const data = new SlashCommandBuilder()
  .setName('info')
  .setDescription('ℹ️ Informations')
  .addSubcommand(s => s.setName('server').setDescription('Infos sur le serveur'))
  .addSubcommand(s => s.setName('user').setDescription('Infos sur un membre')
    .addUserOption(o => o.setName('membre').setDescription('Membre (optionnel)')))
  .addSubcommand(s => s.setName('avatar').setDescription('Voir l\'avatar d\'un membre')
    .addUserOption(o => o.setName('membre').setDescription('Membre (optionnel)')));

async function execute(interaction) {
  if (!interaction.guild) return;
  const sub = interaction.options.getSubcommand();

  if (sub === 'server') {
    const g     = interaction.guild;
    const owner = await g.fetchOwner();
    await interaction.reply({
      embeds: [embed({
        title: `📊 ${g.name}`,
        thumb: g.iconURL(),
        fields: [
          { name: '👑 Propriétaire', value: owner.user.tag,                                                    inline: true },
          { name: '📅 Créé le',      value: `<t:${Math.floor(g.createdTimestamp/1000)}:D>`,                   inline: true },
          { name: '👥 Membres',      value: String(g.memberCount),                                             inline: true },
          { name: '💬 Salons texte', value: String(g.channels.cache.filter(c => c.isTextBased()).size),        inline: true },
          { name: '🔊 Salons vocal', value: String(g.channels.cache.filter(c => c.isVoiceBased()).size),       inline: true },
          { name: '🎭 Rôles',        value: String(g.roles.cache.size),                                        inline: true },
          { name: '😀 Emojis',       value: String(g.emojis.cache.size),                                       inline: true },
          { name: '🚀 Boosts',       value: `Niveau ${g.premiumTier} (${g.premiumSubscriptionCount} boosts)`,  inline: true },
          { name: '🆔 ID',           value: g.id,                                                              inline: true },
        ],
        color: 'info',
        timestamp: true,
      })],
    });
  }

  else if (sub === 'user') {
    const target = interaction.options.getMember('membre') ?? interaction.member;
    const u      = getUser(interaction.guild.id, target.id);
    const roles  = target.roles.cache
      .filter(r => r.id !== interaction.guild.roles.everyone.id)
      .map(r => `<@&${r.id}>`).slice(0, 5).join(', ') || 'Aucun';

    await interaction.reply({
      embeds: [embed({
        title: `👤 ${target.user.tag}`,
        thumb: target.user.displayAvatarURL(),
        fields: [
          { name: '🆔 ID',           value: target.id,                                                          inline: true },
          { name: '📅 Compte créé',  value: `<t:${Math.floor(target.user.createdTimestamp/1000)}:R>`,           inline: true },
          { name: '📥 A rejoint',    value: `<t:${Math.floor((target.joinedTimestamp ?? 0)/1000)}:R>`,          inline: true },
          { name: '⭐ Niveau',       value: String(u.level),                                                    inline: true },
          { name: '📈 XP',           value: String(u.xp),                                                      inline: true },
          { name: '⚠️ Warns',        value: String(u.warnings?.length ?? 0),                                   inline: true },
          { name: '🎭 Rôles',        value: roles },
        ],
        color: 'info',
      })],
    });
  }

  else if (sub === 'avatar') {
    const target = interaction.options.getUser('membre') ?? interaction.user;
    await interaction.reply({
      embeds: [embed({
        title: `🖼️ Avatar de ${target.username}`,
        color: 'info',
      }).setImage(target.displayAvatarURL({ size: 512 }))],
    });
  }
}

module.exports = { data, execute };
