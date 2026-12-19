const {
  ChannelType, PermissionFlagsBits: P, OverwriteType, MessageFlags,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, AttachmentBuilder,
} = require('discord.js');
const { randomUUID } = require('crypto');
const { getConfig, saveConfig, getTickets, saveTicket } = require('../../utils/store');
const { embed } = require('../../utils/helpers');

const EPHEMERAL = { flags: MessageFlags.Ephemeral };
const ANNOUNCEMENT_TYPE = 5;

// ─── Valeurs par défaut & limites ───────────────────────────────────────────
const LIMITS = { categories: 25, title: 256, description: 4000, footer: 2048, placeholder: 150, label: 80, catDescription: 100, message: 1500, maxOpen: 10 };
const DEFAULT_COLOR = '#5865F2';
const DEFAULT_PANEL = {
  title: '🎫 Support — Ouvrir un ticket',
  description: 'Choisis une option ci-dessous pour ouvrir un ticket.\nNotre équipe te répondra dans les plus brefs délais.',
  footer: '',
  color: DEFAULT_COLOR,
  placeholder: '📂 Choisis une catégorie',
  mode: 'menu',
};
const DEFAULT_CATEGORIES = [
  { id: 'support',      label: 'Support',       description: "Besoin d'aide ou d'un renseignement", emoji: '🛠️' },
  { id: 'signalement',  label: 'Signalement',   description: 'Signaler un problème ou un comportement', emoji: '🚨' },
  { id: 'autre',        label: 'Autre demande', description: 'Toute autre question', emoji: '📩' },
];
const DEFAULT_WELCOME = 'Bonjour {user} !\nDécris ta demande, notre équipe te répondra rapidement.';

// ─── Petits utilitaires ─────────────────────────────────────────────────────
const cleanLine = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanText = (v, max) => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const slugId = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9_-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-|-$/g, '').slice(0, 32);
const clampInt = (v, min, max, def) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
};
const colorInt = hex => (parseInt(String(hex || DEFAULT_COLOR).replace('#', ''), 16) || 0x5865F2);
const fillTemplate = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

const CUSTOM_EMOJI = /^<a?:\w{2,32}:\d{17,20}>$/;
const UNICODE_EMOJI = /^(?:\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic}|[\u{E0020}-\u{E007F}])*)$/u;
const isValidEmoji = e => CUSTOM_EMOJI.test(e) || UNICODE_EMOJI.test(e);

// ─── Lecture de la config (avec valeurs par défaut) ─────────────────────────
function normalizeStored(t = {}) {
  const panel = { ...DEFAULT_PANEL, ...(t.panel || {}) };
  const rawCats = Array.isArray(t.categories) ? t.categories : DEFAULT_CATEGORIES;
  const used = new Set();
  const categories = rawCats.slice(0, LIMITS.categories).map((c, i) => {
    let id = slugId(c.id) || `c${i}`; // anciennes catégories sans id : c0, c1... (stable tant qu'on ne réordonne pas)
    const base = id;
    let n = 2;
    while (used.has(id)) id = `${base.slice(0, 28)}-${n++}`;
    used.add(id);
    return {
      id,
      label: cleanLine(c.label, LIMITS.label) || `Option ${i + 1}`,
      description: cleanLine(c.description, LIMITS.catDescription),
      emoji: c.emoji || '',
      roleId: c.roleId || null,
      parentId: c.parentId || null,
      message: c.message || '',
    };
  });
  return {
    panelChannel: t.panelChannel || null,
    panelMessageId: t.panelMessageId || null,
    panelMessageChannel: t.panelMessageChannel || null,
    panel, categories,
    supportRole: t.supportRole || null,
    logChannel: t.logChannel || null,
    parentId: t.parentId || null,
    maxOpenPerUser: clampInt(t.maxOpenPerUser, 1, LIMITS.maxOpen, 1),
    claimEnabled: t.claimEnabled !== false,
    transcript: t.transcript !== false,
    pingSupport: t.pingSupport !== false,
    welcomeMessage: t.welcomeMessage ?? DEFAULT_WELCOME,
  };
}

function getTicketConfig(guildId) {
  return normalizeStored(getConfig(guildId).tickets || {});
}

