const { ChannelType, PermissionFlagsBits: P, OverwriteType } = require('discord.js');
const { getConfig, saveConfig } = require('../../utils/store');
const { info } = require('../../utils/helpers');

// ─── Vocabulaire ────────────────────────────────────────────────────────────
//  perm : 'public' (tout le monde écrit) · 'readOnly' (lecture seule)
//         'announce' (staff écrit, membres réagissent) · 'staffOnly' (invisible aux membres)
//         'ticketPanel' (panel de tickets, un seul par plan)
//  kind : 'owner' · 'admin' · 'staff' (modération) · 'member' · 'other'
const PERMS = ['public', 'readOnly', 'announce', 'staffOnly', 'ticketPanel'];
const ROLE_KINDS = ['owner', 'admin', 'staff', 'member', 'other'];
const LIMITS = { categories: 12, channelsPerCategory: 25, channels: 60, roles: 20 };

const ch = (name, type, perm) => ({ name, type, perm });
const T = 'text';
const V = 'voice';

// ─── Modèles prédéfinis ─────────────────────────────────────────────────────
const TEMPLATES = {
  gaming: {
    label: 'Gaming 🎮',
    summary: 'Structure classique pour un serveur de jeux : infos, discussion, salons de jeu, tickets et staff.',
    categories: [
      { name: '📌 INFORMATIONS', channels: [ch('règlement', T, 'readOnly'), ch('annonces', T, 'announce'), ch('rôles', T, 'readOnly')] },
      { name: '💬 GÉNÉRAL', channels: [ch('général', T, 'public'), ch('présentations', T, 'public'), ch('screenshots', T, 'public'), ch('memes', T, 'public')] },
      { name: '🎮 GAMING', channels: [ch('lfg', T, 'public'), ch('Gaming 1', V, 'public'), ch('Gaming 2', V, 'public'), ch('AFK', V, 'public')] },
      { name: '🎫 TICKETS', channels: [ch('ouvrir-un-ticket', T, 'ticketPanel')] },
      { name: '⚙️ STAFF', channels: [ch('staff-chat', T, 'staffOnly'), ch('logs', T, 'staffOnly'), ch('sanctions', T, 'staffOnly')] },
    ],
    roles: [
      { name: '👑 Propriétaire', color: '#FFD700', kind: 'owner' },
      { name: '🛡️ Admin', color: '#FF4444', kind: 'admin' },
      { name: '🔨 Modérateur', color: '#FF8800', kind: 'staff' },
      { name: '🎮 Joueur', color: '#00AAFF', kind: 'member' },
      { name: '🆕 Nouveau', color: '#888888', kind: 'other' },
      { name: '🤖 Bot', color: '#5865F2', kind: 'other' },
    ],
  },
  community: {
    label: 'Communauté 👥',
    summary: 'Serveur communautaire généraliste : bienvenue, discussion, créativité, vocaux, tickets et staff.',
    categories: [
      { name: '📌 BIENVENUE', channels: [ch('règlement', T, 'readOnly'), ch('annonces', T, 'announce'), ch('bienvenue', T, 'readOnly')] },
      { name: '💬 DISCUSSION', channels: [ch('général', T, 'public'), ch('off-topic', T, 'public'), ch('humour', T, 'public')] },
      { name: '🎨 CRÉATIVITÉ', channels: [ch('art', T, 'public'), ch('musique', T, 'public'), ch('projets', T, 'public')] },
      { name: '🎙️ VOCAL', channels: [ch('Discussion 1', V, 'public'), ch('Discussion 2', V, 'public'), ch('AFK', V, 'public')] },
      { name: '🎫 TICKETS', channels: [ch('ouvrir-un-ticket', T, 'ticketPanel')] },
      { name: '⚙️ STAFF', channels: [ch('staff-chat', T, 'staffOnly'), ch('logs', T, 'staffOnly')] },
    ],
    roles: [
      { name: '👑 Propriétaire', color: '#FFD700', kind: 'owner' },
      { name: '🛡️ Admin', color: '#FF4444', kind: 'admin' },
      { name: '🔨 Modérateur', color: '#FF8800', kind: 'staff' },
      { name: '⭐ VIP', color: '#FFAA00', kind: 'other' },
      { name: '👤 Membre', color: '#00CC88', kind: 'member' },
      { name: '🆕 Nouveau', color: '#888888', kind: 'other' },
    ],
  },
  business: {
    label: 'Business 💼',
    summary: 'Serveur pro / équipe : organisation, communication, projets, réunions, tickets et management.',
    categories: [
      { name: '📋 ORGANISATION', channels: [ch('annonces', T, 'announce'), ch('règles', T, 'readOnly'), ch('ressources', T, 'readOnly')] },
      { name: '💬 COMMUNICATION', channels: [ch('général', T, 'public'), ch('idées', T, 'public'), ch('feedback', T, 'public')] },
      { name: '🔧 PROJETS', channels: [ch('dev', T, 'public'), ch('design', T, 'public'), ch('marketing', T, 'public')] },
      { name: '📞 RÉUNIONS', channels: [ch('Réunion', V, 'public'), ch('Bureau', V, 'public')] },
      { name: '🎫 TICKETS', channels: [ch('ouvrir-un-ticket', T, 'ticketPanel')] },
      { name: '🔒 MANAGEMENT', channels: [ch('direction', T, 'staffOnly'), ch('logs', T, 'staffOnly')] },
    ],
    roles: [
      { name: '👑 CEO', color: '#FFD700', kind: 'owner' },
      { name: '🏢 Manager', color: '#FF4444', kind: 'admin' },
      { name: '💻 Dev', color: '#0088FF', kind: 'other' },
      { name: '🎨 Designer', color: '#FF66AA', kind: 'other' },
      { name: '📊 Marketing', color: '#FF8800', kind: 'other' },
      { name: '👤 Employé', color: '#888888', kind: 'member' },
    ],
  },
};

