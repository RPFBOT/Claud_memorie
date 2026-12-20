// Vocaux temporaires : réglages par serveur et salons créés, dans data/tempvoice.json
const fs = require('fs');
const path = require('path');
const { writeJsonAtomic } = require('../../utils/atomic');

const FILE = path.join(__dirname, '../../../data/tempvoice.json');
const SNOW = /^\d{5,25}$/;

function readAll() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; } }
const defaults = () => ({ enabled: false, hubChannelId: null, categoryId: null, nameTemplate: 'Vocal de {user}', userLimit: 0, temp: {} });
const int = (v, min, max, def) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

// Retire les caractères de contrôle, les mentions et limite la longueur (nom de salon Discord : 100 max)
function cleanName(s, fallback = 'Vocal') {
  const t = String(s ?? '').replace(/[\u0000-\u001f\u007f<>@#`*_~|\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 100);
  return t || fallback;
}

function get(guildId) {
  const saved = readAll()[guildId];
  return { ...defaults(), ...(saved && typeof saved === 'object' ? saved : {}) };
}

function update(guildId, patch) {
  const all = readAll();
  const cur = { ...defaults(), ...(all[guildId] || {}) };
  const p = patch || {};
  if ('enabled' in p) cur.enabled = !!p.enabled;
  if ('hubChannelId' in p) cur.hubChannelId = SNOW.test(String(p.hubChannelId || '')) ? String(p.hubChannelId) : null;
  if ('categoryId' in p) cur.categoryId = SNOW.test(String(p.categoryId || '')) ? String(p.categoryId) : null;
  if ('nameTemplate' in p) cur.nameTemplate = cleanName(String(p.nameTemplate).replace(/\{user\}/gi, '\uE000'), 'Vocal de {user}').replace(/\uE000/g, '{user}').slice(0, 80);
  if ('userLimit' in p) cur.userLimit = int(p.userLimit, 0, 99, cur.userLimit);
  all[guildId] = cur;
  writeJsonAtomic(FILE, all);
  return cur;
}

function setTemp(guildId, channelId, ownerId) {
  const all = readAll();
  const cur = { ...defaults(), ...(all[guildId] || {}) };
  cur.temp = { ...(cur.temp || {}) };
  if (ownerId) cur.temp[channelId] = ownerId; else delete cur.temp[channelId];
  all[guildId] = cur;
  writeJsonAtomic(FILE, all);
}

module.exports = { get, update, setTemp, cleanName };
