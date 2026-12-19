const { PermissionFlagsBits } = require('discord.js');
const { getUser, saveUser }   = require('../../utils/store');
const { embed, log }          = require('../../utils/helpers');

const spamMap = new Map(); // userId -> timestamps[]

async function handleAutomod(message, cfg) {
  if (!message.guild || !message.member) return false;
  if (message.member.permissions.has(PermissionFlagsBits.ManageMessages)) return false;

  const a = cfg.automod;

  // ── Anti-spam ───────────────────────────────────────────────────────────────
  if (a.antiSpam) {
    const key = `${message.guild.id}_${message.author.id}`;
    const now = Date.now();
    const times = (spamMap.get(key) ?? []).filter(t => now - t < 5000);
    times.push(now);
    spamMap.set(key, times);

    if (times.length >= a.spamThreshold) {
      await message.delete().catch(() => {});
      await punish(message, 'spam excessif', a);
      return true;
    }
  }

// ── Anti-links (seulement si spam) ────────────────────────────────────────
const linkSpamCache = new Map(); // userId -> [timestamps]

if (a.antiLinks) {
  const urls = message.content.match(/https?:\/\/[^\s]+/gi) ?? [];
  const hasIllegal = urls.some(u => !a.whitelistedDomains.some(d => u.includes(d)));

  if (hasIllegal) {
    const now = Date.now();
    const windowMs = a.linkSpamWindowMs ?? 5000; // fenêtre de détection
    const threshold = a.linkSpamThreshold ?? 3;   // nb de liens pour être considéré spam

    const timestamps = (linkSpamCache.get(message.author.id) ?? [])
      .filter(t => now - t < windowMs);
    timestamps.push(now);
    linkSpamCache.set(message.author.id, timestamps);

    if (timestamps.length >= threshold) {
      await message.delete().catch(() => {});
      await punish(message, 'spam de liens non autorisés', a);
      linkSpamCache.delete(message.author.id); // reset après sanction
      return true;
    }
  }
}

  // ── Anti-caps ───────────────────────────────────────────────────────────────
  if (a.antiCaps && message.content.length > 10) {
    const letters = message.content.replace(/[^a-zA-Z]/g, '');
    const caps    = message.content.replace(/[^A-Z]/g, '');
    if (letters.length > 5 && caps.length / letters.length > 0.7) {
      await message.delete().catch(() => {});
      await punish(message, 'trop de majuscules', a);
      return true;
    }
  }

  // ── Banned words ────────────────────────────────────────────────────────────
  if (a.bannedWords.length) {
    const lower = message.content.toLowerCase();
    const hit   = a.bannedWords.find(w => lower.includes(w.toLowerCase()));
    if (hit) {
      await message.delete().catch(() => {});
      await punish(message, `mot interdit (${hit})`, a);
      return true;
    }
  }

  return false;
}

async function punish(message, reason, a) {
  const { member, guild } = message;

  // Add warning
  const user = getUser(guild.id, member.id);
  user.warnings = user.warnings ?? [];
  user.warnings.push({ reason, by: 'AutoMod', at: Date.now() });
  saveUser(user);

  // Notify in channel briefly
  const notif = await message.channel.send({
    embeds: [embed({ desc: `🤖 ${member} — **${reason}** (AutoMod)`, color: 'warning', footer: 'Ce message disparaît dans 5s' })],
  }).catch(() => null);
  if (notif) setTimeout(() => notif.delete().catch(() => {}), 5000);

  // Apply sanction
  if (a.action === 'mute') {
    await member.timeout(a.muteDuration * 60 * 1000, reason).catch(() => {});
  } else if (a.action === 'kick') {
    await member.kick(reason).catch(() => {});
  }

  // Log
  await log(guild, 'automod', embed({
    title: '🤖 AutoMod',
    desc:  `**${member.user.tag}** | Raison: ${reason} | Action: ${a.action}`,
    color: 'warning',
    timestamp: true,
  }));
}

module.exports = { handleAutomod };