const clone = o => JSON.parse(JSON.stringify(o));
const getTemplate = key => (TEMPLATES[key] ? clone(TEMPLATES[key]) : null);
const listTemplates = () => Object.entries(TEMPLATES).map(([key, t]) => ({ key, label: t.label, plan: clone(t) }));

// ─── Validation / normalisation (indispensable : le plan peut venir de l'IA ou du navigateur) ──
const cleanName = (v, max = 100) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const textChannelName = v => cleanName(v).toLowerCase().replace(/\s/g, '-').replace(/-{2,}/g, '-');

function validatePlan(raw, { allowEmpty = false } = {}) {
  if (!raw || typeof raw !== 'object') throw new Error('Plan invalide.');
  const cats = Array.isArray(raw.categories) ? raw.categories : [];
  const roles = Array.isArray(raw.roles) ? raw.roles : [];
  if (cats.length > LIMITS.categories) throw new Error(`Trop de catégories (max ${LIMITS.categories}).`);
  if (roles.length > LIMITS.roles) throw new Error(`Trop de rôles (max ${LIMITS.roles}).`);

  let total = 0;
  let ticketPanels = 0;
  const categories = cats.map((c, i) => {
    const catName = cleanName(c?.name);
    if (!catName) throw new Error(`La catégorie n°${i + 1} n'a pas de nom.`);
    const chans = Array.isArray(c.channels) ? c.channels : [];
    if (chans.length > LIMITS.channelsPerCategory) throw new Error(`Trop de salons dans « ${catName} » (max ${LIMITS.channelsPerCategory}).`);
    const channels = chans.map(x => {
      const type = x?.type === V || x?.type === ChannelType.GuildVoice ? V : T;
      const name = type === T ? textChannelName(x?.name) : cleanName(x?.name);
      if (!name) throw new Error(`Un salon de « ${catName} » n'a pas de nom.`);
      let perm = PERMS.includes(x?.perm) ? x.perm : 'public';
      if (type === V && perm !== 'staffOnly') perm = 'public';
      if (perm === 'ticketPanel' && ++ticketPanels > 1) perm = 'readOnly';
      total++;
      return { name, type, perm };
    });
    return { name: catName, channels };
  });
  if (total > LIMITS.channels) throw new Error(`Trop de salons au total (max ${LIMITS.channels}).`);

  const rolesOut = roles.map((r, i) => {
    const name = cleanName(r?.name);
    if (!name) throw new Error(`Le rôle n°${i + 1} n'a pas de nom.`);
    const color = /^#[0-9a-f]{6}$/i.test(r?.color) ? r.color.toUpperCase() : '#99AAB5';
    const kind = ROLE_KINDS.includes(r?.kind) ? r.kind : (r?.admin ? 'admin' : 'other');
    return { name, color, kind };
  });

  if (!allowEmpty && !categories.length && !rolesOut.length) throw new Error('Le plan est vide.');
  return { summary: cleanName(raw.summary, 600), categories, roles: rolesOut };
}