// ─── Validation d'une config reçue (dashboard / API) ────────────────────────
function checkRole(guild, id, what) {
  if (!id) return null;
  if (guild && !guild.roles.cache.has(id)) throw new Error(`${what} : rôle introuvable.`);
  return String(id);
}
function checkChannel(guild, id, what, types) {
  if (!id) return null;
  if (guild) {
    const c = guild.channels.cache.get(id);
    if (!c || !types.includes(c.type)) throw new Error(`${what} : salon introuvable ou invalide.`);
  }
  return String(id);
}

function sanitizeConfig(input, guild) {
  if (!input || typeof input !== 'object') throw new Error('Configuration invalide.');
  const p = input.panel || {};
  const textTypes = [ChannelType.GuildText, ANNOUNCEMENT_TYPE];
  const catTypes = [ChannelType.GuildCategory];

  const panel = {
    title: p.title === undefined ? DEFAULT_PANEL.title : cleanLine(p.title, LIMITS.title),
    description: p.description === undefined ? DEFAULT_PANEL.description : cleanText(p.description, LIMITS.description),
    footer: cleanLine(p.footer, LIMITS.footer),
    color: /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color.toUpperCase() : DEFAULT_COLOR,
    placeholder: cleanLine(p.placeholder ?? DEFAULT_PANEL.placeholder, LIMITS.placeholder),
    mode: p.mode === 'buttons' ? 'buttons' : 'menu',
  };
  if (!panel.title && !panel.description) throw new Error('Le panel doit avoir un titre ou une description.');

  const rawCats = Array.isArray(input.categories) ? input.categories : [];
  if (rawCats.length < 1) throw new Error('Ajoute au moins une option au panel.');
  if (rawCats.length > LIMITS.categories) throw new Error(`Trop d'options (max ${LIMITS.categories}).`);

  const used = new Set();
  const categories = rawCats.map((c, i) => {
    const label = cleanLine(c?.label, LIMITS.label);
    if (!label) throw new Error(`L'option n°${i + 1} n'a pas de nom.`);
    const emoji = String(c?.emoji ?? '').trim();
    if (emoji && !isValidEmoji(emoji)) throw new Error(`Emoji invalide pour l'option « ${label} » (utilise un vrai emoji, ou <:nom:id> pour un emoji du serveur).`);
    let id = slugId(c?.id) || slugId(label) || `option-${i + 1}`;
    const base = id;
    let n = 2;
    while (used.has(id)) id = `${base.slice(0, 28)}-${n++}`;
    used.add(id);
    return {
      id, label,
      description: cleanLine(c?.description, LIMITS.catDescription),
      emoji,
      roleId: checkRole(guild, c?.roleId, `Option « ${label} »`),
      parentId: checkChannel(guild, c?.parentId, `Option « ${label} » (catégorie Discord)`, catTypes),
      message: cleanText(c?.message, LIMITS.message),
    };
  });

  return {
    panelChannel: checkChannel(guild, input.panelChannel, 'Salon du panel', textTypes),
    panel, categories,
    supportRole: checkRole(guild, input.supportRole, 'Rôle support'),
    logChannel: checkChannel(guild, input.logChannel, 'Salon de logs', textTypes),
    parentId: checkChannel(guild, input.parentId, 'Catégorie Discord par défaut', catTypes),
    maxOpenPerUser: clampInt(input.maxOpenPerUser, 1, LIMITS.maxOpen, 1),
    claimEnabled: input.claimEnabled !== false,
    transcript: input.transcript !== false,
    pingSupport: input.pingSupport !== false,
    welcomeMessage: cleanText(input.welcomeMessage ?? DEFAULT_WELCOME, LIMITS.message),
  };
}

// Sauvegarde fusionnée : les champs absents de `input` gardent leur valeur actuelle.
function saveTicketConfig(guild, input) {
  const cfg = getConfig(guild.id);
  const current = normalizeStored(cfg.tickets || {});
  const merged = { ...current, ...(input || {}), panel: { ...current.panel, ...(input?.panel || {}) } };
  const clean = sanitizeConfig(merged, guild);
  cfg.tickets = { ...(cfg.tickets || {}), ...clean }; // panelMessageId & co sont conservés
  saveConfig(cfg);
  return normalizeStored(cfg.tickets);
}

