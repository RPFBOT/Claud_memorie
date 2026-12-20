// Création et suppression automatiques des salons vocaux temporaires.
const { ChannelType, PermissionFlagsBits } = require('discord.js');
const store = require('./store');
const { getConfig } = require('../../utils/store');

const lastCreate = new Map(); // guildId:userId -> timestamp (anti-spam)
const MAX_TEMP_PER_GUILD = 50;
const COOLDOWN_MS = 5000;

const isTemp = (cfg, channelId) => Object.prototype.hasOwnProperty.call(cfg.temp || {}, channelId);

async function onVoiceUpdate(oldState, newState) {
  const guild = newState.guild || oldState.guild;
  if (!guild) return;
  const cfg = store.get(guild.id);
  if (getConfig(guild.id)?.modules?.tempvoice === false) return;

  // 1) Quelqu'un quitte un salon temporaire : on le supprime s'il est vide
  if (oldState.channelId && oldState.channelId !== newState.channelId && isTemp(cfg, oldState.channelId)) {
    const ch = guild.channels.cache.get(oldState.channelId);
    if (!ch) store.setTemp(guild.id, oldState.channelId, null);
    else if (ch.members.size === 0) {
      await ch.delete('Vocal temporaire vide').catch(() => {});
      store.setTemp(guild.id, oldState.channelId, null);
    }
  }

  // 2) Quelqu'un rejoint le salon « hub » : on lui crée son vocal
  if (!cfg.enabled || !cfg.hubChannelId || newState.channelId !== cfg.hubChannelId) return;
  const member = newState.member;
  if (!member || member.user.bot) return;
  const key = `${guild.id}:${member.id}`;
  if (Date.now() - (lastCreate.get(key) || 0) < COOLDOWN_MS) return;
  lastCreate.set(key, Date.now());
  if (Object.keys(cfg.temp || {}).length >= MAX_TEMP_PER_GUILD) return;

  const hub = guild.channels.cache.get(cfg.hubChannelId);
  const parent = (cfg.categoryId && guild.channels.cache.get(cfg.categoryId)) || hub?.parent || null;
  const name = store.cleanName(cfg.nameTemplate.replace(/\{user\}/gi, store.cleanName(member.displayName, 'membre')), 'Vocal');
  try {
    const ch = await guild.channels.create({
      name, type: ChannelType.GuildVoice, parent: parent?.type === ChannelType.GuildCategory ? parent.id : undefined,
      userLimit: cfg.userLimit || 0, reason: `Vocal temporaire de ${member.user.tag}`,
    });
    store.setTemp(guild.id, ch.id, member.id);
    await member.voice.setChannel(ch).catch(async () => { await ch.delete().catch(() => {}); store.setTemp(guild.id, ch.id, null); });
  } catch (err) { console.error('[Vocaux temporaires] Création impossible :', err.message); }
}

// Au démarrage : supprime les salons temporaires vides ou disparus
async function cleanup(client) {
  for (const guild of client.guilds.cache.values()) {
    const cfg = store.get(guild.id);
    for (const id of Object.keys(cfg.temp || {})) {
      const ch = guild.channels.cache.get(id);
      if (!ch) store.setTemp(guild.id, id, null);
      else if (ch.members.size === 0) { await ch.delete('Nettoyage au démarrage').catch(() => {}); store.setTemp(guild.id, id, null); }
    }
  }
}

// Salon temporaire du membre (propriétaire) pour les commandes /vocal
function ownedChannel(guild, member) {
  const cfg = store.get(guild.id);
  const ch = member.voice?.channel;
  if (!ch || !isTemp(cfg, ch.id)) return { error: 'Rejoins ton vocal temporaire pour utiliser cette commande.' };
  if (cfg.temp[ch.id] !== member.id && !member.permissions.has(PermissionFlagsBits.ManageGuild)) return { error: 'Ce vocal appartient à quelqu\'un d\'autre.' };
  return { channel: ch, cfg };
}

module.exports = { onVoiceUpdate, cleanup, ownedChannel, isTemp };
