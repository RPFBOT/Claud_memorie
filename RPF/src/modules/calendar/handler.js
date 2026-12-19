const { embed } = require('../../utils/helpers');
const store = require('./store');
const L = require('./logic');

// ─── Extraction de mentions dans du texte libre ("participants") ───────────
// Accepte <@id>, <@!id>, <@&id>, et se contente d'ignorer le reste (au cas où
// Discord n'a pas auto-complété une mention mal tapée).
function parseParticipants(text) {
  const userIds = [...String(text || '').matchAll(/<@!?(\d+)>/g)].map(m => m[1]);
  const roleIds = [...String(text || '').matchAll(/<@&(\d+)>/g)].map(m => m[1]);
  return { userIds: [...new Set(userIds)], roleIds: [...new Set(roleIds)] };
}

function mentionsFor(event) {
  const users = (event.pingUserIds || []).map(id => `<@${id}>`);
  const roles = (event.pingRoleIds || []).map(id => `<@&${id}>`);
  return [...users, ...roles].join(' ');
}

async function resolveAlertChannel(guild) {
  const cfg = store.getGuild(guild.id);
  if (!cfg.alertChannel) return null;
  return guild.channels.cache.get(cfg.alertChannel) ?? await guild.channels.fetch(cfg.alertChannel).catch(() => null);
}

// ─── Anniversaires ───────────────────────────────────────────────────────
async function sendBirthdayAlert(guild, userId, bday) {
  const channel = await resolveAlertChannel(guild);
  if (!channel) return false;
  const desc = bday.message
    ? `🎂 Aujourd'hui c'est l'anniversaire de <@${userId}> !\n${bday.message}`
    : `🎂 Aujourd'hui c'est l'anniversaire de <@${userId}> ! Souhaitez-lui un joyeux anniversaire 🎉`;
  await channel.send({ content: `<@${userId}>`, embeds: [embed({ desc, color: 'success' })] }).catch(() => {});
  return true;
}

// ─── Événements ─────────────────────────────────────────────────────────
async function sendEventAlert(guild, event) {
  const channel = await resolveAlertChannel(guild);
  if (!channel) return false;
  const time = event.timeStart ? `à ${String(event.timeStart.hour).padStart(2, '0')}:${String(event.timeStart.minute).padStart(2, '0')}` : "aujourd'hui";
  const desc = `📌 **${event.description}** ${time} !` + (event.message ? `\n${event.message}` : '');
  await channel.send({ content: mentionsFor(event) || undefined, embeds: [embed({ desc, color: 'info' })] }).catch(() => {});
  return true;
}

async function sendEventReminder(guild, event) {
  const channel = await resolveAlertChannel(guild);
  if (!channel) return false;
  const time = event.timeStart ? `à ${String(event.timeStart.hour).padStart(2, '0')}:${String(event.timeStart.minute).padStart(2, '0')}` : '';
  const inLabel = L.formatDuration(event.reminderMs);
  const desc = `⏰ Rappel : **${event.description}** dans ${inLabel} (${L.formatFullDate({ ...parseYmd(event.date) })}${time ? ' ' + time : ''}) !` + (event.message ? `\n${event.message}` : '');
  await channel.send({ content: mentionsFor(event) || undefined, embeds: [embed({ desc, color: 'warning' })] }).catch(() => {});
  return true;
}

function parseYmd(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  return { day, month, year };
}

// ─── Calendrier affiché dans un salon (une seule carte, mise à jour) ───────
async function postOrUpdateCalendar(guild, now = new Date()) {
  const cfg = store.getGuild(guild.id);
  if (!cfg.calendarChannel) return null;
  const channel = guild.channels.cache.get(cfg.calendarChannel) ?? await guild.channels.fetch(cfg.calendarChannel).catch(() => null);
  if (!channel) return null;

  const { month, year } = L.todayParts(now);
  const entries = [];
  for (const b of Object.entries(cfg.birthdays)) {
    const [userId, bday] = b;
    if (bday.month === month) {
      const member = guild.members.cache.get(userId);
      entries.push({ day: bday.day, label: member ? member.displayName : `Membre ${userId}`, type: 'birthday' });
    }
  }
  for (const e of Object.values(cfg.events)) {
    const [y, mo, d] = e.date.split('-').map(Number);
    if (y === year && mo === month) entries.push({ day: d, label: e.description, type: 'event' });
  }

  const { grid, legend, monthLabel } = L.buildCalendarGrid(year, month, entries);
  const content = embed({
    title: `🗓️ Calendrier — ${monthLabel}`,
    desc: '```\n' + grid + '\n```\n' + legend,
    color: 'info',
    footer: '🔴 Anniversaire · 🔵 Événement · 🟣 Les deux — mis à jour automatiquement',
  });

  let message = null;
  if (cfg.calendarMessageId) {
    message = await channel.messages.fetch(cfg.calendarMessageId).catch(() => null);
  }
  if (message) {
    await message.edit({ embeds: [content] }).catch(() => {});
  } else {
    message = await channel.send({ embeds: [content] }).catch(() => null);
    if (message) {
      store.setChannels(guild.id, { calendarMessageId: message.id });
      await message.pin().catch(() => {});
    }
  }
  return message;
}

// ─── Passe de vérification (appelée par le scheduler) ──────────────────────
// Renvoie un résumé des actions effectuées (utile pour les tests).
async function runCheck(guild, now = new Date()) {
  const result = { birthdaysAnnounced: [], eventsAnnounced: [], remindersSent: [] };
  const cfg = store.getGuild(guild.id);
  const { year } = L.todayParts(now);

  for (const [userId, bday] of Object.entries(cfg.birthdays)) {
    if (L.isBirthdayToday(bday, now) && !store.wasBirthdayAnnounced(guild.id, userId, year)) {
      const sent = await sendBirthdayAlert(guild, userId, bday);
      if (sent) { store.markBirthdayAnnounced(guild.id, userId, year); result.birthdaysAnnounced.push(userId); }
    }
  }

  for (const event of Object.values(cfg.events)) {
    if (!event.announced && L.isEventToday(event, now) && L.isEventStartReached(event, now)) {
      const sent = await sendEventAlert(guild, event);
      if (sent) { store.updateEvent(guild.id, event.id, { announced: true }); result.eventsAnnounced.push(event.id); }
    } else if (L.isReminderDue(event, now)) {
      const sent = await sendEventReminder(guild, event);
      if (sent) { store.updateEvent(guild.id, event.id, { reminded: true }); result.remindersSent.push(event.id); }
    }
    // Nettoyage : événement passé depuis plus de 2 jours -> retiré du calendrier
    if (L.isEventPast(event, now) && (now - L.eventDateTime(event)) > 2 * 86400000) {
      store.removeEvent(guild.id, event.id);
    }
  }

  if (cfg.calendarChannel) await postOrUpdateCalendar(guild, now);
  return result;
}

module.exports = {
  parseParticipants, mentionsFor,
  sendBirthdayAlert, sendEventAlert, sendEventReminder,
  postOrUpdateCalendar, runCheck,
};