// ─── Panel : message + composants ───────────────────────────────────────────
function buildPanelPayload(tc) {
  const { panel, categories } = tc;
  const e = embed({ title: panel.title, desc: panel.description, footer: panel.footer, color: colorInt(panel.color) });

  let components;
  if (panel.mode === 'buttons') {
    components = [];
    for (let i = 0; i < categories.length; i += 5) {
      const row = new ActionRowBuilder();
      for (const c of categories.slice(i, i + 5)) {
        const b = new ButtonBuilder().setCustomId(`ticket_open_${c.id}`).setLabel(c.label).setStyle(ButtonStyle.Primary);
        if (c.emoji) b.setEmoji(c.emoji);
        row.addComponents(b);
      }
      components.push(row);
    }
  } else {
    const menu = new StringSelectMenuBuilder()
      .setCustomId('ticket_open')
      .setPlaceholder(panel.placeholder || DEFAULT_PANEL.placeholder)
      .addOptions(categories.map(c => {
        const o = { label: c.label, value: c.id };
        if (c.description) o.description = c.description;
        if (c.emoji) o.emoji = c.emoji;
        return o;
      }));
    components = [new ActionRowBuilder().addComponents(menu)];
  }
  return { embeds: [e], components };
}

async function publishPanel(guild) {
  const cfg = getConfig(guild.id);
  cfg.tickets ??= {};
  const tc = normalizeStored(cfg.tickets);

  if (!tc.panelChannel) throw new Error("Choisis d'abord le salon où afficher le panel.");
  if (!tc.categories.length) throw new Error('Ajoute au moins une option au panel.');

  const channel = guild.channels.cache.get(tc.panelChannel) ?? await guild.channels.fetch(tc.panelChannel).catch(() => null);
  if (!channel || ![ChannelType.GuildText, ANNOUNCEMENT_TYPE].includes(channel.type)) {
    throw new Error('Le salon du panel est introuvable ou invalide.');
  }
  const perms = guild.members.me ? channel.permissionsFor?.(guild.members.me) : null;
  if (perms && !perms.has([P.ViewChannel, P.SendMessages, P.EmbedLinks])) {
    throw new Error("Le bot ne peut pas écrire dans ce salon (il lui faut : voir le salon, envoyer des messages, intégrer des liens).");
  }

  const payload = buildPanelPayload(tc);
  let message = null;
  let updated = false;
  if (tc.panelMessageId && tc.panelMessageChannel === channel.id) {
    message = await channel.messages.fetch(tc.panelMessageId).catch(() => null);
  }
  if (message) {
    await message.edit(payload);
    updated = true;
  } else {
    // Le panel a changé de salon : on retire l'ancien (au mieux, sans bloquer)
    if (tc.panelMessageId && tc.panelMessageChannel && tc.panelMessageChannel !== channel.id) {
      try {
        const oldCh = guild.channels.cache.get(tc.panelMessageChannel) ?? await guild.channels.fetch(tc.panelMessageChannel).catch(() => null);
        const oldMsg = oldCh ? await oldCh.messages.fetch(tc.panelMessageId).catch(() => null) : null;
        if (oldMsg) await oldMsg.delete();
      } catch {}
    }
    message = await channel.send(payload);
  }

  cfg.tickets.panelMessageId = message.id;
  cfg.tickets.panelMessageChannel = channel.id;
  saveConfig(cfg);
  return { channelId: channel.id, messageId: message.id, updated, url: `https://discord.com/channels/${guild.id}/${channel.id}/${message.id}` };
}

async function getPanelStatus(guild) {
  const tc = getTicketConfig(guild.id);
  if (!tc.panelMessageId || !tc.panelMessageChannel) return { published: false };
  const ch = guild.channels.cache.get(tc.panelMessageChannel) ?? await guild.channels.fetch(tc.panelMessageChannel).catch(() => null);
  const msg = ch ? await ch.messages.fetch(tc.panelMessageId).catch(() => null) : null;
  if (!msg) return { published: false };
  return { published: true, channelId: ch.id, messageId: msg.id, url: `https://discord.com/channels/${guild.id}/${ch.id}/${msg.id}` };
}

// Retire le panel du salon (interrupteur ON/OFF du dashboard) sans toucher au
// reste de la config : catégories, message, rôles... restent intacts pour la
// prochaine publication.
async function unpublishPanel(guild) {
  const cfg = getConfig(guild.id);
  cfg.tickets ??= {};
  const tc = normalizeStored(cfg.tickets);

  if (tc.panelMessageId && tc.panelMessageChannel) {
    try {
      const ch = guild.channels.cache.get(tc.panelMessageChannel) ?? await guild.channels.fetch(tc.panelMessageChannel).catch(() => null);
      const msg = ch ? await ch.messages.fetch(tc.panelMessageId).catch(() => null) : null;
      if (msg) await msg.delete();
    } catch {}
  }

  cfg.tickets.panelMessageId = null;
  cfg.tickets.panelMessageChannel = null;
  saveConfig(cfg);
  return { published: false };
}

