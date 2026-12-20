// Réglages musique par serveur : data/music.json
const fs = require('fs');
const path = require('path');
const { writeJsonAtomic } = require('../../utils/atomic');

const FILE = path.join(__dirname, '../../../data/music.json');
const SNOW = /^\d{5,25}$/;

function readAll() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } }
const defaults = () => ({ djRoleId: null, defaultVolume: 50, maxQueue: 100, leaveEmptyMinutes: 3, announce: true, statusChannelId: null, statusMessageId: null });
const int = (v, min, max, def) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

function get(guildId) {
  const saved = readAll()[guildId];
  return { ...defaults(), ...(saved && typeof saved === 'object' ? saved : {}) };
}

function update(guildId, patch) {
  const all = readAll();
  const cur = { ...defaults(), ...(all[guildId] || {}) };
  const p = patch || {};
  if ('djRoleId' in p) cur.djRoleId = SNOW.test(String(p.djRoleId || '')) ? String(p.djRoleId) : null;
  if ('defaultVolume' in p) cur.defaultVolume = int(p.defaultVolume, 1, 100, cur.defaultVolume);
  if ('maxQueue' in p) cur.maxQueue = int(p.maxQueue, 1, 500, cur.maxQueue);
  if ('leaveEmptyMinutes' in p) cur.leaveEmptyMinutes = int(p.leaveEmptyMinutes, 1, 60, cur.leaveEmptyMinutes);
  if ('announce' in p) cur.announce = !!p.announce;
  if ('statusChannelId' in p) {
    const id = SNOW.test(String(p.statusChannelId || '')) ? String(p.statusChannelId) : null;
    if (id !== cur.statusChannelId) cur.statusMessageId = null;
    cur.statusChannelId = id;
  }
  if ('statusMessageId' in p) cur.statusMessageId = SNOW.test(String(p.statusMessageId || '')) ? String(p.statusMessageId) : null;
  all[guildId] = cur;
  writeJsonAtomic(FILE, all);
  return cur;
}

module.exports = { get, update };
