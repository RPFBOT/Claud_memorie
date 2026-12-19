const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '../../../data/modmail.json');

function defaults() {
  return { guilds: {}, tickets: {} };
}

function load() {
  if (!fs.existsSync(FILE)) return defaults();
  try {
    return { ...defaults(), ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
  } catch {
    return defaults();
  }
}

function save(data) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  require('../../utils/atomic').writeJsonAtomic(FILE, data);
}

// ── Config par serveur ──────────────────────────────────────────────────
function getGuildConfig(guildId) {
  const cfg = load();
  return cfg.guilds[guildId] || null;
}

function getAllGuildConfigs() {
  return load().guilds;
}

function setGuildConfig(guildId, patch) {
  const cfg = load();
  cfg.guilds[guildId] = { categoryId: null, supportRoleId: null, presets: [], ...(cfg.guilds[guildId] || {}), ...patch };
  save(cfg);
  return cfg.guilds[guildId];
}

function disableGuild(guildId) {
  const cfg = load();
  delete cfg.guilds[guildId];
  save(cfg);
}

// ── Tickets (un ticket ouvert par utilisateur, tous serveurs confondus) ───
function getTicketByUser(userId) {
  const cfg = load();
  return cfg.tickets[userId]?.status === 'open' ? cfg.tickets[userId] : null;
}

function getTicketByChannel(channelId) {
  const cfg = load();
  return Object.values(cfg.tickets).find(t => t.channelId === channelId) || null;
}

function saveTicket(ticket) {
  const cfg = load();
  const prev = cfg.tickets[ticket.userId];
  cfg.tickets[ticket.userId] = ticket;
  save(cfg);
  // Statistiques du dashboard : ouverture et fermeture d'un ticket DM
  try {
    const analytics = require('../analytics/store');
    const wasOpen = prev?.status === 'open' && prev.channelId === ticket.channelId;
    if (ticket.guildId && ticket.status === 'open' && !wasOpen) analytics.inc(ticket.guildId, 'mmO');
    if (ticket.guildId && ticket.status === 'closed' && wasOpen) analytics.inc(ticket.guildId, 'mmC');
  } catch { /* le suivi ne doit jamais bloquer le ticket */ }
}

function listOpenByGuild(guildId) {
  return Object.values(load().tickets).filter(t => t.guildId === guildId && t.status === 'open');
}

// ── Presets par serveur ──────────────────────────────────────────────────
function addPreset(guildId, name, text) {
  const cfg = load();
  if (!cfg.guilds[guildId]) cfg.guilds[guildId] = { categoryId: null, supportRoleId: null, presets: [] };
  cfg.guilds[guildId].presets = cfg.guilds[guildId].presets.filter(p => p.name.toLowerCase() !== name.toLowerCase());
  cfg.guilds[guildId].presets.push({ name, text });
  save(cfg);
  return cfg.guilds[guildId].presets;
}

function removePreset(guildId, name) {
  const cfg = load();
  if (!cfg.guilds[guildId]) return [];
  cfg.guilds[guildId].presets = cfg.guilds[guildId].presets.filter(p => p.name.toLowerCase() !== name.toLowerCase());
  save(cfg);
  return cfg.guilds[guildId].presets;
}

module.exports = {
  getGuildConfig, getAllGuildConfigs, setGuildConfig, disableGuild,
  getTicketByUser, getTicketByChannel, saveTicket, listOpenByGuild,
  addPreset, removePreset,
};
