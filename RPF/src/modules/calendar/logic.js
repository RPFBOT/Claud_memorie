const ms = require('ms');

const MONTHS_FR = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const DAYS_FR = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];

function isLeapYear(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
function daysInMonth(month, year) {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

// ─── Parsing dates ──────────────────────────────────────────────────────────
function parseDayMonth(input) {
  const m = String(input).trim().match(/^(\d{1,2})[\/\-](\d{1,2})$/);
  if (!m) throw new Error('Format de date invalide, utilise JJ/MM (ex: 25/12).');
  const day = parseInt(m[1], 10), month = parseInt(m[2], 10);
  if (month < 1 || month > 12) throw new Error('Mois invalide (01-12).');
  if (day < 1 || day > daysInMonth(month, 2024)) throw new Error(`Jour invalide pour ce mois (max ${daysInMonth(month, 2024)}).`);
  return { day, month };
}

function parseFullDate(input) {
  const m = String(input).trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (!m) throw new Error('Format de date invalide, utilise JJ/MM/AAAA (ex: 25/12/2026).');
  const day = parseInt(m[1], 10), month = parseInt(m[2], 10), year = parseInt(m[3], 10);
  if (month < 1 || month > 12) throw new Error('Mois invalide (01-12).');
  if (day < 1 || day > daysInMonth(month, year)) throw new Error(`Jour invalide pour ce mois-là (max ${daysInMonth(month, year)}).`);
  return { day, month, year };
}

function parseTime(input) {
  if (!input) return null;
  const m = String(input).trim().match(/^(\d{1,2})[h:](\d{2})$/);
  if (!m) throw new Error('Format d\'heure invalide, utilise HH:MM (ex: 20:30).');
  const hour = parseInt(m[1], 10), minute = parseInt(m[2], 10);
  if (hour > 23 || minute > 59) throw new Error('Heure invalide.');
  return { hour, minute };
}

function parseReminder(input) {
  if (!input) return null;
  const normalized = String(input).trim().toLowerCase().replace(/j/g, 'd').replace(/\s+/g, '');
  const tokens = normalized.match(/\d+[a-z]+/g);
  if (!tokens || tokens.join('') !== normalized) throw new Error('Format de rappel invalide (ex: 1j, 3h, 30m, 2j12h).');
  const total = tokens.reduce((sum, tok) => {
    const val = ms(tok);
    if (!val) throw new Error(`Unité de rappel invalide : "${tok}" (utilise j, h ou m).`);
    return sum + val;
  }, 0);
  if (total <= 0) throw new Error('Format de rappel invalide (ex: 1j, 3h, 30m, 2j12h).');
  return total;
}

function formatDayMonth({ day, month }) { return `${day} ${MONTHS_FR[month - 1]}`; }
function formatFullDate({ day, month, year }) { return `${day} ${MONTHS_FR[month - 1]} ${year}`; }
function formatDuration(msVal) {
  const d = Math.floor(msVal / 86400000);
  const h = Math.floor((msVal % 86400000) / 3600000);
  const m = Math.floor((msVal % 3600000) / 60000);
  const parts = [];
  if (d) parts.push(`${d}j`);
  if (h) parts.push(`${h}h`);
  if (m && !d) parts.push(`${m}min`);
  return parts.join(' ') || '0min';
}

// ─── Dates / calcul ─────────────────────────────────────────────────────────
function todayParts(now = new Date()) { return { day: now.getDate(), month: now.getMonth() + 1, year: now.getFullYear() }; }

function isBirthdayToday(bday, now = new Date()) {
  const t = todayParts(now);
  return bday.day === t.day && bday.month === t.month;
}

function nextBirthdayDate(bday, now = new Date()) {
  const t = todayParts(now);
  let year = t.year;
  if (bday.month < t.month || (bday.month === t.month && bday.day < t.day)) year++;
  if (bday.month === 2 && bday.day === 29 && !isLeapYear(year)) return new Date(year, 2, 1);
  return new Date(year, bday.month - 1, bday.day);
}

function daysUntil(date, now = new Date()) {
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const b = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((b - a) / 86400000);
}

function eventDateTime(event) {
  const [y, mo, d] = event.date.split('-').map(Number);
  if (event.timeStart) return new Date(y, mo - 1, d, event.timeStart.hour, event.timeStart.minute);
  return new Date(y, mo - 1, d, 0, 0);
}

function isEventToday(event, now = new Date()) {
  const t = todayParts(now);
  const [y, mo, d] = event.date.split('-').map(Number);
  return y === t.year && mo === t.month && d === t.day;
}

function isEventStartReached(event, now = new Date()) {
  if (!event.timeStart) return true;
  const start = eventDateTime(event);
  return now >= start;
}

function isReminderDue(event, now = new Date()) {
  if (!event.reminderMs || event.reminded) return false;
  const start = eventDateTime(event);
  const remindAt = new Date(start.getTime() - event.reminderMs);
  return now >= remindAt && now < start;
}

function isEventPast(event, now = new Date()) {
  return now > eventDateTime(event);
}

// ─── Entrées d'un jour donné (pour /calendrier info) ───────────────────────
function entriesForDate({ day, month, year }, guildCalendarCfg) {
  const result = [];
  for (const [userId, b] of Object.entries(guildCalendarCfg.birthdays)) {
    if (b.day === day && b.month === month) result.push({ type: 'birthday', userId, ...b });
  }
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  for (const e of Object.values(guildCalendarCfg.events)) {
    if (e.date === iso) result.push({ type: 'event', ...e });
  }
  return result;
}

// ─── Grille calendrier (texte, lisible dans un embed Discord) ──────────────
// entries: [{ day, label, type: 'birthday'|'event' }]
// Discord n'offre aucun contrôle de taille de police ni de couleur par
// caractère dans un bloc de code ; on se limite donc à un seul point par
// jour (rouge = anniversaire, bleu = événement, violet = les deux) pour
// garder une grille étroite et fiable sur mobile comme sur desktop.
const DOT = { birthday: '🔴', event: '🔵', both: '🟣' };
const DAYS_FR_SHORT = ['Lu','Ma','Me','Je','Ve','Sa','Di'];
const CELL_WIDTH = 4; // "31" + 1 point = largeur max d'une case

function dotFor(dayEntries) {
  const hasB = dayEntries.some(e => e.type === 'birthday');
  const hasE = dayEntries.some(e => e.type === 'event');
  if (hasB && hasE) return DOT.both;
  if (hasB) return DOT.birthday;
  if (hasE) return DOT.event;
  return '';
}

function buildCalendarGrid(year, month, entries) {
  const byDay = {};
  for (const e of entries) (byDay[e.day] ??= []).push(e);

  const first = new Date(year, month - 1, 1);
  const startOffset = (first.getDay() + 6) % 7; // lundi = 0
  const total = daysInMonth(month, year);

  const headerRow = DAYS_FR_SHORT.map(d => d.padEnd(CELL_WIDTH)).join('');
  const rows = [headerRow];

  let cells = Array(startOffset).fill(''.padEnd(CELL_WIDTH));
  for (let d = 1; d <= total; d++) {
    const dayEntries = byDay[d] || [];
    const cellText = String(d) + dotFor(dayEntries);
    cells.push(cellText.padEnd(CELL_WIDTH));
    if (cells.length === 7) { rows.push(cells.join('')); cells = []; }
  }
  if (cells.length) {
    while (cells.length < 7) cells.push(''.padEnd(CELL_WIDTH));
    rows.push(cells.join(''));
  }

  const legend = Object.entries(byDay)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([d, es]) => `**${String(d).padStart(2, '0')}** — ${es.map(e => `${DOT[e.type]} ${e.label}`).join(', ')}`)
    .join('\n');

  return { grid: rows.join('\n'), legend: legend || 'Rien de prévu ce mois-ci.', monthLabel: `${MONTHS_FR[month - 1]} ${year}` };
}

module.exports = {
  MONTHS_FR, isLeapYear, daysInMonth,
  parseDayMonth, parseFullDate, parseTime, parseReminder,
  formatDayMonth, formatFullDate, formatDuration,
  todayParts, isBirthdayToday, nextBirthdayDate, daysUntil,
  eventDateTime, isEventToday, isEventStartReached, isReminderDue, isEventPast,
  entriesForDate,
  buildCalendarGrid,
};
