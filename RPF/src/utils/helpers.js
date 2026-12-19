const { EmbedBuilder } = require('discord.js');

// ─── Embeds ───────────────────────────────────────────────────────────────────
const COLORS = {
  info:    0x5865F2,
  success: 0x57F287,
  warning: 0xFEE75C,
  error:   0xED4245,
  purple:  0xAB68FF,
};

function embed(opts = {}) {
  const e = new EmbedBuilder();
  if (opts.title)       e.setTitle(opts.title);
  if (opts.desc)        e.setDescription(opts.desc);
  if (opts.fields)      e.addFields(opts.fields);
  if (opts.footer)      e.setFooter({ text: opts.footer });
  if (opts.thumb)       e.setThumbnail(opts.thumb);
  if (opts.image)       e.setImage(opts.image);
  if (opts.timestamp)   e.setTimestamp();
  e.setColor(typeof opts.color === 'string' ? COLORS[opts.color] ?? COLORS.info : (opts.color ?? COLORS.info));
  return e;
}

// ─── XP math ─────────────────────────────────────────────────────────────────
function xpForLevel(lvl) { return Math.floor(100 * Math.pow(lvl + 1, 1.5)); }

function addXp(user, amount) {
  user.xp += amount;
  let leveled = false;
  while (user.xp >= xpForLevel(user.level)) {
    user.xp -= xpForLevel(user.level);
    user.level++;
    leveled = true;
  }
  return leveled;
}

function progressBar(cur, max, len = 12) {
  const f = Math.round((cur / max) * len);
  return '█'.repeat(f) + '░'.repeat(len - f);
}

// ─── Template strings ─────────────────────────────────────────────────────────
function fmt(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);
}

// ─── Logging to channel ───────────────────────────────────────────────────────
async function log(guild, event, emb) {
  const { getConfig } = require('./store');
  const cfg = getConfig(guild.id);
  if (!cfg.logs.channel) return;
  if (!cfg.logs.events.includes(event)) return;
  try {
    const ch = guild.channels.cache.get(cfg.logs.channel);
    if (ch) await ch.send({ embeds: [emb] });
  } catch {}
}

// ─── Console logger ───────────────────────────────────────────────────────────
function info(...a)  { console.log(`\x1b[36m[INFO]\x1b[0m`, ...a); }
function ok(...a)    { console.log(`\x1b[32m[OK]\x1b[0m`,   ...a); }
function warn(...a)  { console.log(`\x1b[33m[WARN]\x1b[0m`, ...a); }
function error(...a) { console.log(`\x1b[31m[ERR]\x1b[0m`,  ...a); }

module.exports = { embed, xpForLevel, addXp, progressBar, fmt, log, info, ok, warn, error };
