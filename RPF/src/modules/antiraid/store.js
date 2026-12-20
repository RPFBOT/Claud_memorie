// Réglages de l'anti-raid par serveur : data/antiraid.json
const fs = require('fs');
const path = require('path');
const { writeJsonAtomic } = require('../../utils/atomic');

const FILE = path.join(__dirname, '../../../data/antiraid.json');
const ACTIONS = ['alert', 'timeout', 'kick', 'ban'];
const SNOW = /^\d{5,25}$/;

function readAll() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; }
}

function defaults() {
  return {
    enabled: false,
    joinCount: 5,          // nombre d'arrivées…
    windowSec: 10,         // …dans cette fenêtre (secondes) = raid
    minAccountAgeDays: 0,  // 0 = désactivé ; signale les comptes plus récents que ça
    action: 'alert',       // alert | timeout | kick | ban
    timeoutMinutes: 30,
    logChannelId: null,    // salon des logs anti-raid (sinon salon de logs général)
    pingRoleId: null,      // rôle mentionné dans l'alerte
    incidents: [],
  };
}

const int = (v, min, max, def) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};

function get(guildId) {
  const saved = readAll()[guildId];
  return { ...defaults(), ...(saved && typeof saved === 'object' ? saved : {}) };
}

// Met à jour seulement les champs valides ; renvoie la configuration finale.
function update(guildId, patch) {
  const all = readAll();
  const cur = { ...defaults(), ...(all[guildId] || {}) };
  const p = patch || {};
  if ('enabled' in p) cur.enabled = !!p.enabled;
  if ('joinCount' in p) cur.joinCount = int(p.joinCount, 2, 50, cur.joinCount);
  if ('windowSec' in p) cur.windowSec = int(p.windowSec, 2, 300, cur.windowSec);
  if ('minAccountAgeDays' in p) cur.minAccountAgeDays = int(p.minAccountAgeDays, 0, 365, cur.minAccountAgeDays);
  if ('timeoutMinutes' in p) cur.timeoutMinutes = int(p.timeoutMinutes, 1, 40320, cur.timeoutMinutes);
  if ('action' in p && ACTIONS.includes(p.action)) cur.action = p.action;
  if ('logChannelId' in p) cur.logChannelId = SNOW.test(String(p.logChannelId || '')) ? String(p.logChannelId) : null;
  if ('pingRoleId' in p) cur.pingRoleId = SNOW.test(String(p.pingRoleId || '')) ? String(p.pingRoleId) : null;
  all[guildId] = cur;
  writeJsonAtomic(FILE, all);
  return cur;
}

function addIncident(guildId, inc) {
  const all = readAll();
  const cur = { ...defaults(), ...(all[guildId] || {}) };
  cur.incidents = [inc, ...(cur.incidents || [])].slice(0, 20);
  all[guildId] = cur;
  writeJsonAtomic(FILE, all);
}

module.exports = { get, update, addIncident, ACTIONS };