// ─── Permissions d'un salon ─────────────────────────────────────────────────
const STAFF_TEXT = [P.ViewChannel, P.SendMessages, P.ManageMessages, P.EmbedLinks, P.AttachFiles, P.AddReactions, P.ReadMessageHistory];
const STAFF_VOICE = [P.ViewChannel, P.Connect, P.Speak];

function buildOverwrites(perm, type, { everyoneId, staffIds, botId }) {
  const allow = type === V ? STAFF_VOICE : STAFF_TEXT;
  const staff = staffIds.map(id => ({ id, type: OverwriteType.Role, allow }));
  const bot = botId ? [{ id: botId, type: OverwriteType.Member, allow }] : [];
  const everyone = o => ({ id: everyoneId, type: OverwriteType.Role, ...o });

  if (type === V) return perm === 'staffOnly' ? [everyone({ deny: [P.ViewChannel] }), ...staff, ...bot] : [];

  switch (perm) {
    case 'announce':
    case 'ticketPanel':
      return [everyone({ allow: [P.ViewChannel, P.AddReactions, P.ReadMessageHistory], deny: [P.SendMessages] }), ...staff, ...bot];
    case 'readOnly':
      return [everyone({ allow: [P.ViewChannel, P.ReadMessageHistory], deny: [P.SendMessages, P.AddReactions] }), ...staff, ...bot];
    case 'staffOnly':
      return [everyone({ deny: [P.ViewChannel] }), ...staff, ...bot];
    default:
      return [everyone({ allow: [P.ViewChannel, P.SendMessages, P.AddReactions, P.ReadMessageHistory, P.EmbedLinks, P.AttachFiles] })];
  }
}

const permIcon = perm => ({ announce: '📢', readOnly: '👁️', public: '💬', staffOnly: '🔒', ticketPanel: '🎫' }[perm] ?? '❓');

// ─── Description textuelle d'un serveur (pour les suggestions IA) ───────────
function describeGuild(guild) {
  const isChan = c => c.type === ChannelType.GuildText || c.type === ChannelType.GuildVoice;
  const label = c => `${c.name} (${c.type === ChannelType.GuildVoice ? 'voice' : 'text'})`;
  const byPos = (a, b) => a.position - b.position;
  const lines = [];
  for (const cat of guild.channels.cache.filter(c => c.type === ChannelType.GuildCategory).sort(byPos).values()) {
    const kids = guild.channels.cache.filter(c => c.parentId === cat.id && isChan(c)).sort(byPos).map(label);
    lines.push(`- ${cat.name} : ${kids.join(', ') || '(vide)'}`);
  }
  const orphans = guild.channels.cache.filter(c => !c.parentId && isChan(c)).sort(byPos).map(label);
  if (orphans.length) lines.push(`- (sans catégorie) : ${orphans.join(', ')}`);
  const roles = guild.roles.cache.filter(r => r.id !== guild.id && !r.managed).sort((a, b) => b.position - a.position).map(r => r.name);
  return `Catégories et salons :\n${lines.join('\n') || '(aucun)'}\n\nRôles : ${roles.join(', ') || '(aucun)'}`.slice(0, 6000);
}

// ─── Construction ───────────────────────────────────────────────────────────
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function sendTicketPanel(channel, guildId, result) {
  try {
    await require('../tickets/handler').sendPanel(channel, guildId);
    info(`Panel ticket envoyé dans #${channel.name}`);
  } catch (e) {
    result.errors.push(`Panel de tickets : ${e.message}`);
  }
}

function inferExistingStaffRoles(guild) {
  const bits = [P.Administrator, P.ManageGuild, P.ModerateMembers, P.KickMembers, P.BanMembers, P.ManageMessages];
  return guild.roles.cache.filter(r => r.id !== guild.id && !r.managed && r.permissions.any(bits)).map(r => r.id);
}

