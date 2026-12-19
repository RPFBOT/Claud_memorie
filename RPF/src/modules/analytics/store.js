// Suivi d'activité : compteurs par jour et par serveur dans data/analytics.json.
// Les écritures sont regroupées (toutes les 20 s) et atomiques pour ne pas ralentir le bot.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '../../../data/analytics.json');
const KEEP_DAYS = 120;
const MAX_CHANNELS_PER_DAY = 60;

let data = null;
let dirty = false;

function load() {
  if (data) return data;
  try { data = { guilds: {}, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch { data = { guilds: {} }; }
  return data;
}
function flush() {
  if (!dirty || !data) return;
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, FILE);
    dirty = false;
  } catch (err) { console.error('[Analytics] écriture impossible :', err.message); }
}
setInterval(flush, 20_000).unref();
process.on('exit', flush);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flush(); process.exit(0); });

function pad(n) { return String(n).padStart(2, '0'); }
function dayKey(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

function guildData(guildId) {
  const d = load();
  if (!d.guilds[guildId]) d.guilds[guildId] = { days: {}, report: { channelId: null, day: 1, hour: 9, lastWeek: null } };
  const g = d.guilds[guildId];
  g.report = { channelId: null, day: 1, hour: 9, lastWeek: null, ...(g.report || {}) };
  return g;
}
function today(guildId) {
  const g = guildData(guildId);
  const k = dayKey();
  if (!g.days[k]) {
    g.days[k] = { m: 0, ch: {}, h: new Array(24).fill(0), j: 0, l: 0, cmd: {}, ban: 0, kick: 0, mute: 0, mmO: 0, mmC: 0 };
    const keys = Object.keys(g.days).sort();
    while (keys.length > KEEP_DAYS) delete g.days[keys.shift()];
  }
  return g.days[k];
}

function recordMessage(guildId, channelId) {
  const t = today(guildId);
  t.m++;
  t.h[new Date().getHours()]++;
  if (t.ch[channelId] != null || Object.keys(t.ch).length < MAX_CHANNELS_PER_DAY) t.ch[channelId] = (t.ch[channelId] || 0) + 1;
  dirty = true;
}
// field : 'j' (arrivées), 'l' (départs), 'ban', 'kick', 'mute', 'mmO', 'mmC'
function inc(guildId, field) { today(guildId)[field]++; dirty = true; }
function recordCommand(guildId, name) {
  const t = today(guildId);
  t.cmd[name] = (t.cmd[name] || 0) + 1;
  dirty = true;
}

function getDays(guildId, n) {
  const g = guildData(guildId);
  const out = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const k = dayKey(d);
    out.push({ key: k, label: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`, ...(g.days[k] || null) });
  }
  return out;
}
function firstDay(guildId) { return Object.keys(guildData(guildId).days).sort()[0] || null; }

function getReport(guildId) { return { ...guildData(guildId).report }; }
function setReport(guildId, patch) {
  const g = guildData(guildId);
  g.report = { ...g.report, ...patch };
  dirty = true;
  flush();
  return g.report;
}
function listGuildIds() { return Object.keys(load().guilds); }

module.exports = { recordMessage, inc, recordCommand, getDays, firstDay, getReport, setReport, listGuildIds, flush, dayKey };
