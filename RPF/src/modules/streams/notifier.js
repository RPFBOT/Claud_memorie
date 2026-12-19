const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');

const COLORS = { youtube: 0xFF0000, twitch: 0x9146FF, kick: 0x53FC18 };
const LABELS = { youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick' };
const DEFAULT_LIVE = '{role} **{streamer}** est en direct sur {platform} !';
const DEFAULT_VIDEO = '{role} **{streamer}** vient de publier une nouvelle vidéo !';

function roleMention(roleId) {
  if (!roleId || roleId === 'none') return { text: '', allowed: { parse: [] } };
  if (roleId === 'everyone') return { text: '@everyone', allowed: { parse: ['everyone'] } };
  if (roleId === 'here') return { text: '@here', allowed: { parse: ['everyone'] } };
  return { text: `<@&${roleId}>`, allowed: { roles: [roleId] } };
}

function fill(tpl, vars) {
  return String(tpl).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)).replace(/ {2,}/g, ' ').trim().slice(0, 1800);
}

// kind: 'live' | 'video'. info = résultat de provider.check (ou une vidéo pour 'video').
function buildMessage(entry, guildCfg, kind, info) {
  const roleId = entry.roleId ?? guildCfg.roleId;
  const { text: role, allowed } = roleMention(roleId);
  const vars = {
    role, streamer: entry.name, platform: LABELS[entry.platform], title: info.title || '', game: info.game || '',
    url: info.url || entry.url,
  };
  const tpl = entry.message || (kind === 'live' ? DEFAULT_LIVE : DEFAULT_VIDEO);
  const content = fill(tpl, vars);
  const e = new EmbedBuilder().setColor(COLORS[entry.platform]).setURL(info.url || entry.url)
    .setAuthor({ name: `${entry.name} · ${LABELS[entry.platform]}` })
    .setTitle((info.title || (kind === 'live' ? 'En direct' : 'Nouvelle vidéo')).slice(0, 250))
    .setDescription(`[${kind === 'live' ? 'Regarder le direct' : 'Regarder la vidéo'}](${info.url || entry.url})`)
    .setTimestamp();
  if (info.game) e.addFields({ name: 'Catégorie', value: String(info.game).slice(0, 100), inline: true });
  if (info.viewers != null) e.addFields({ name: 'Spectateurs', value: String(info.viewers), inline: true });
  if (info.thumb) e.setImage(info.thumb);
  return { content: content + (content.includes(info.url || entry.url) ? '' : ''), embeds: [e], allowedMentions: allowed };
}

async function send(guild, entry, guildCfg, kind, info) {
  const channelId = entry.channelId || guildCfg.channelId;
  const channel = channelId ? guild.channels.cache.get(channelId) : null;
  if (!channel || !channel.isTextBased()) throw new Error('Salon d\'alerte introuvable ou invalide');
  const me = guild.members.me;
  const perms = me ? channel.permissionsFor(me) : null;
  if (perms && !perms.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks])) {
    throw new Error('Le bot ne peut pas écrire dans ce salon');
  }
  const roleId = entry.roleId ?? guildCfg.roleId;
  if ((roleId === 'everyone' || roleId === 'here') && perms && !perms.has(PermissionFlagsBits.MentionEveryone)) {
    throw new Error('Le bot n\'a pas la permission de mentionner @everyone');
  }
  return channel.send(buildMessage(entry, guildCfg, kind, info));
}

module.exports = { send, buildMessage, LABELS };