async function buildServer(guild, plan, { configure = true } = {}) {
  const result = {
    createdRoles: [], reusedRoles: [], createdCategories: [], reusedCategories: [],
    createdChannels: [], skippedChannels: [], configured: [], errors: [],
  };

  const newChannels = plan.categories.reduce((n, c) => n + 1 + c.channels.length, 0);
  if (guild.channels.cache.size + newChannels > 500) throw new Error('Trop de salons : la limite Discord de 500 serait dépassée.');
  if (guild.roles.cache.size + plan.roles.length > 250) throw new Error('Trop de rôles : la limite Discord de 250 serait dépassée.');

  // 1. Rôles (réutilise ceux qui existent déjà avec le même nom)
  const staffIds = new Set(inferExistingStaffRoles(guild));
  let supportRoleId = null;
  let adminFallbackId = null;
  for (const r of plan.roles) {
    let role = guild.roles.cache.find(x => x.name === r.name);
    if (role) {
      result.reusedRoles.push(r.name);
    } else {
      try {
        role = await guild.roles.create({
          name: r.name, color: r.color, hoist: r.kind !== 'other',
          mentionable: !(r.kind === 'owner' || r.kind === 'admin'), reason: 'Bot Setup',
        });
        result.createdRoles.push(r.name);
        info(`Rôle créé : ${r.name}`);
        await sleep(300);
      } catch (e) {
        result.errors.push(`Rôle ${r.name} : ${e.message}`);
        continue;
      }
    }
    if (['owner', 'admin', 'staff'].includes(r.kind)) staffIds.add(role.id);
    if (r.kind === 'staff' && !supportRoleId) supportRoleId = role.id;
    if (r.kind === 'admin' && !adminFallbackId) adminFallbackId = role.id;
  }
  supportRoleId = supportRoleId ?? adminFallbackId;

  // 2. Catégories et salons (réutilise l'existant, ne crée pas de doublons)
  const everyoneId = guild.roles.everyone.id;
  const me = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
  const botId = me?.id ?? guild.client?.user?.id ?? null;
  const ids = {};

  for (const cat of plan.categories) {
    let category = guild.channels.cache.find(c => c.type === ChannelType.GuildCategory && c.name === cat.name);
    if (category) {
      result.reusedCategories.push(cat.name);
    } else {
      try {
        category = await guild.channels.create({ name: cat.name, type: ChannelType.GuildCategory, reason: 'Bot Setup' });
        result.createdCategories.push(cat.name);
        await sleep(300);
      } catch (e) {
        result.errors.push(`Catégorie ${cat.name} : ${e.message}`);
        continue;
      }
    }

    for (const c of cat.channels) {
      const chType = c.type === V ? ChannelType.GuildVoice : ChannelType.GuildText;
      let channel = guild.channels.cache.find(x => x.parentId === category.id && x.type === chType && x.name === c.name);
      if (channel) {
        result.skippedChannels.push(c.name);
      } else {
        try {
          channel = await guild.channels.create({
            name: c.name, type: chType, parent: category.id, reason: 'Bot Setup',
            permissionOverwrites: buildOverwrites(c.perm, c.type, { everyoneId, staffIds: [...staffIds], botId }),
          });
          result.createdChannels.push(c.name);
          info(`Salon créé : #${c.name} [${c.perm}]`);
          await sleep(300);
          if (c.perm === 'ticketPanel') {
            await sleep(500);
            await sendTicketPanel(channel, guild.id, result);
          }
        } catch (e) {
          result.errors.push(`Salon ${c.name} : ${e.message}`);
          continue;
        }
      }
      if (c.type === T) {
        if (!ids.logs && /log/.test(c.name)) ids.logs = channel.id;
        if (!ids.welcome && /bienvenue|welcome/.test(c.name)) ids.welcome = channel.id;
        if (!ids.general && /^(général|general)$/.test(c.name)) ids.general = channel.id;
      }
    }
  }

  // 3. Config du bot (seulement ce qui n'est pas déjà configuré)
  if (configure) {
    try {
      const cfg = getConfig(guild.id);
      cfg.logs ??= {};
      cfg.welcome ??= {};
      cfg.tickets ??= {};
      if (ids.logs && !cfg.logs.channel) { cfg.logs.channel = ids.logs; cfg.logs.enabled = true; result.configured.push('logs'); }
      const welcomeId = ids.welcome ?? ids.general;
      if (welcomeId && !cfg.welcome.channel) { cfg.welcome.channel = welcomeId; result.configured.push('bienvenue'); }
      if (ids.logs && !cfg.tickets.logChannel) { cfg.tickets.logChannel = ids.logs; result.configured.push('logs tickets'); }
      if (supportRoleId && !cfg.tickets.supportRole) { cfg.tickets.supportRole = supportRoleId; result.configured.push('rôle support'); }
      saveConfig(cfg);
    } catch (e) {
      result.errors.push(`Config : ${e.message}`);
    }
  }

  return result;
}

module.exports = {
  PERMS, ROLE_KINDS, LIMITS,
  getTemplate, listTemplates, validatePlan, buildOverwrites, buildServer, describeGuild, permIcon,
};