// Compatibilité : /config tickets et le wizard /setup appellent sendPanel(channel, guildId)
async function sendPanel(channel, guildId) {
  const cfg = getConfig(guildId);
  cfg.tickets ??= {};
  cfg.tickets.panelChannel = channel.id;
  saveConfig(cfg);
  return publishPanel(channel.guild);
}

// ─── Aides pour les interactions ────────────────────────────────────────────
const creating = new Set(); // évite deux tickets créés par un double-clic

function findCategory(tc, key) {
  return tc.categories.find(c => c.id === key)
    ?? (/^\d+$/.test(String(key)) ? tc.categories[Number(key)] : undefined); // anciens panels : valeur = index
}

function isStaff(member, tc, cat) {
  const p = member.permissions;
  if (p.has(P.Administrator) || p.has(P.ManageChannels)) return true;
  const roleId = cat?.roleId || tc.supportRole;
  return !!roleId && member.roles.cache.has(roleId);
}

function buildTicketButtons({ claimEnabled, claimedBy }) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ticket_close').setLabel('Fermer').setEmoji('🔒').setStyle(ButtonStyle.Danger),
  );
  if (claimEnabled) {
    row.addComponents(claimedBy
      ? new ButtonBuilder().setCustomId('ticket_claim').setLabel('Pris en charge').setEmoji('✅').setStyle(ButtonStyle.Secondary).setDisabled(true)
      : new ButtonBuilder().setCustomId('ticket_claim').setLabel('Prendre en charge').setEmoji('✋').setStyle(ButtonStyle.Primary));
  }
  return row;
}

function channelNameFor(cat, user) {
  const slug = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-|-$/g, '');
  return `${slug(cat.label) || 'ticket'}-${slug(user.username) || String(user.id).slice(-4)}`.slice(0, 90);
}

async function sendLog(guild, tc, payload) {
  if (!tc.logChannel) return;
  try {
    const ch = guild.channels.cache.get(tc.logChannel) ?? await guild.channels.fetch(tc.logChannel).catch(() => null);
    if (ch) await ch.send(payload);
  } catch {}
}

