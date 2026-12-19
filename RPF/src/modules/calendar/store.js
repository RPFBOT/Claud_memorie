const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const FILE = path.join(__dirname, '../../../data/calendar.json');

function load() {
  if (!fs.existsSync(FILE)) return { guilds: {} };
  try { return { guilds: {}, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch { return { guilds: {} }; }
}
function save(data) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  require('../../utils/atomic').writeJsonAtomic(FILE, data);
}

function defaultGuild() {
  return { alertChannel: null, calendarChannel: null, calendarMessageId: null, birthdays: {}, events: {}, lastBirthdayAnnounce: {} };
}

function getGuild(guildId) {
  const data = load();
  return { ...defaultGuild(), ...(data.guilds[guildId] || {}) };
}

function saveGuild(guildId, guildData) {
  const data = load();
  data.guilds[guildId] = guildData;
  save(data);
}

function setBirthday(guildId, userId, { day, month, message }) {
  const g = getGuild(guildId);
  g.birthdays[userId] = { day, month, message: message || '' };
  saveGuild(guildId, g);
  return g.birthdays[userId];
}

function removeBirthday(guildId, userId) {
  const g = getGuild(guildId);
  const existed = !!g.birthdays[userId];
  delete g.birthdays[userId];
  saveGuild(guildId, g);
  return existed;
}

function getBirthday(guildId, userId) {
  return getGuild(guildId).birthdays[userId] || null;
}

function listBirthdays(guildId) {
  const g = getGuild(guildId);
  return Object.entries(g.birthdays).map(([userId, b]) => ({ userId, ...b }));
}

function markBirthdayAnnounced(guildId, userId, year) {
  const g = getGuild(guildId);
  g.lastBirthdayAnnounce[userId] = year;
  saveGuild(guildId, g);
}

function wasBirthdayAnnounced(guildId, userId, year) {
  return getGuild(guildId).lastBirthdayAnnounce[userId] === year;
}

function addEvent(guildId, event) {
  const g = getGuild(guildId);
  const id = randomUUID().slice(0, 8);
  g.events[id] = { id, reminded: false, announced: false, ...event };
  saveGuild(guildId, g);
  return g.events[id];
}

function removeEvent(guildId, eventId) {
  const g = getGuild(guildId);
  const existed = !!g.events[eventId];
  delete g.events[eventId];
  saveGuild(guildId, g);
  return existed;
}

function listEvents(guildId) {
  return Object.values(getGuild(guildId).events);
}

function updateEvent(guildId, eventId, patch) {
  const g = getGuild(guildId);
  if (!g.events[eventId]) return null;
  g.events[eventId] = { ...g.events[eventId], ...patch };
  saveGuild(guildId, g);
  return g.events[eventId];
}

function setChannels(guildId, patch) {
  const g = getGuild(guildId);
  Object.assign(g, patch);
  saveGuild(guildId, g);
  return g;
}

module.exports = {
  getGuild, saveGuild, setBirthday, removeBirthday, getBirthday, listBirthdays,
  markBirthdayAnnounced, wasBirthdayAnnounced,
  addEvent, removeEvent, listEvents, updateEvent, setChannels,
};
