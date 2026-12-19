const { getUser, saveUser } = require('../../utils/store');
const { addXp, xpForLevel, progressBar, fmt, embed } = require('../../utils/helpers');

const cooldowns = new Map();

async function handleXp(message, cfg, client) {
  const key = `${message.guild.id}_${message.author.id}`;
  const now = Date.now();
  if (now - (cooldowns.get(key) ?? 0) < cfg.leveling.cooldown * 1000) return;
  cooldowns.set(key, now);

  const user = getUser(message.guild.id, message.author.id);
  const gain = Math.floor(cfg.leveling.xpPerMessage * (0.8 + Math.random() * 0.4));
  const oldLvl = user.level;

  user.xp += gain;
  user.messages++;
  user.lastXp = now;

  // Level up check
  while (user.xp >= xpForLevel(user.level)) {
    user.xp -= xpForLevel(user.level);
    user.level++;
  }

  saveUser(user);

  if (user.level > oldLvl) {
    // Role rewards
    for (const rr of cfg.leveling.roleRewards) {
      if (rr.level === user.level) {
        await message.member.roles.add(rr.roleId).catch(() => {});
      }
    }

    // Level up message
    const channelId = cfg.leveling.levelUpChannel ?? message.channel.id;
    const ch = message.guild.channels.cache.get(channelId);
    if (ch) {
      const text = fmt(cfg.leveling.levelUpMessage, {
        user:  `<@${message.author.id}>`,
        level: user.level,
        xp:    user.xp,
      });
      await ch.send({ embeds: [embed({ desc: text, color: 'success' })] }).catch(() => {});
    }
  }
}

module.exports = { handleXp };