function msToHuman(ms) {
  const d = Math.floor(ms / 86400000);
  const h = Math.floor((ms % 86400000) / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (d > 0) return `${d}j ${h}h`;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

// Tickets "ouverts" d'un membre dont le salon existe encore (les fantômes sont refermés)
async function getLiveOpenTickets(guild, userId) {
  const live = [];
  for (const t of getTickets(guild.id).filter(x => x.userId === userId && x.status === 'open')) {
    const ch = guild.channels.cache.get(t.channelId) ?? await guild.channels.fetch(t.channelId).catch(() => null);
    if (ch) live.push(t);
    else saveTicket(guild.id, { ...t, status: 'closed', closedAt: Date.now(), closedBy: 'system', stale: true });
  }
  return live;
}

// ─── Routeur ────────────────────────────────────────────────────────────────
async function handleTicketInteraction(interaction, client) {
  const id = interaction.customId;
  if (interaction.isStringSelectMenu() && id === 'ticket_open') return openTicket(interaction, interaction.values[0]);
  if (interaction.isButton()) {
    if (id.startsWith('ticket_open_')) return openTicket(interaction, id.slice('ticket_open_'.length));
    if (id === 'ticket_close') return closeTicket(interaction, client);
    if (id === 'ticket_claim') return claimTicket(interaction);
  }
}

// ─── Ouverture ──────────────────────────────────────────────────────────────
async function openTicket(interaction, categoryKey) {
  const guild = interaction.guild;
  const all = getConfig(guild.id);
  if (all.modules?.tickets === false) return interaction.reply({ content: '❌ Module tickets désactivé.', ...EPHEMERAL });

  const tc = normalizeStored(all.tickets || {});
  const cat = findCategory(tc, categoryKey);
  if (!cat) return interaction.reply({ content: "❌ Cette option n'existe plus (le panel est peut-être obsolète). Réessaie dans un instant.", ...EPHEMERAL });

  const lockKey = `${guild.id}:${interaction.user.id}`;
  if (creating.has(lockKey)) return interaction.reply({ content: '⏳ Ton ticket est en cours de création...', ...EPHEMERAL });
  creating.add(lockKey);

  try {
    await interaction.deferReply(EPHEMERAL);

    const open = await getLiveOpenTickets(guild, interaction.user.id);
    if (open.length >= tc.maxOpenPerUser) {
      const list = open.map(t => `<#${t.channelId}>`).join(', ');
      return interaction.editReply({ content: `❌ Tu as déjà ${open.length} ticket${open.length > 1 ? 's' : ''} ouvert${open.length > 1 ? 's' : ''} : ${list}` });
    }

    const staffRoleId = cat.roleId || tc.supportRole;
    const botId = guild.members.me?.id ?? interaction.client?.user?.id;
    const overwrites = [
      { id: guild.roles.everyone.id, type: OverwriteType.Role, deny: [P.ViewChannel] },
      { id: interaction.user.id, type: OverwriteType.Member, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks] },
    ];
    if (staffRoleId) overwrites.push({ id: staffRoleId, type: OverwriteType.Role, allow: [P.ViewChannel, P.SendMessages, P.ManageMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks] });
    if (botId) overwrites.push({ id: botId, type: OverwriteType.Member, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.EmbedLinks, P.AttachFiles] });

    const parentId = [cat.parentId, tc.parentId].find(pid => pid && guild.channels.cache.get(pid)?.type === ChannelType.GuildCategory);

    let channel;
    try {
      channel = await guild.channels.create({
        name: channelNameFor(cat, interaction.user),
        type: ChannelType.GuildText,
        parent: parentId || undefined,
        topic: `Ticket ${cat.label} — ${interaction.user.tag ?? interaction.user.username}`,
        permissionOverwrites: overwrites,
        reason: `Ticket ouvert par ${interaction.user.username}`,
      });
    } catch (err) {
      return interaction.editReply({ content: `❌ Impossible de créer le ticket : ${err.message}` });
    }

    const ticket = {
      id: randomUUID().slice(0, 8), channelId: channel.id, userId: interaction.user.id,
      category: cat.label, categoryId: cat.id, status: 'open', createdAt: Date.now(), claimedBy: null,
    };
    saveTicket(guild.id, ticket);

    const text = fillTemplate(cat.message || tc.welcomeMessage || DEFAULT_WELCOME, {
      user: `<@${interaction.user.id}>`, username: interaction.user.username, category: cat.label, id: ticket.id, server: guild.name,
    });
    const titleEmoji = cat.emoji && !cat.emoji.startsWith('<') ? `${cat.emoji} ` : '';
    const pings = [`<@${interaction.user.id}>`];
    if (tc.pingSupport && staffRoleId) pings.push(`<@&${staffRoleId}>`);

    await channel.send({
      content: pings.join(' '),
      allowedMentions: { users: [interaction.user.id], roles: tc.pingSupport && staffRoleId ? [staffRoleId] : [] },
      embeds: [embed({
        title: `${titleEmoji}${cat.label}`, desc: text, color: colorInt(tc.panel.color),
        fields: [{ name: 'ID', value: `\`${ticket.id}\``, inline: true }], timestamp: true,
      })],
      components: [buildTicketButtons({ claimEnabled: tc.claimEnabled, claimedBy: null })],
    }).catch(() => {});

    await sendLog(guild, tc, { embeds: [embed({
      title: '🎫 Ticket ouvert', color: 'success', timestamp: true,
      fields: [
        { name: 'Membre', value: `<@${interaction.user.id}>`, inline: true },
        { name: 'Option', value: cat.label, inline: true },
        { name: 'Salon', value: `<#${channel.id}>`, inline: true },
        { name: 'ID', value: ticket.id, inline: true },
      ],
    })] });

    await interaction.editReply({ content: `✅ Ticket créé : ${channel}` });

    // Remet le menu à zéro (sinon Discord garde l'option choisie affichée) et le resynchronise avec la config
    if (interaction.isStringSelectMenu?.() && interaction.message?.edit) {
      interaction.message.edit({ components: buildPanelPayload(tc).components }).catch(() => {});
    }
  } finally {
    creating.delete(lockKey);
  }
}

