// Stockage des alertes de stream : data/streams.json (écriture atomique).
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const FILE = path.join(__dirname, '../../../data/streams.json');
const MAX_ENTRIES = 25;           // par serveur
const MAX_SEEN = 30;              // vidéos déjà annoncées gardées en mémoire par chaîne

function load() {
  try { return { guilds: {}, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch { return { guilds: {} }; }
}
function save(data) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, FILE);
}

function defaultGuild() { return { channelId: null, roleId: null, entries: {} }; }

function getGuild(guildId) {
  const g = load().guilds[guildId];
  return { ...defaultGuild(), ...(g || {}) };
}
function saveGuild(guildId, g) {
  const data = load();
  data.guilds[guildId] = g;
  save(data);
}
function listGuildIds() { return Object.keys(load().guilds); }

function setDefaults(guildId, { channelId, roleId }) {
  const g = getGuild(guildId);
  g.channelId = channelId || null;
  g.roleId = roleId || null;
  saveGuild(guildId, g);
  return g;
}

// platform: 'youtube' | 'twitch' | 'kick'
function addEntry(guildId, e) {
  const g = getGuild(guildId);
  if (Object.keys(g.entries).length >= MAX_ENTRIES) throw new Error(`Maximum ${MAX_ENTRIES} chaînes par serveur`);
  const dup = Object.values(g.entries).find(x => x.platform === e.platform && x.externalId === e.externalId);
  if (dup) throw new Error('Cette chaîne est déjà suivie');
  const id = randomUUID().slice(0, 8);
  g.entries[id] = {
    id,
    platform: e.platform,
    externalId: e.externalId,           // id interne (UC… pour YouTube, login pour Twitch/Kick)
    name: e.name,
    url: e.url,
    channelId: e.channelId || null,     // salon Discord (null = salon par défaut)
    roleId: e.roleId ?? null,           // null = rôle par défaut ; 'none' | 'everyone' | 'here' | id de rôle
    message: e.message || '',           // vide = message par défaut
    notifyLive: e.notifyLive !== false,
    notifyVideo: e.platform === 'youtube' ? e.notifyVideo !== false : false,
    isLive: false,
    lastLiveKey: null,
    seenVideos: e.seenVideos || [],
    addedAt: Date.now(),
  };
  saveGuild(guildId, g);
  return g.entries[id];
}
function updateEntry(guildId, id, patch) {
  const g = getGuild(guildId);
  if (!g.entries[id]) return null;
  g.entries[id] = { ...g.entries[id], ...patch };
  saveGuild(guildId, g);
  return g.entries[id];
}
function removeEntry(guildId, id) {
  const g = getGuild(guildId);
  if (!g.entries[id]) return false;
  delete g.entries[id];
  saveGuild(guildId, g);
  return true;
}
function findEntry(guildId, idOrName) {
  const q = String(idOrName || '').toLowerCase();
  return Object.values(getGuild(guildId).entries).find(e => e.id === q || e.name.toLowerCase() === q || e.externalId.toLowerCase() === q) || null;
}

module.exports = { getGuild, saveGuild, listGuildIds, setDefaults, addEntry, updateEntry, removeEntry, findEntry, MAX_SEEN };
