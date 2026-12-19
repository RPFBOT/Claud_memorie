const fs   = require('fs');
const path = require('path');
const { writeJsonAtomic } = require('./atomic');

const DIR = path.join(__dirname, '../../data');
if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true });

function file(key) { return path.join(DIR, `${key}.json`); }

function read(key, def = {}) {
  try {
    if (!fs.existsSync(file(key))) return def;
    return JSON.parse(fs.readFileSync(file(key), 'utf8'));
  } catch { return def; }
}

function write(key, data) {
  writeJsonAtomic(file(key), data);
}

// ─── Guild config ────────────────────────────────────────────────────────────
function getConfig(guildId) {
  const all = read('guilds', {});
  return all[guildId] ?? defaultConfig(guildId);
}

function saveConfig(cfg) {
  const all = read('guilds', {});
  all[cfg.guildId] = cfg;
  write('guilds', all);
}

function defaultConfig(guildId) {
  return {
    guildId,
    modules: {
      leveling: true, automod: true, welcome: true,
      tickets: true,  giveaway: true, polls: true,
    },
    leveling: {
      xpPerMessage: 15,
      cooldown: 60,
      levelUpChannel: null,
      levelUpMessage: '🎉 {user} passe au niveau **{level}** !',
      roleRewards: [],
    },
    welcome: {
      channel: null,
      message: 'Bienvenue {user} sur **{server}** ! 🎉',
      leaveChannel: null,
      leaveMessage: '**{user}** a quitté le serveur.',
      autorole: null,
      dmMessage: '',
    },
    automod: {
      antiSpam: true,
      antiLinks: true,
      antiCaps: true,
      bannedWords: [],
      whitelistedDomains: ['discord.gg', 'youtube.com', 'youtu.be'],
      spamThreshold: 5,
      action: 'warn',       // 'warn' | 'mute' | 'kick'
      muteDuration: 10,     // minutes
    },
    tickets: {
      logChannel: null,
      supportRole: null,
      maxPerUser: 1,
      categories: [
        { emoji: '❓', label: 'Support',       description: 'Aide générale' },
        { emoji: '🚨', label: 'Report',        description: 'Signaler un membre' },
        { emoji: '🤝', label: 'Partenariat',   description: 'Proposer un partenariat' },
      ],
    },
    logs: {
      channel: null,
      events: ['messageDelete','memberJoin','memberLeave','ban','kick','warn'],
    },
    moderation: {
      muteRole: null,
      modLogChannel: null,
    },
  };
}

// ─── User XP ─────────────────────────────────────────────────────────────────
function getUser(guildId, userId) {
  const all = read(`xp_${guildId}`, {});
  return all[userId] ?? { userId, guildId, xp: 0, level: 0, messages: 0, lastXp: 0, warnings: [] };
}

function saveUser(u) {
  const all = read(`xp_${u.guildId}`, {});
  all[u.userId] = u;
  write(`xp_${u.guildId}`, all);
}

function getLeaderboard(guildId) {
  return Object.values(read(`xp_${guildId}`, {}))
    .sort((a, b) => (b.level * 1e6 + b.xp) - (a.level * 1e6 + a.xp));
}

// ─── Tickets ─────────────────────────────────────────────────────────────────
function getTickets(guildId)    { return read(`tickets_${guildId}`, []); }
function saveTicket(guildId, t) {
  const all = getTickets(guildId);
  const i = all.findIndex(x => x.id === t.id);
  if (i >= 0) all[i] = t; else all.push(t);
  write(`tickets_${guildId}`, all);
}

// ─── Giveaways ───────────────────────────────────────────────────────────────
function getGiveaways(guildId)    { return read(`giveaways_${guildId}`, []); }
function saveGiveaway(guildId, g) {
  const all = getGiveaways(guildId);
  const i = all.findIndex(x => x.id === g.id);
  if (i >= 0) all[i] = g; else all.push(g);
  write(`giveaways_${guildId}`, all);
}

// ─── Polls ────────────────────────────────────────────────────────────────────
function getPolls(guildId)    { return read(`polls_${guildId}`, []); }
function savePoll(guildId, p) {
  const all = getPolls(guildId);
  const i = all.findIndex(x => x.id === p.id);
  if (i >= 0) all[i] = p; else all.push(p);
  write(`polls_${guildId}`, all);
}

module.exports = {
  getConfig, saveConfig,
  getUser, saveUser, getLeaderboard,
  getTickets, saveTicket,
  getGiveaways, saveGiveaway,
  getPolls, savePoll,
};