// ─── Prise en charge ────────────────────────────────────────────────────────
async function claimTicket(interaction) {
  const guild = interaction.guild;
  const ticket = getTickets(guild.id).find(t => t.channelId === interaction.channel.id && t.status === 'open');
  if (!ticket) return interaction.reply({ content: '❌ Ticket introuvable.', ...EPHEMERAL });

  const tc = getTicketConfig(guild.id);
  if (!tc.claimEnabled) return interaction.reply({ content: '❌ La prise en charge est désactivée.', ...EPHEMERAL });
  const cat = tc.categories.find(c => c.id === ticket.categoryId);
  if (!isStaff(interaction.member, tc, cat)) return interaction.reply({ content: '❌ Réservé au staff.', ...EPHEMERAL });
  if (ticket.claimedBy) return interaction.reply({ content: `⚠️ Déjà pris en charge par <@${ticket.claimedBy}>.`, ...EPHEMERAL });

  saveTicket(guild.id, { ...ticket, claimedBy: interaction.user.id, claimedAt: Date.now() });
  await interaction.update({ components: [buildTicketButtons({ claimEnabled: true, claimedBy: interaction.user.id })] });
  await interaction.followUp({ content: `✅ Ticket pris en charge par <@${interaction.user.id}>` });
}

// ─── Fermeture ──────────────────────────────────────────────────────────────
async function fetchMessages(channel, max = 1000) {
  const out = [];
  let before;
  while (out.length < max) {
    const batch = await channel.messages.fetch({ limit: 100, before });
    if (!batch.size) break;
    out.push(...batch.values());
    before = batch.last().id;
    if (batch.size < 100) break;
  }
  return out.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}

function buildTranscript(ticket, messages, closedBy) {
  const fmt = ts => new Date(ts).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });
  const lines = [
    `Ticket ${ticket.id} — ${ticket.category}`,
    `Ouvert par ${ticket.userId} le ${fmt(ticket.createdAt)}`,
    `Fermé par ${closedBy} le ${fmt(Date.now())}`,
    '─'.repeat(48),
  ];
  for (const m of messages) {
    lines.push(`[${fmt(m.createdTimestamp)}] ${m.author?.tag ?? m.author?.username ?? 'inconnu'}: ${m.content || ''}`.trimEnd());
    for (const a of m.attachments?.values?.() ?? []) lines.push(`    📎 ${a.url}`);
    for (const e of m.embeds ?? []) {
      const t = e.data?.title ?? e.title, d = e.data?.description ?? e.description;
      if (t || d) lines.push(`    [embed] ${[t, d].filter(Boolean).join(' — ').replace(/\n/g, ' ')}`);
    }
  }
  return lines.join('\n');
}

async function closeTicket(interaction, client) {
  const guild = interaction.guild;
  const ticket = getTickets(guild.id).find(t => t.channelId === interaction.channel.id && t.status === 'open');
  if (!ticket) return interaction.reply({ content: '❌ Ticket introuvable.', ...EPHEMERAL });

  const tc = getTicketConfig(guild.id);
  const cat = tc.categories.find(c => c.id === ticket.categoryId);
  if (ticket.userId !== interaction.user.id && !isStaff(interaction.member, tc, cat)) {
    return interaction.reply({ content: "❌ Seuls le créateur du ticket et le staff peuvent le fermer.", ...EPHEMERAL });
  }

  await interaction.deferReply();

  const messages = await fetchMessages(interaction.channel).catch(() => []);
  const closed = { ...ticket, status: 'closed', closedAt: Date.now(), closedBy: interaction.user.id, messageCount: messages.length };
  saveTicket(guild.id, closed);

  const fields = [
    { name: 'ID', value: ticket.id, inline: true },
    { name: 'Option', value: ticket.category, inline: true },
    { name: 'Ouvert par', value: `<@${ticket.userId}>`, inline: true },
    { name: 'Fermé par', value: `<@${interaction.user.id}>`, inline: true },
    { name: 'Durée', value: msToHuman(Date.now() - ticket.createdAt), inline: true },
    { name: 'Messages', value: String(messages.length), inline: true },
  ];
  if (ticket.claimedBy) fields.push({ name: 'Pris en charge par', value: `<@${ticket.claimedBy}>`, inline: true });

  const payload = { embeds: [embed({ title: '🔒 Ticket fermé', color: 'warning', fields, timestamp: true })] };
  if (tc.transcript) {
    const text = buildTranscript(ticket, messages, interaction.user.username);
    payload.files = [new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: `transcript-${ticket.id}.txt` })];
  }
  await sendLog(guild, tc, payload);

  await interaction.editReply({ content: '🔒 Fermeture dans 5 secondes...' });
  setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
}

module.exports = {
  sendPanel, publishPanel, unpublishPanel, getPanelStatus, handleTicketInteraction,
  getTicketConfig, saveTicketConfig, sanitizeConfig, buildPanelPayload,
};
