const { getConfig }   = require('../utils/store');
const { embed, fmt, log } = require('../utils/helpers');
const { syncServerTagRole } = require('../utils/serverTag');

module.exports = {
  name: 'guildMemberAdd',
  async execute(member, client) {
    require('../modules/analytics/store').inc(member.guild.id, 'j');
    require('../modules/antiraid/detector').onJoin(member).catch(err => console.error('[Anti-raid]', err.message));
    const cfg = getConfig(member.guild.id);

    // Autorole
    if (cfg.welcome.autorole) {
      await member.roles.add(cfg.welcome.autorole).catch(() => {});
    }

    // Server Tag (au cas où déjà activé avant le join)
    await syncServerTagRole(member, client).catch(() => {});

    // Message de bienvenue
    if (cfg.modules.welcome && cfg.welcome.channel) {
      const ch = member.guild.channels.cache.get(cfg.welcome.channel);
      if (ch) {
        const msg = fmt(cfg.welcome.message, {
          user:   `<@${member.id}>`,
          username: member.user.username,
          server: member.guild.name,
          count:  member.guild.memberCount,
        });
        await ch.send({
          embeds: [embed({
            title: `Un nouveau membre !`,
            desc:  msg,
            color: 'success',
            thumb: member.user.displayAvatarURL(),
            timestamp: true,
          })],
        }).catch(() => {});
      }
    }

    // DM
    if (cfg.welcome.dmMessage) {
      const dm = fmt(cfg.welcome.dmMessage, { user: member.user.username, server: member.guild.name });
      await member.user.send(dm).catch(() => {});
    }

    // Log
    await log(member.guild, 'memberJoin', embed({
      title: '📥 Nouveau membre',
      desc: `${member.user.tag} a rejoint le serveur`,
      color: 'success',
      fields: [
        { name: 'Compte créé', value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true },
        { name: 'Membres', value: String(member.guild.memberCount), inline: true },
      ],
      timestamp: true,
    }));
  },
};
