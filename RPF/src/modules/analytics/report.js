// Rapport hebdomadaire posté automatiquement dans un salon choisi depuis le dashboard.
const { EmbedBuilder } = require('discord.js');
const store = require('./store');
const { buildOverview } = require('./overview');
const { error, info } = require('../../utils/helpers');

function msToHuman(ms) {
  if (ms == null) return '—';
  const m = Math.round(ms / 60000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
// Numéro de semaine ISO : clé "2026-W51"
function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  return `${y}-W${String(Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7)).padStart(2, '0')}`;
}

async function sendReport(client, guild, MODULES) {
  const cfg = store.getReport(guild.id);
  const ch = cfg.channelId ? guild.channels.cache.get(cfg.channelId) : null;
  if (!ch || !ch.isTextBased()) throw new Error('Salon du rapport introuvable');
  const o = await buildOverview(client, guild, 7, MODULES);
  const medals = ['🥇', '🥈', '🥉'];
  const e = new EmbedBuilder().setColor(0x7b5cdc).setTitle(`Rapport de la semaine · ${guild.name}`).setTimestamp()
    .addFields(
      { name: 'Messages', value: `${o.messages.total} (moy. ${o.messages.perDay}/jour)`, inline: true },
      { name: 'Membres', value: `${o.server.members} (+${o.members.joins} / −${o.members.leaves})`, inline: true },
      { name: 'Commandes utilisées', value: String(o.commands.total), inline: true },
      { name: 'Tickets', value: `${o.tickets.opened} ouverts, ${o.tickets.closed} traités\nTemps moyen : ${msToHuman(o.tickets.avgCloseMs)}`, inline: true },
      { name: 'Modération', value: `${o.moderation.warnings} avertissements, ${o.moderation.bans} bans, ${o.moderation.kicks} kicks, ${o.moderation.mutes} mutes`, inline: true },
      { name: 'Top 3 XP', value: o.xp.top3.length ? o.xp.top3.map((u, i) => `${medals[i]} **${u.name}** · niveau ${u.level}`).join('\n') : 'Aucun classement' },
    );
  if (o.messages.topChannels[0]) e.addFields({ name: 'Salon le plus actif', value: `#${o.messages.topChannels[0].name} (${o.messages.topChannels[0].count} messages)`, inline: true });
  await ch.send({ embeds: [e], allowedMentions: { parse: [] } });
}

function startReportScheduler(client, MODULES = []) {
  setInterval(async () => {
    const now = new Date();
    for (const gid of store.listGuildIds()) {
      const cfg = store.getReport(gid);
      const guild = client.guilds.cache.get(gid);
      if (!cfg.channelId || !guild) continue;
      const key = weekKey(now);
      if (cfg.lastWeek === key) continue;
      // Jour choisi (0 = dimanche … 6 = samedi) à partir de l'heure choisie
      if (now.getDay() !== cfg.day || now.getHours() < cfg.hour) continue;
      try {
        store.setReport(gid, { lastWeek: key });   // marqué avant l'envoi : jamais deux rapports la même semaine
        await sendReport(client, guild, MODULES);
        info(`Rapport hebdo envoyé (${guild.name})`);
      } catch (err) { error(`Rapport hebdo [${guild.name}] :`, err.message); }
    }
  }, 5 * 60_000).unref();
}

module.exports = { startReportScheduler, sendReport, weekKey };
