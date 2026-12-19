const { embed } = require('../../utils/helpers');
const { getPanel, savePanel, deletePanel, listPanels } = require('./store');

// Extrait l'ID d'un emoji custom <:nom:1234567890> ou <a:nom:1234567890>, sinon null (emoji unicode)
function parseCustomEmojiId(raw) {
  const match = raw.match(/^<a?:\w+:(\d+)>$/);
  return match ? match[1] : null;
}

// Ce que Discord.js attend pour .react() : l'ID pour un emoji custom, le caractère sinon
function reactableEmoji(raw) {
  const id = parseCustomEmojiId(raw);
  return id || raw;
}

function buildEmbed(panel) {
  const lines = panel.options.length
    ? panel.options.map(o => `${o.emoji} — ${o.label} (<@&${o.roleId}>)`).join('\n')
    : '*Aucune option pour l\'instant.*';
  return embed({
    title: panel.title,
    desc: `${panel.description ? panel.description + '\n\n' : ''}${lines}`,
    color: 'info',
    footer: 'Réagis avec un emoji pour obtenir le rôle correspondant',
  });
}

async function createPanel(channel, guildId, title, description) {
  const panel = { guildId, channelId: channel.id, title, description: description || '', options: [] };
  const msg = await channel.send({ embeds: [buildEmbed(panel)] });
  savePanel(msg.id, panel);
  return msg;
}

async function addOption(guild, messageId, emojiRaw, roleId, label) {
  const panel = getPanel(messageId);
  if (!panel) throw new Error('Panel introuvable (vérifie l\'ID du message).');
  if (panel.options.some(o => o.emoji === emojiRaw)) throw new Error('Cet emoji est déjà utilisé sur ce panel.');
  if (panel.guildId !== guild.id) throw new Error('Panel introuvable.');
  const role = guild.roles.cache.get(String(roleId));
  if (!role || role.id === guild.id) throw new Error('Rôle introuvable sur ce serveur.');
  const me = guild.members.me;
  if (role.managed || (me && role.position >= me.roles.highest.position)) throw new Error('Ce rôle est géré par une intégration ou placé au-dessus du rôle du bot.');
  if (role.permissions.has(['Administrator']) || role.permissions.has(['ManageGuild']) || role.permissions.has(['ManageRoles'])) throw new Error('Un rôle avec des permissions d\'administration ne peut pas être donné par réaction.');
  if (panel.options.length >= 20) throw new Error('Maximum 20 options par panel.');

  const channel = guild.channels.cache.get(panel.channelId) ?? await guild.channels.fetch(panel.channelId);
  const msg = await channel.messages.fetch(messageId);

  await msg.react(reactableEmoji(emojiRaw)).catch(() => {
    throw new Error('Impossible de réagir avec cet emoji (vérifie qu\'il est valide et accessible par le bot).');
  });

  panel.options.push({ emoji: emojiRaw, roleId, label });
  savePanel(messageId, panel);
  await msg.edit({ embeds: [buildEmbed(panel)] });
  return panel;
}

async function removeOption(guild, messageId, emojiRaw) {
  const panel = getPanel(messageId);
  if (!panel || panel.guildId !== guild.id) throw new Error('Panel introuvable.');
  panel.options = panel.options.filter(o => o.emoji !== emojiRaw);
  savePanel(messageId, panel);

  const channel = guild.channels.cache.get(panel.channelId) ?? await guild.channels.fetch(panel.channelId);
  const msg = await channel.messages.fetch(messageId).catch(() => null);
  if (msg) {
    await msg.edit({ embeds: [buildEmbed(panel)] });
    const reaction = msg.reactions.cache.find(r => (r.emoji.id || r.emoji.name) === (parseCustomEmojiId(emojiRaw) || emojiRaw));
    if (reaction) await reaction.remove().catch(() => {});
  }
  return panel;
}

// ── Events ────────────────────────────────────────────────────────────────
async function handleReactionAdd(reaction, user, client) {
  if (user.bot) return;
  if (reaction.partial) await reaction.fetch().catch(() => null);
  if (reaction.message.partial) await reaction.message.fetch().catch(() => null);

  const panel = getPanel(reaction.message.id);
  if (!panel) return;

  const key = reaction.emoji.id || reaction.emoji.name;
  const option = panel.options.find(o => (parseCustomEmojiId(o.emoji) || o.emoji) === key);
  if (!option) return;

  const guild = reaction.message.guild;
  const member = guild.members.cache.get(user.id) ?? await guild.members.fetch(user.id).catch(() => null);
  if (!member) return;

  await member.roles.add(option.roleId).catch(() => {});
}

async function handleReactionRemove(reaction, user, client) {
  if (user.bot) return;
  if (reaction.partial) await reaction.fetch().catch(() => null);
  if (reaction.message.partial) await reaction.message.fetch().catch(() => null);

  const panel = getPanel(reaction.message.id);
  if (!panel) return;

  const key = reaction.emoji.id || reaction.emoji.name;
  const option = panel.options.find(o => (parseCustomEmojiId(o.emoji) || o.emoji) === key);
  if (!option) return;

  const guild = reaction.message.guild;
  const member = guild.members.cache.get(user.id) ?? await guild.members.fetch(user.id).catch(() => null);
  if (!member) return;

  await member.roles.remove(option.roleId).catch(() => {});
}

module.exports = { createPanel, addOption, removeOption, listPanels, deletePanel, handleReactionAdd, handleReactionRemove };
