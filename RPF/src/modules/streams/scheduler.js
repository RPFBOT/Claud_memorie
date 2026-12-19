const store = require('./store');
const { providers } = require('./providers');
const { send } = require('./notifier');
const { getConfig } = require('../../utils/store');
const { error, info } = require('../../utils/helpers');

const INTERVAL = 60_000;
const NEW_VIDEO_MAX_AGE = 24 * 3600 * 1000; // une vidéo plus ancienne que 24 h n'est jamais annoncée
let running = false;

// Un cycle : on interroge chaque chaîne une seule fois même si plusieurs serveurs la suivent.
async function runCycle(client) {
  if (running) return;
  running = true;
  const cache = new Map();
  const fetchStatus = (entry) => {
    const key = `${entry.platform}:${entry.externalId}:${entry.notifyLive}`;
    if (!cache.has(key)) cache.set(key, providers[entry.platform].check(entry).then(r => ({ r }), e => ({ e })));
    return cache.get(key);
  };
  try {
    for (const guildId of store.listGuildIds()) {
      const guild = client.guilds.cache.get(guildId);
      if (!guild) continue;
      if (getConfig(guildId).modules?.streams === false) continue;
      const g = store.getGuild(guildId);
      for (const entry of Object.values(g.entries)) {
        const provider = providers[entry.platform];
        if (!provider || !provider.available()) continue;
        const { r, e } = await fetchStatus(entry);
        if (e) { error(`Streams [${entry.platform}/${entry.name}]:`, e.message); continue; }
        try { await handle(guild, g, entry, r); }
        catch (err) { error(`Streams [${guild.name}/${entry.name}]:`, err.message); }
      }
    }
  } finally { running = false; }
}

async function handle(guild, g, entry, r) {
  const patch = {};
  // Début de direct : on annonce une fois par direct (clé = id du live), même si l'état oscille.
  if (r.live) {
    if (entry.notifyLive && r.liveKey && r.liveKey !== entry.lastLiveKey) {
      patch.lastLiveKey = r.liveKey;       // mémorisé avant l'envoi : pas de doublon si l'envoi échoue puis réussit
      store.updateEntry(guild.id, entry.id, { ...patch, isLive: true });
      await send(guild, entry, g, 'live', r);
      info(`Streams : ${entry.name} en direct (${guild.name})`);
    } else if (!entry.isLive) {
      patch.isLive = true;
    }
  } else if (entry.isLive) {
    patch.isLive = false;
  }
  // Nouvelles vidéos (YouTube)
  if (entry.notifyVideo && r.videos?.length) {
    const seen = new Set(entry.seenVideos || []);
    const fresh = r.videos.filter(v => !seen.has(v.id) && Date.now() - v.published < NEW_VIDEO_MAX_AGE && v.id !== r.liveKey).reverse();
    const all = [...new Set([...r.videos.map(v => v.id), ...seen])].slice(0, store.MAX_SEEN);
    store.updateEntry(guild.id, entry.id, { seenVideos: all });
    for (const v of fresh) {
      await send(guild, entry, g, 'video', { title: v.title, url: v.url, thumb: `https://i.ytimg.com/vi/${v.id}/maxresdefault.jpg` });
    }
  }
  if (Object.keys(patch).length) store.updateEntry(guild.id, entry.id, patch);
}

function startStreamScheduler(client) {
  setTimeout(() => runCycle(client).catch(e => error('Streams:', e.message)), 15_000);
  setInterval(() => runCycle(client).catch(e => error('Streams:', e.message)), INTERVAL);
}

module.exports = { startStreamScheduler, runCycle };
