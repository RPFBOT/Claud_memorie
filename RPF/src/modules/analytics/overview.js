// Calcule toutes les statistiques de la page Infos (et du rapport hebdo) pour un serveur.
const store = require('./store');
const { getConfig, getTickets, getGiveaways, getPolls, getLeaderboard } = require('../../utils/store');
const modmail = require('../modmail/store');
const calStore = require('../calendar/store');
const rrStore = require('../reactionRoles/store');
const streamStore = require('../streams/store');

const DAY = 86400000;
const PERIODS = [1, 7, 30, 90];

const sum = (arr, f) => arr.reduce((a, x) => a + (f(x) || 0), 0);
function top(map, n) { return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, n); }

async function nameOf(guild, id) {
  const m = guild.members.cache.get(id) || await guild.members.fetch(id).catch(() => null);
  return { id, name: m ? m.displayName : `Membre ${String(id).slice(-4)}`, avatar: m ? m.user.displayAvatarURL({ size: 64 }) : null };
}

async function buildOverview(client, guild, days, MODULES = []) {
  if (!PERIODS.includes(days)) days = 7;
  const since = Date.now() - days * DAY;
  const gid = guild.id;
  const owner = await guild.fetchOwner().catch(() => null);
  const cfg = getConfig(gid);

  // ── Activité suivie (messages, arrivées, départs, commandes, bans…)
  const span = store.getDays(gid, days === 1 ? 2 : days);          // pour 24 h on prend aujourd'hui + hier
  const inPeriod = days === 1 ? span.slice(-1) : span;
  const t = span[span.length - 1];
  const messagesTotal = sum(inPeriod, d => d.m);
  const channels = {};
  const byHour = new Array(24).fill(0);
  const cmds = {};
  for (const d of inPeriod) {
    for (const [c, n] of Object.entries(d.ch || {})) channels[c] = (channels[c] || 0) + n;
    (d.h || []).forEach((n, i) => { byHour[i] += n; });
    for (const [c, n] of Object.entries(d.cmd || {})) cmds[c] = (cmds[c] || 0) + n;
  }
  const series = days === 1
    ? { labels: byHour.map((_, i) => `${i}h`), messages: (t.h || new Array(24).fill(0)), joins: null, leaves: null }
    : { labels: span.map(d => d.label), messages: span.map(d => d.m || 0), joins: span.map(d => d.j || 0), leaves: span.map(d => d.l || 0) };
  const peak = byHour.indexOf(Math.max(...byHour));

  // ── XP
  const board = getLeaderboard(gid);
  const topUsers = await Promise.all(board.slice(0, 10).map(async (u, i) => ({ rank: i + 1, ...(await nameOf(guild, u.userId)), level: u.level, xp: u.xp, messages: u.messages || 0 })));

  // ── Tickets (historique complet disponible)
  const tickets = getTickets(gid);
  const opened = tickets.filter(x => x.createdAt >= since);
  const closed = tickets.filter(x => x.status === 'closed' && x.closedAt >= since);
  const durations = closed.filter(x => x.closedAt && x.createdAt).map(x => x.closedAt - x.createdAt);
  const byCat = {}, byStaff = {};
  for (const x of closed) {
    byCat[x.category || 'Autre'] = (byCat[x.category || 'Autre'] || 0) + 1;
    if (x.closedBy && /^\d+$/.test(x.closedBy)) byStaff[x.closedBy] = (byStaff[x.closedBy] || 0) + 1;
  }
  const staff = await Promise.all(top(byStaff, 5).map(async ([id, n]) => ({ ...(await nameOf(guild, id)), count: n })));
  const tSeries = days === 1 ? null : span.map(d => {
    const [y, m, dd] = d.key.split('-').map(Number);
    const a = new Date(y, m - 1, dd).getTime(), b = a + DAY;
    return { o: tickets.filter(x => x.createdAt >= a && x.createdAt < b).length, c: tickets.filter(x => x.status === 'closed' && x.closedAt >= a && x.closedAt < b).length };
  });

  // ── Modération (les avertissements ont déjà un horodatage)
  const warnList = [];
  const warnedBy = {};
  for (const u of board) for (const w of (u.warnings || [])) { warnList.push({ u: u.userId, ...w }); }
  const warnsPeriod = warnList.filter(w => w.at >= since);
  for (const w of warnsPeriod) warnedBy[w.u] = (warnedBy[w.u] || 0) + 1;
  const topWarned = await Promise.all(top(warnedBy, 3).map(async ([id, n]) => ({ ...(await nameOf(guild, id)), count: n })));

  // ── Communauté
  const gws = getGiveaways(gid), polls = getPolls(gid);
  const streams = Object.values(streamStore.getGuild(gid).entries);
  const bots = guild.members.cache.filter(m => m.user.bot).size;
  const humans = Math.max(0, guild.memberCount - bots);
  const mem = process.memoryUsage();
  const modulesList = MODULES.map(m => ({ key: m.key, label: m.label, enabled: cfg.modules?.[m.key] !== false }));
  const report = store.getReport(gid);

  return {
    days, generatedAt: Date.now(), trackedSince: store.firstDay(gid),
    bot: {
      tag: client.user?.tag, ping: Math.max(0, Math.round(client.ws.ping)), uptimeMs: Math.round(process.uptime() * 1000),
      guildCount: client.guilds.cache.size, commandCount: client.commands?.size || 0,
      memoryMb: Math.round(mem.rss / 1048576), node: process.version, discordjs: require('discord.js').version,
      modules: modulesList,
    },
    server: {
      id: gid, name: guild.name, icon: guild.iconURL({ size: 128 }), owner: owner?.user?.tag || 'Inconnu', createdAt: guild.createdAt,
      members: guild.memberCount, humans, bots, channels: guild.channels.cache.size,
      text: guild.channels.cache.filter(c => c.type === 0).size, voice: guild.channels.cache.filter(c => c.type === 2).size,
      categories: guild.channels.cache.filter(c => c.type === 4).size, roles: guild.roles.cache.size, emojis: guild.emojis.cache.size,
      boosts: guild.premiumSubscriptionCount || 0, tier: guild.premiumTier || 0,
    },
    members: { joins: sum(inPeriod, d => d.j), leaves: sum(inPeriod, d => d.l) },
    messages: {
      total: messagesTotal, today: t.m || 0, perDay: Math.round(messagesTotal / (days === 1 ? 1 : days)),
      series, byHour, peakHour: Math.max(...byHour) > 0 ? peak : null,
      topChannels: top(channels, 6).map(([id, n]) => ({ id, name: guild.channels.cache.get(id)?.name || 'salon supprimé', count: n })),
      allTimeTracked: sum(board, u => u.messages),
    },
    commands: { total: sum(Object.values(cmds), n => n), top: top(cmds, 6).map(([name, count]) => ({ name, count })) },
    xp: {
      members: board.length, top3: topUsers.slice(0, 3), top10: topUsers,
      avgLevel: board.length ? Math.round(sum(board, u => u.level) / board.length * 10) / 10 : 0, maxLevel: board[0]?.level || 0,
    },
    tickets: {
      openNow: tickets.filter(x => x.status === 'open').length, opened: opened.length, closed: closed.length, total: tickets.length,
      avgCloseMs: durations.length ? Math.round(sum(durations, n => n) / durations.length) : null,
      claimedPct: closed.length ? Math.round(closed.filter(x => x.claimedBy).length / closed.length * 100) : null,
      byCategory: top(byCat, 6).map(([name, count]) => ({ name, count })), staff, series: tSeries,
      modmail: { openNow: modmail.listOpenByGuild(gid).length, opened: sum(inPeriod, d => d.mmO), closed: sum(inPeriod, d => d.mmC) },
    },
    moderation: {
      warnings: warnsPeriod.length, automod: warnsPeriod.filter(w => w.by === 'AutoMod').length, warningsTotal: warnList.length,
      bans: sum(inPeriod, d => d.ban), kicks: sum(inPeriod, d => d.kick), mutes: sum(inPeriod, d => d.mute), topWarned,
    },
    community: {
      giveawaysActive: gws.filter(g => !g.ended).length, giveawaysTotal: gws.length,
      pollsActive: polls.filter(p => !p.ended).length, pollsTotal: polls.length,
      streams: streams.length, streamsLive: streams.filter(s => s.isLive).length,
      birthdays: calStore.listBirthdays(gid).length, rrPanels: rrStore.listPanels(gid).length,
    },
    report,
  };
}

module.exports = { buildOverview, PERIODS };
