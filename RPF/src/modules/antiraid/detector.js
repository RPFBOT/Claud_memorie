// Détection de vague d'arrivées (raid) et réaction configurable.
const { EmbedBuilder, PermissionFlagsBits } = require('discord.js');
const store = require('./store');
const { getConfig } = require('../../utils/store');

const joins = new Map();    // guildId -> [{ id, ts }]
const episodes = new Map(); // guildId -> { until, total, acted, failed, names }

const ACTION_LABEL = { alert: 'Alerte seulement', timeout: 'Mise en sourdine', kick: 'Expulsion', ban: 'Bannissement' };
const clean = s => String(s || '').replace(/[`*_~|<>@\\]/g, '').slice(0, 32) || 'inconnu';

function logChannel(guild, cfg) {
  const id = cfg.logChannelId || getConfig(guild.id)?.logs?.channel;
  return id ? guild.channels.cache.get(id) || null : null;
}

async function send(guild, cfg, embed, ping) {
  const ch = logChannel(guild, cfg);
  if (!ch) { console.warn('[Anti-raid] Aucun salon de logs configuré sur', guild.name); return false; }
  const content = ping && cfg.pingRoleId ? `<@&${cfg.pingRoleId}>` : undefined;
  try {
    await ch.send({ content, embeds: [embed], allowedMentions: { roles: cfg.pingRoleId ? [cfg.pingRoleId] : [], users: [], parse: [] } });
    return true;
  } catch (err) { console.error('[Anti-raid] Envoi du log impossible :', err.message); return false; }
}

async function punish(member, cfg) {
  const me = member.guild.members.me;
  try {
    if (cfg.action === 'timeout') {
      if (!me?.permissions.has(PermissionFlagsBits.ModerateMembers)) throw new Error('permission manquante');
      await member.timeout(cfg.timeoutMinutes * 60_000, 'Anti-raid');
    } else if (cfg.action === 'kick') {
      await member.kick('Anti-raid');
    } else if (cfg.action === 'ban') {
      await member.ban({ reason: 'Anti-raid', deleteMessageSeconds: 0 });
    } else return null;
    return true;
  } catch { return false; }
}

async function onJoin(member, now = Date.now()) {
  if (!member?.guild || member.user?.bot) return;
  const guild = member.guild;
  const cfg = store.get(guild.id);
  if (getConfig(guild.id)?.modules?.antiraid === false || !cfg.enabled) return;

  // Fenêtre glissante
  const list = (joins.get(guild.id) || []).filter(j => now - j.ts <= cfg.windowSec * 1000);
  list.push({ id: member.id, ts: now, name: member.user?.username });
  joins.set(guild.id, list);

  let ep = episodes.get(guild.id);
  if (ep && now > ep.until) { episodes.delete(guild.id); ep = null; }

  const ageDays = member.user?.createdTimestamp ? (now - member.user.createdTimestamp) / 86_400_000 : null;
  const young = cfg.minAccountAgeDays > 0 && ageDays !== null && ageDays < cfg.minAccountAgeDays;

  // Raid en cours : on applique l'action à chaque nouvel arrivant
  if (ep) {
    ep.until = now + cfg.windowSec * 1000 * 2;
    ep.total++;
    ep.names.push(clean(member.user?.username));
    const res = await punish(member, cfg);
    if (res === true) ep.acted++; else if (res === false) ep.failed++;
    return;
  }

  // Nouveau raid ?
  if (list.length >= cfg.joinCount) {
    ep = { until: now + cfg.windowSec * 1000 * 2, total: list.length, acted: 0, failed: 0, names: list.map(j => clean(j.name)), startedAt: now };
    episodes.set(guild.id, ep);
    for (const j of list) {
      const m = guild.members.cache.get(j.id) || (j.id === member.id ? member : null);
      if (!m) continue;
      const res = await punish(m, cfg);
      if (res === true) ep.acted++; else if (res === false) ep.failed++;
    }
    const embed = new EmbedBuilder()
      .setColor(0xe5627f)
      .setTitle('Raid probable détecté')
      .setDescription(`${list.length} arrivées en ${cfg.windowSec} secondes (seuil : ${cfg.joinCount}).`)
      .addFields(
        { name: 'Réaction', value: ACTION_LABEL[cfg.action], inline: true },
        { name: 'Membres concernés', value: String(list.length), inline: true },
        ...(cfg.action !== 'alert' ? [{ name: 'Appliquée', value: `${ep.acted} réussie(s), ${ep.failed} échec(s)`, inline: true }] : []),
        { name: 'Comptes', value: ep.names.slice(0, 10).join(', ') || 'inconnu' },
      )
      .setTimestamp();
    store.addIncident(guild.id, { ts: now, count: list.length, action: cfg.action, acted: ep.acted, failed: ep.failed, names: ep.names.slice(0, 10), kind: 'raid' });
    await send(guild, cfg, embed, true);
    return;
  }

  // Compte récent (hors raid) : simple signalement
  if (young) {
    const embed = new EmbedBuilder()
      .setColor(0xe0a24a)
      .setTitle('Compte récent')
      .setDescription(`${clean(member.user?.username)} a rejoint avec un compte créé il y a ${Math.floor(ageDays)} jour(s) (seuil : ${cfg.minAccountAgeDays}).`)
      .setTimestamp();
    store.addIncident(guild.id, { ts: now, count: 1, action: 'alert', acted: 0, failed: 0, names: [clean(member.user?.username)], kind: 'young' });
    await send(guild, cfg, embed, false);
  }
}

// Message de contrôle envoyé depuis le site ou /antiraid test
async function sendTest(guild) {
  const cfg = store.get(guild.id);
  const embed = new EmbedBuilder().setColor(0x7b5cdc).setTitle('Test anti-raid')
    .setDescription('Ce message confirme que les logs anti-raid arrivent bien dans ce salon.').setTimestamp();
  return send(guild, cfg, embed, false);
}

function _reset() { joins.clear(); episodes.clear(); }

module.exports = { onJoin, sendTest, _reset, ACTION_LABEL };
