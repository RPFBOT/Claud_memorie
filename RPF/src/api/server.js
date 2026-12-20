// API du dashboard : auth Discord OAuth2, gestion multi-serveurs,
// toggle des modules, gestion des permissions de commandes, et le split vocal.
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');
const https = require('https');
const crypto = require('crypto');
const { PermissionFlagsBits } = require('discord.js');
const { getConfig, saveConfig, getUser } = require('../utils/store');
const permissions = require('../utils/permissions');
const musicPanel = require('../modules/music/panel');
const modmail = require('../modules/modmail/store');
const reactionRoles = require('../modules/reactionRoles/handler');
const setupBuilder = require('../modules/setup/builder');
const setupAi = require('../modules/setup/ai');
const calStore = require('../modules/calendar/store');
const calHandler = require('../modules/calendar/handler');
const calLogic = require('../modules/calendar/logic');
const ticketsMod = require('../modules/tickets/handler');
const streamStore = require('../modules/streams/store');
const analyticsStore = require('../modules/analytics/store');
const { buildOverview, PERIODS } = require('../modules/analytics/overview');
const weeklyReport = require('../modules/analytics/report');
const { providers: streamProviders } = require('../modules/streams/providers');
const streamNotifier = require('../modules/streams/notifier');
const MODMAIL_CATEGORY_TYPE = 4; // GuildCategory
const TEXT_CHANNEL_TYPE = 0;

const LOG_EVENTS = [
  { key: 'memberJoin',    label: 'Arrivée de membre' },
  { key: 'memberLeave',   label: 'Départ de membre' },
  { key: 'messageDelete', label: 'Message supprimé' },
  { key: 'ban',           label: 'Bannissement' },
  { key: 'kick',          label: 'Expulsion' },
  { key: 'warn',          label: 'Avertissement' },
  { key: 'automod',       label: 'AutoMod' },
  { key: 'poll',          label: 'Sondage fermé' },
];

const START_TIME = Date.now();

const MODULES = [
  { key: 'welcome',  label: 'Messages de bienvenue' },
  { key: 'stats',     label: 'Classement XP' },
  { key: 'split',     label: 'Split (vocaux)' },
  { key: 'tickets',  label: 'Tickets interne' },
  { key: 'modmail',   label: 'Tickets DM' },
  { key: 'reactionRoles', label: 'Rôles par réaction' },
  { key: 'setup',     label: 'Setup' },
  { key: 'automod',  label: 'Auto-modération' },
  { key: 'leveling', label: 'XP / Niveaux' },
  { key: 'giveaway', label: 'Giveaways' },
  { key: 'polls',    label: 'Sondages' },
  { key: 'serverTag', label: 'Rôle Server Tag' },
  { key: 'logs',      label: 'Logs' },
  { key: 'perms',     label: 'Permissions par commande' },
  { key: 'calendar',  label: 'Calendrier & anniversaires' },
  { key: 'aiChat',    label: 'Assistant IA (/ia)' },
  { key: 'streams',   label: 'Alertes de stream' },
  { key: 'antiraid',  label: 'Anti-raid' },
  { key: 'music',     label: 'Musique' },
  { key: 'tempvoice', label: 'Vocaux temporaires' },
];

function startDashboardApi(client) {
  const app = express();
  // CORS limité au front officiel (DASHBOARD_FRONTEND_URL) ; sans valeur, même origine uniquement
  const allowedOrigin = (() => { try { return new URL(process.env.DASHBOARD_FRONTEND_URL).origin; } catch { return null; } })();
  app.disable('x-powered-by');
  if (process.env.DASHBOARD_TRUST_PROXY === '1') app.set('trust proxy', 1);
  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || origin === allowedOrigin),
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 600,
  }));
  // En-têtes de sécurité (équivalent minimal de helmet, sans dépendance)
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Cross-Origin-Resource-Policy': 'same-origin',
    });
    if (process.env.DASHBOARD_TLS_CERT || process.env.DASHBOARD_BEHIND_TLS === '1') res.set('Strict-Transport-Security', 'max-age=31536000');
    if (req.path === '/' || req.path.endsWith('.html')) {
      res.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https://cdn.discordapp.com https://media.discordapp.net; connect-src 'self' " + (process.env.DASHBOARD_PUBLIC_ORIGIN || '') + "; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://discord.com");
    }
    next();
  });
  // Limiteurs de débit en mémoire (par IP) : 300 requêtes/min en général, 20/min pour la connexion
  const makeLimiter = (max, message) => {
    const hits = new Map();
    setInterval(() => hits.clear(), 60_000).unref();
    return (req, res, next) => {
      const n = (hits.get(req.ip) || 0) + 1;
      hits.set(req.ip, n);
      if (n > max) return res.status(429).json({ error: message });
      next();
    };
  };
  const authLimiter = makeLimiter(20, 'Trop de tentatives de connexion, réessaie dans une minute');
  app.use(makeLimiter(300, 'Trop de requêtes, réessaie dans une minute'));
  app.use(express.json({ limit: '100kb' }));
  // Refuse les clés qui permettent la pollution de prototype et les structures démesurées
  const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const unsafeBody = (o, depth = 0) => {
    if (depth > 6) return true;
    if (Array.isArray(o)) return o.length > 500 || o.some(x => unsafeBody(x, depth + 1));
    if (o && typeof o === 'object') return Object.keys(o).some(k => BAD_KEYS.has(k) || unsafeBody(o[k], depth + 1));
    return typeof o === 'string' && o.length > 6000;
  };
  app.use((req, res, next) => (req.body && unsafeBody(req.body) ? res.status(400).json({ error: 'Requête invalide' }) : next()));
  // Fichiers du dashboard : on ne sert ni les dotfiles ni les sauvegardes (_archive, .old, .bak)
  app.use((req, res, next) => (/(^|\/)_archive(\/|$)|\.(old|bak)$/i.test(req.path) ? res.status(404).end() : next()));
  app.use(express.static(path.join(__dirname, '../../public'), { dotfiles: 'ignore' })); // sert dashboard.html

  const JWT_SECRET   = process.env.DASHBOARD_JWT_SECRET;
  const CLIENT_ID     = process.env.DISCORD_CLIENT_ID || process.env.CLIENT_ID;
  const CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET;
  const REDIRECT_URI  = process.env.DASHBOARD_REDIRECT_URI;   // ex: https://tondomaine/auth/callback
  const FRONTEND_URL  = process.env.DASHBOARD_FRONTEND_URL;   // ex: https://tonpseudo.github.io/tonrepo/dashboard.html

  // ── Auth ────────────────────────────────────────────────────────────────
  // Message d'erreur renvoyé au dashboard : le détail est journalisé côté serveur ; seuls les messages courts
  // sans chemin de fichier ni trace sont transmis (ex : « Missing Permissions »), pour ne rien divulguer.
  const publicMsg = (err) => {
    console.error('[Dashboard API] Erreur :', err && err.stack ? err.stack.split('\n').slice(0, 3).join(' | ') : err);
    const m = String((err && err.message) || '');
    return m && m.length <= 200 && !/(\/|\\)[\w.-]+\.(js|json)|node_modules|\bat\s+\w+.*\(/i.test(m) ? m : 'Erreur serveur';
  };
  // Limite d'appels IA (Gemini coûte de l'argent) : 10 par heure et par utilisateur
  const aiUse = new Map();
  setInterval(() => aiUse.clear(), 3600_000).unref();
  const aiAllowed = (req, res) => {
    const n = (aiUse.get(req.user.id) || 0) + 1;
    aiUse.set(req.user.id, n);
    if (n > 10) { res.status(429).json({ error: 'Limite atteinte : 10 appels IA par heure.' }); return false; }
    return true;
  };

  // Cookie d'état OAuth : protège la connexion contre le CSRF (un attaquant ne peut pas te connecter à son compte)
  const COOKIE = 'rpf_oauth_state';
  const isTls = () => !!(process.env.DASHBOARD_TLS_CERT && process.env.DASHBOARD_TLS_KEY) || process.env.DASHBOARD_BEHIND_TLS === '1';
  const readCookie = (req, name) => (req.headers.cookie || '').split(';').map(s => s.trim().split('=')).find(([k]) => k === name)?.[1] || '';
  const safeEq = (a, b) => a.length === b.length && a.length > 0 && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const SNOW = /^\d{5,25}$/;
  const revoked = new Map(); // jti -> expiration (s) des sessions fermées avec /auth/logout
  setInterval(() => { const now = Date.now() / 1000; for (const [k, exp] of revoked) if (exp < now) revoked.delete(k); }, 600_000).unref();

  app.get('/auth/login', authLimiter, (req, res) => {
    if (!CLIENT_ID || !REDIRECT_URI || !FRONTEND_URL) return res.status(500).send('Configuration du dashboard incomplète.');
    const state = crypto.randomBytes(24).toString('hex');
    res.cookie(COOKIE, state, { httpOnly: true, secure: isTls(), sameSite: 'lax', maxAge: 10 * 60_000, path: '/auth' });
    const url = new URL('https://discord.com/api/oauth2/authorize');
    url.searchParams.set('client_id', CLIENT_ID);
    url.searchParams.set('redirect_uri', REDIRECT_URI);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'identify');
    url.searchParams.set('state', state);
    res.redirect(url.toString());
  });

  app.get('/auth/callback', authLimiter, async (req, res) => {
    const { code, state } = req.query;
    res.clearCookie(COOKIE, { path: '/auth' });
    if (typeof code !== 'string' || !code || code.length > 512) return res.status(400).send('Connexion refusée.');
    if (typeof state !== 'string' || !safeEq(state, readCookie(req, COOKIE))) return res.status(400).send('Connexion refusée : session expirée, recommence.');

    try {
      const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI }),
        signal: AbortSignal.timeout(15_000),
      });
      const tokenData = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenData.access_token) {
        console.error('[Dashboard API] Échec échange token Discord (HTTP ' + tokenRes.status + ') :', tokenData.error || 'inconnu');
        return res.status(400).send('Connexion Discord refusée.');
      }
      const userRes = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${tokenData.access_token}` }, signal: AbortSignal.timeout(15_000) });
      const user = await userRes.json().catch(() => ({}));
      if (!userRes.ok || !SNOW.test(String(user.id))) return res.status(400).send('Connexion Discord refusée.');

      const jwtToken = jwt.sign(
        { id: user.id, username: String(user.username || '').slice(0, 64), avatar: user.avatar || null },
        JWT_SECRET,
        { expiresIn: '4h', algorithm: 'HS256', issuer: 'rpf-dashboard', jwtid: crypto.randomUUID() }
      );
      res.redirect(`${FRONTEND_URL}#token=${jwtToken}`);
    } catch (err) {
      console.error('[Dashboard API] Erreur de connexion :', err.message);
      res.status(500).send('Erreur de connexion, réessaie dans un instant.');
    }
  });

  app.post('/auth/logout', (req, res) => {
    const token = (req.headers.authorization || '').startsWith('Bearer ') ? req.headers.authorization.slice(7) : null;
    try {
      const p = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'], issuer: 'rpf-dashboard' });
      if (p.jti) revoked.set(p.jti, p.exp);
    } catch { /* déjà invalide : rien à révoquer */ }
    res.json({ ok: true });
  });

  function requireAuth(req, res, next) {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Non connecté' });
    try {
      req.user = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'], issuer: 'rpf-dashboard' });
      if (req.user.jti && revoked.has(req.user.jti)) return res.status(401).json({ error: 'Session expirée' });
      next();
    } catch {
      return res.status(401).json({ error: 'Session expirée' });
    }
  }

  // Admin réel = propriétaire, Administrateur ou Gérer le serveur.
  function isRealAdmin(guild, member) {
    return guild.ownerId === member.id
      || member.permissions.has(PermissionFlagsBits.Administrator)
      || member.permissions.has(PermissionFlagsBits.ManageGuild);
  }
  // Accès au panel = admin réel, ou porteur d'un rôle autorisé dans l'onglet Permissions.
  function panelRoleIds(guild) {
    const ids = getConfig(guild.id).dashboardRoles;
    return Array.isArray(ids) ? ids.filter(id => SNOW.test(String(id))) : [];
  }
  function canAccessPanel(guild, member) {
    if (isRealAdmin(guild, member)) return true;
    const allowed = panelRoleIds(guild);
    return allowed.some(id => member.roles.cache.has(id));
  }

  async function requireGuildAdmin(req, res, next) {
    const guild = client.guilds.cache.get(req.params.guildId);
    if (!guild) return res.status(404).json({ error: 'Le bot n\'est pas sur ce serveur' });
    const member = guild.members.cache.get(req.user.id)
      ?? await guild.members.fetch(req.user.id).catch(() => null);
    if (!member) return res.status(403).json({ error: 'Tu n\'es pas membre de ce serveur' });
    if (!canAccessPanel(guild, member)) {
      return res.status(403).json({ error: 'Accès au panel refusé sur ce serveur' });
    }
    req.guild = guild;
    req.member = member;
    req.isAdmin = isRealAdmin(guild, member);
    next();
  }

  // Réservé aux vrais admins : gestion des accès, des permissions de commandes, du Setup.
  function requireRealAdmin(req, res, next) {
    if (!req.isAdmin) return res.status(403).json({ error: 'Réservé aux administrateurs du serveur' });
    next();
  }

  // ── Config publique (pour construire le lien d'invitation côté front) ────
  app.get('/api/config', (req, res) => {
    res.json({ clientId: CLIENT_ID });
  });

  // ── Mes serveurs (où je suis admin et le bot est présent) ────────────────
  app.get('/api/guilds', requireAuth, async (req, res) => {
    const results = [];
    for (const guild of client.guilds.cache.values()) {
      const member = guild.members.cache.get(req.user.id)
        ?? await guild.members.fetch(req.user.id).catch(() => null);
      if (!member) continue;
      if (!canAccessPanel(guild, member)) continue;
      results.push({
        id: guild.id,
        name: guild.name,
        icon: guild.iconURL({ size: 64 }),
        memberCount: guild.memberCount,
      });
    }
    res.json(results);
  });

  // ── Infos d'un serveur ────────────────────────────────────────────────
  app.get('/api/guild/:guildId/info', requireAuth, requireGuildAdmin, async (req, res) => {
    const g = req.guild;
    const owner = await g.fetchOwner().catch(() => null);
    res.json({
      id: g.id,
      name: g.name,
      icon: g.iconURL({ size: 128 }),
      memberCount: g.memberCount,
      channelCount: g.channels.cache.size,
      textChannelCount: g.channels.cache.filter(c => c.type === 0).size,
      voiceChannelCount: g.channels.cache.filter(c => c.type === 2).size,
      categoryCount: g.channels.cache.filter(c => c.type === 4).size,
      roleCount: g.roles.cache.size,
      emojiCount: g.emojis.cache.size,
      boostCount: g.premiumSubscriptionCount || 0,
      boostTier: g.premiumTier || 0,
      ownerTag: owner?.user?.tag || 'Inconnu',
      isAdmin: !!req.isAdmin,
      createdAt: g.createdAt,
    });
  });

  // ── Accès au panel par rôle ───────────────────────────────────────────
  app.get('/api/guild/:guildId/access', requireAuth, requireGuildAdmin, requireRealAdmin, (req, res) => {
    res.json({ roleIds: panelRoleIds(req.guild) });
  });

  app.post('/api/guild/:guildId/access', requireAuth, requireGuildAdmin, requireRealAdmin, (req, res) => {
    const ids = req.body?.roleIds;
    if (!Array.isArray(ids) || ids.length > 10) return res.status(400).json({ error: '10 rôles maximum' });
    const clean = [];
    for (const raw of ids) {
      const id = String(raw);
      if (!SNOW.test(id) || id === req.guild.id) return res.status(400).json({ error: 'Rôle invalide' });
      if (!req.guild.roles.cache.has(id)) return res.status(400).json({ error: 'Rôle introuvable sur ce serveur' });
      if (!clean.includes(id)) clean.push(id);
    }
    const cfg = getConfig(req.guild.id);
    cfg.dashboardRoles = clean;
    saveConfig(cfg);
    res.json({ ok: true, roleIds: clean });
  });

  // ── Modules on/off ────────────────────────────────────────────────────
  app.get('/api/guild/:guildId/modules', requireAuth, requireGuildAdmin, (req, res) => {
    const cfg = getConfig(req.guild.id);
    if (!cfg.modules) cfg.modules = {};
    let changed = false;
    for (const m of MODULES) {
      if (cfg.modules[m.key] === undefined) { cfg.modules[m.key] = true; changed = true; }
    }
    if (changed) saveConfig(cfg);
    const state = MODULES.map(m => ({ ...m, enabled: cfg.modules[m.key] }));
    res.json(state);
  });

  app.post('/api/guild/:guildId/modules', requireAuth, requireGuildAdmin, (req, res) => {
    const { key, enabled } = req.body || {};
    if (!MODULES.some(m => m.key === key)) return res.status(400).json({ error: 'Module inconnu' });
    const cfg = getConfig(req.guild.id);
    if (!cfg.modules) cfg.modules = {};
    cfg.modules[key] = !!enabled;
    saveConfig(cfg);
    res.json({ ok: true });
  });

  // ── Permissions par commande ──────────────────────────────────────────
  // Commandes et sous-commandes : « cmd », « cmd sous », « cmd groupe sous »
  const commandEntries = () => {
    const out = [];
    for (const c of client.commands.values()) {
      const j = c.data.toJSON();
      out.push({ name: j.name, description: j.description });
      for (const o of j.options || []) {
        if (o.type === 1) out.push({ name: `${j.name} ${o.name}`, description: o.description });
        else if (o.type === 2) for (const so of o.options || []) if (so.type === 1) out.push({ name: `${j.name} ${o.name} ${so.name}`, description: so.description });
      }
    }
    return out;
  };
  const knownCommand = key => typeof key === 'string' && commandEntries().some(e => e.name === key);
  app.get('/api/guild/:guildId/commands', requireAuth, requireGuildAdmin, (req, res) => {
    res.json(commandEntries());
  });

  app.get('/api/guild/:guildId/roles', requireAuth, requireGuildAdmin, (req, res) => {
    const roles = req.guild.roles.cache
      .filter(r => r.id !== req.guild.id) // exclut @everyone
      .map(r => ({ id: r.id, name: r.name }));
    res.json(roles);
  });

  app.get('/api/guild/:guildId/permissions/:command', requireAuth, requireGuildAdmin, (req, res) => {
    if (!knownCommand(req.params.command)) return res.status(400).json({ error: 'Commande inconnue' });
    res.json(permissions.list(req.guild.id, req.params.command));
  });

  app.post('/api/guild/:guildId/permissions/:command/grant', requireAuth, requireGuildAdmin, requireRealAdmin, (req, res) => {
    const { targetId, isRole } = req.body || {};
    if (!knownCommand(req.params.command)) return res.status(400).json({ error: 'Commande inconnue' });
    if (!/^\d{5,25}$/.test(String(targetId))) return res.status(400).json({ error: 'targetId invalide' });
    permissions.grant(req.guild.id, req.params.command, String(targetId), !!isRole);
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/permissions/:command/revoke', requireAuth, requireGuildAdmin, requireRealAdmin, (req, res) => {
    const { targetId, isRole } = req.body || {};
    if (!knownCommand(req.params.command)) return res.status(400).json({ error: 'Commande inconnue' });
    if (!/^\d{5,25}$/.test(String(targetId))) return res.status(400).json({ error: 'targetId invalide' });
    permissions.revoke(req.guild.id, req.params.command, String(targetId), !!isRole);
    res.json({ ok: true });
  });

  // ── Stats du bot ─────────────────────────────────────────────────────
  app.get('/api/guild/:guildId/stats', requireAuth, requireGuildAdmin, (req, res) => {
    res.json({
      ping: Math.max(0, Math.round(client.ws.ping)),
      uptimeMs: Date.now() - START_TIME,
      guildCount: client.guilds.cache.size,
      commandCount: client.commands.size,
    });
  });

  // ── Classement XP ────────────────────────────────────────────────────
  app.get('/api/guild/:guildId/leaderboard', requireAuth, requireGuildAdmin, async (req, res) => {
    const guild = req.guild;
    await guild.members.fetch().catch(() => {});

    const board = [];
    for (const member of guild.members.cache.values()) {
      if (member.user.bot) continue;
      const u = getUser(guild.id, member.id);
      board.push({
        id: member.id,
        username: member.displayName,
        avatar: member.user.displayAvatarURL({ size: 64 }),
        xp: u.xp || 0,
        level: u.level || 0,
      });
    }
    board.sort((a, b) => (b.level - a.level) || (b.xp - a.xp));
    res.json(board.slice(0, 20));
  });

  // ── Bienvenue / Départ ────────────────────────────────────────────────
  app.get('/api/guild/:guildId/welcome', requireAuth, requireGuildAdmin, (req, res) => {
    const cfg = getConfig(req.guild.id);
    const textChannels = req.guild.channels.cache
      .filter(c => c.type === TEXT_CHANNEL_TYPE)
      .map(c => ({ id: c.id, name: c.name }));

    res.json({
      channel: cfg.welcome?.channel || null,
      message: cfg.welcome?.message || '',
      autorole: cfg.welcome?.autorole || null,
      dmMessage: cfg.welcome?.dmMessage || '',
      leaveChannel: cfg.welcome?.leaveChannel || null,
      leaveMessage: cfg.welcome?.leaveMessage || '',
      channels: textChannels,
    });
  });

  app.post('/api/guild/:guildId/welcome', requireAuth, requireGuildAdmin, (req, res) => {
    const { channel, message, autorole, dmMessage, leaveChannel, leaveMessage } = req.body || {};
    const cfg = getConfig(req.guild.id);
    if (!cfg.welcome) cfg.welcome = {};
    cfg.welcome.channel = channel || null;
    cfg.welcome.message = message || '';
    cfg.welcome.autorole = autorole || null;
    cfg.welcome.dmMessage = dmMessage || '';
    cfg.welcome.leaveChannel = leaveChannel || null;
    cfg.welcome.leaveMessage = leaveMessage || '';
    saveConfig(cfg);
    res.json({ ok: true });
  });

  // ── Logs ────────────────────────────────────────────────────────────────
  app.get('/api/guild/:guildId/logs', requireAuth, requireGuildAdmin, (req, res) => {
    const cfg = getConfig(req.guild.id);
    const textChannels = req.guild.channels.cache
      .filter(c => c.type === TEXT_CHANNEL_TYPE)
      .map(c => ({ id: c.id, name: c.name }));

    res.json({
      channelId: cfg.logs?.channel || null,
      events: cfg.logs?.events || [],
      ticketsLogChannel: cfg.tickets?.logChannel || null,
      allEvents: LOG_EVENTS,
      channels: textChannels,
    });
  });

  app.post('/api/guild/:guildId/logs', requireAuth, requireGuildAdmin, (req, res) => {
    const { channelId, events } = req.body || {};
    const cfg = getConfig(req.guild.id);
    if (!cfg.logs) cfg.logs = {};
    cfg.logs.channel = channelId || null;
    cfg.logs.events = Array.isArray(events) ? events : [];
    saveConfig(cfg);
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/logs/tickets', requireAuth, requireGuildAdmin, (req, res) => {
    const { channelId } = req.body || {};
    const cfg = getConfig(req.guild.id);
    if (!cfg.tickets) cfg.tickets = {};
    cfg.tickets.logChannel = channelId || null;
    saveConfig(cfg);
    res.json({ ok: true });
  });

  // ── ModMail (tickets par DM, multi-serveurs) ────────────────────────────
  app.get('/api/guild/:guildId/modmail', requireAuth, requireGuildAdmin, (req, res) => {
    const cfg = modmail.getGuildConfig(req.guild.id);
    const active = !!cfg; // activé = une entrée existe pour ce serveur, même sans catégorie choisie pour l'instant

    const categories = req.guild.channels.cache
      .filter(c => c.type === MODMAIL_CATEGORY_TYPE)
      .map(c => ({ id: c.id, name: c.name }));

    res.json({
      active,
      categoryId: cfg?.categoryId || null,
      supportRoleId: cfg?.supportRoleId || null,
      presets: cfg?.presets || [],
      categories,
    });
  });

  app.post('/api/guild/:guildId/modmail/activate', requireAuth, requireGuildAdmin, (req, res) => {
    modmail.setGuildConfig(req.guild.id, {});
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/modmail/deactivate', requireAuth, requireGuildAdmin, (req, res) => {
    modmail.disableGuild(req.guild.id);
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/modmail/config', requireAuth, requireGuildAdmin, (req, res) => {
    const { categoryId, supportRoleId } = req.body || {};
    modmail.setGuildConfig(req.guild.id, { categoryId: categoryId || null, supportRoleId: supportRoleId || null });
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/modmail/preset/add', requireAuth, requireGuildAdmin, (req, res) => {
    const { name, text } = req.body || {};
    if (!name || !text) return res.status(400).json({ error: 'name et text requis' });
    const presets = modmail.addPreset(req.guild.id, name, text);
    res.json({ ok: true, presets });
  });

  app.post('/api/guild/:guildId/modmail/preset/remove', requireAuth, requireGuildAdmin, (req, res) => {
    const { name } = req.body || {};
    if (!name) return res.status(400).json({ error: 'name requis' });
    const presets = modmail.removePreset(req.guild.id, name);
    res.json({ ok: true, presets });
  });

  // ── Rôles par réaction ──────────────────────────────────────────────────
  app.get('/api/guild/:guildId/reactionroles', requireAuth, requireGuildAdmin, (req, res) => {
    const panels = reactionRoles.listPanels(req.guild.id);
    const channels = req.guild.channels.cache
      .filter(c => c.type === TEXT_CHANNEL_TYPE)
      .map(c => ({ id: c.id, name: c.name }));
    res.json({ panels, channels });
  });

  app.post('/api/guild/:guildId/reactionroles/create', requireAuth, requireGuildAdmin, async (req, res) => {
    const { channelId, title, description } = req.body || {};
    if (!channelId || !title) return res.status(400).json({ error: 'channelId et title requis' });
    const channel = req.guild.channels.cache.get(channelId);
    if (!channel) return res.status(400).json({ error: 'Salon introuvable' });
    try {
      const msg = await reactionRoles.createPanel(channel, req.guild.id, title, description || '');
      res.json({ ok: true, messageId: msg.id });
    } catch (err) {
      res.status(500).json({ error: publicMsg(err) });
    }
  });

  const panelOf = (req, res) => {
    const id = String(req.params.messageId);
    const panel = /^\d{5,25}$/.test(id) ? require('../modules/reactionRoles/store').getPanel(id) : null;
    if (!panel || panel.guildId !== req.guild.id) { res.status(404).json({ error: 'Panel introuvable' }); return null; }
    return panel;
  };
  app.post('/api/guild/:guildId/reactionroles/:messageId/option/add', requireAuth, requireGuildAdmin, async (req, res) => {
    if (!panelOf(req, res)) return;
    const { emoji, roleId, label } = req.body || {};
    if (!emoji || !roleId || !label) return res.status(400).json({ error: 'emoji, roleId et label requis' });
    if (typeof emoji !== 'string' || emoji.length > 64 || typeof label !== 'string' || label.length > 80) return res.status(400).json({ error: 'emoji ou label invalide' });
    try {
      await reactionRoles.addOption(req.guild, req.params.messageId, emoji, roleId, label);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/guild/:guildId/reactionroles/:messageId/option/remove', requireAuth, requireGuildAdmin, async (req, res) => {
    if (!panelOf(req, res)) return;
    const { emoji } = req.body || {};
    if (!emoji || typeof emoji !== 'string' || emoji.length > 64) return res.status(400).json({ error: 'emoji requis' });
    try {
      await reactionRoles.removeOption(req.guild, req.params.messageId, emoji);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/guild/:guildId/reactionroles/:messageId/delete', requireAuth, requireGuildAdmin, (req, res) => {
    if (!panelOf(req, res)) return;
    reactionRoles.deletePanel(String(req.params.messageId));
    res.json({ ok: true });
  });

  // ── Setup (structure du serveur, avec propositions IA) ──────────────────
  app.get('/api/guild/:guildId/setup/templates', requireAuth, requireGuildAdmin, (req, res) => {
    res.json({
      templates: setupBuilder.listTemplates().map(t => ({ key: t.key, label: t.label, plan: t.plan })),
      aiEnabled: setupAi.isEnabled(),
      limits: setupBuilder.LIMITS,
      roles: req.guild.roles.cache.filter(r => r.id !== req.guild.id).map(r => ({ id: r.id, name: r.name, color: `#${r.color.toString(16).padStart(6, '0')}` })),
      categories: req.guild.channels.cache.filter(c => c.type === MODMAIL_CATEGORY_TYPE).map(c => ({ id: c.id, name: c.name })),
    });
  });

  app.get('/api/guild/:guildId/setup/snapshot', requireAuth, requireGuildAdmin, (req, res) => {
    res.json({ snapshot: setupBuilder.describeGuild(req.guild) });
  });

  app.post('/api/guild/:guildId/setup/validate', requireAuth, requireGuildAdmin, (req, res) => {
    try {
      res.json({ ok: true, plan: setupBuilder.validatePlan(req.body?.plan, { allowEmpty: true }) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/guild/:guildId/setup/ai/generate', requireAuth, requireGuildAdmin, async (req, res) => {
    const description = String(req.body?.description || '').trim().slice(0, 1000);
    if (!aiAllowed(req, res)) return;
    if (description.length < 10) return res.status(400).json({ error: 'Décris ton serveur en au moins 10 caractères.' });
    try {
      res.json({ ok: true, plan: await setupAi.generatePlan(description) });
    } catch (err) {
      res.status(500).json({ error: publicMsg(err) });
    }
  });

  app.post('/api/guild/:guildId/setup/ai/refine', requireAuth, requireGuildAdmin, async (req, res) => {
    const instruction = String(req.body?.instruction || '').trim().slice(0, 500);
    if (!aiAllowed(req, res)) return;
    if (!instruction) return res.status(400).json({ error: 'instruction requise' });
    try {
      const plan = setupBuilder.validatePlan(req.body?.plan, { allowEmpty: true });
      res.json({ ok: true, plan: await setupAi.refinePlan(plan, instruction) });
    } catch (err) {
      res.status(500).json({ error: publicMsg(err) });
    }
  });

  app.post('/api/guild/:guildId/setup/ai/suggest', requireAuth, requireGuildAdmin, async (req, res) => {
    if (!aiAllowed(req, res)) return;
    try {
      const snapshot = setupBuilder.describeGuild(req.guild);
      const plan = await setupAi.suggestImprovements(snapshot, String(req.body?.focus || '').trim().slice(0, 300));
      res.json({ ok: true, plan, snapshot });
    } catch (err) {
      res.status(500).json({ error: publicMsg(err) });
    }
  });

  app.post('/api/guild/:guildId/setup/apply', requireAuth, requireGuildAdmin, requireRealAdmin, async (req, res) => {
    try {
      const plan = setupBuilder.validatePlan(req.body?.plan);
      const result = await setupBuilder.buildServer(req.guild, plan);
      res.json({ ok: true, result });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // ── Calendrier & anniversaires ───────────────────────────────────────────
  app.get('/api/guild/:guildId/calendar', requireAuth, requireGuildAdmin, async (req, res) => {
    const guild = req.guild;
    await guild.members.fetch().catch(() => {});
    const cfg = calStore.getGuild(guild.id);

    const birthdays = Object.entries(cfg.birthdays).map(([userId, b]) => {
      const member = guild.members.cache.get(userId);
      return { userId, ...b, username: member ? member.displayName : `Membre inconnu (${userId})`, avatar: member?.user.displayAvatarURL({ size: 32 }) || null };
    });

    const events = Object.values(cfg.events).map(e => ({ ...e, dateTime: calLogic.eventDateTime(e).getTime() })).sort((a, b) => a.dateTime - b.dateTime);

    res.json({
      alertChannel: cfg.alertChannel,
      calendarChannel: cfg.calendarChannel,
      birthdays,
      events,
      channels: guild.channels.cache.filter(c => c.type === TEXT_CHANNEL_TYPE).map(c => ({ id: c.id, name: c.name })),
      members: guild.members.cache.filter(m => !m.user.bot).map(m => ({ id: m.id, username: m.displayName, avatar: m.user.displayAvatarURL({ size: 32 }) })),
      roles: guild.roles.cache.filter(r => r.id !== guild.id).map(r => ({ id: r.id, name: r.name })),
    });
  });

  app.post('/api/guild/:guildId/calendar/channels', requireAuth, requireGuildAdmin, async (req, res) => {
    const { alertChannel, calendarChannel } = req.body || {};
    const prev = calStore.getGuild(req.guild.id);
    const changed = calendarChannel !== prev.calendarChannel;
    calStore.setChannels(req.guild.id, {
      alertChannel: alertChannel || null,
      calendarChannel: calendarChannel || null,
      ...(changed ? { calendarMessageId: null } : {}),
    });
    if (calendarChannel) await calHandler.postOrUpdateCalendar(req.guild).catch(() => {});
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/calendar/birthday/add', requireAuth, requireGuildAdmin, (req, res) => {
    const { userId, date, message } = req.body || {};
    if (!userId || !date) return res.status(400).json({ error: 'userId et date requis' });
    try {
      const { day, month } = calLogic.parseDayMonth(date);
      calStore.setBirthday(req.guild.id, userId, { day, month, message: message || '' });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/guild/:guildId/calendar/birthday/remove', requireAuth, requireGuildAdmin, (req, res) => {
    const { userId } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'userId requis' });
    calStore.removeBirthday(req.guild.id, userId);
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/calendar/event/add', requireAuth, requireGuildAdmin, async (req, res) => {
    const { description, date, debut, fin, userIds, roleIds, message, reminder } = req.body || {};
    if (!description || !date) return res.status(400).json({ error: 'description et date requis' });
    try {
      const { day, month, year } = calLogic.parseFullDate(date);
      const timeStart = calLogic.parseTime(debut);
      const timeEnd = calLogic.parseTime(fin);
      const reminderMs = calLogic.parseReminder(reminder);
      const dateISO = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

      const event = calStore.addEvent(req.guild.id, {
        guildId: req.guild.id, createdBy: req.user.id,
        pingUserIds: Array.isArray(userIds) ? userIds : [],
        pingRoleIds: Array.isArray(roleIds) ? roleIds : [],
        date: dateISO, timeStart, timeEnd, description, message: message || '', reminderMs,
      });
      await calHandler.postOrUpdateCalendar(req.guild).catch(() => {});
      res.json({ ok: true, event });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/guild/:guildId/calendar/event/remove', requireAuth, requireGuildAdmin, async (req, res) => {
    const { id } = req.body || {};
    if (!id) return res.status(400).json({ error: 'id requis' });
    const removed = calStore.removeEvent(req.guild.id, id);
    if (removed) await calHandler.postOrUpdateCalendar(req.guild).catch(() => {});
    res.json({ ok: true, removed });
  });

  // ── Tickets du serveur (panel, options, réglages) ──────────────────────
  app.get('/api/guild/:guildId/tickets', requireAuth, requireGuildAdmin, async (req, res) => {
    try {
      const guild = req.guild;
      const status = await ticketsMod.getPanelStatus(guild).catch(() => ({ published: false }));
      res.json({
        config: ticketsMod.getTicketConfig(guild.id),
        status,
        channels: guild.channels.cache.filter(c => c.type === TEXT_CHANNEL_TYPE).map(c => ({ id: c.id, name: c.name })),
        parents: guild.channels.cache.filter(c => c.type === MODMAIL_CATEGORY_TYPE).map(c => ({ id: c.id, name: c.name })),
        roles: guild.roles.cache.filter(r => r.id !== guild.id).map(r => ({ id: r.id, name: r.name })),
      });
    } catch (err) {
      console.error('[Dashboard API] GET /tickets:', err.stack);
      res.status(500).json({ error: publicMsg(err) });
    }
  });

  app.post('/api/guild/:guildId/tickets/config', requireAuth, requireGuildAdmin, (req, res) => {
    if (!req.body?.config || typeof req.body.config !== 'object') return res.status(400).json({ error: 'config requise' });
    try {
      res.json({ ok: true, config: ticketsMod.saveTicketConfig(req.guild, req.body?.config) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/guild/:guildId/tickets/publish', requireAuth, requireGuildAdmin, async (req, res) => {
    try {
      if (req.body?.config) ticketsMod.saveTicketConfig(req.guild, req.body.config);
      res.json({ ok: true, ...(await ticketsMod.publishPanel(req.guild)) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/guild/:guildId/tickets/unpublish', requireAuth, requireGuildAdmin, async (req, res) => {
    try {
      res.json({ ok: true, ...(await ticketsMod.unpublishPanel(req.guild)) });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // ── Split (vocaux + membres + presets) ────────────────────────────────
  function ensureSplitConfig(cfg) {
    if (!cfg.split) cfg.split = { presets: {}, active: 'default' };
    if (!cfg.split.presets) cfg.split.presets = {};
    if (!cfg.split.active) cfg.split.active = 'default';
    if (!cfg.split.presets[cfg.split.active]) cfg.split.presets[cfg.split.active] = { vocs: [], assignments: {} };
    return cfg;
  }

  app.get('/api/guild/:guildId/split/data', requireAuth, requireGuildAdmin, async (req, res) => {
    const guild = req.guild;
    await guild.members.fetch().catch(() => {});

    const channels = guild.channels.cache
      .filter(c => c.type === 2)
      .map(c => ({ id: c.id, name: c.name }));

    const members = guild.members.cache
      .filter(m => !m.user.bot)
      .map(m => ({ id: m.id, username: m.displayName, avatar: m.user.displayAvatarURL({ size: 64 }) }));

    const cfg = ensureSplitConfig(getConfig(guild.id));
    saveConfig(cfg);

    res.json({
      channels,
      members,
      presets: Object.keys(cfg.split.presets),
      active: cfg.split.active,
      preset: cfg.split.presets[cfg.split.active],
    });
  });

  app.get('/api/guild/:guildId/split/preset/:name', requireAuth, requireGuildAdmin, (req, res) => {
    const cfg = ensureSplitConfig(getConfig(req.guild.id));
    const preset = cfg.split.presets[req.params.name];
    if (!preset) return res.status(404).json({ error: 'Preset introuvable' });
    res.json(preset);
  });

  app.post('/api/guild/:guildId/split/save', requireAuth, requireGuildAdmin, (req, res) => {
    const { presetName, vocs, assignments } = req.body || {};
    if (!presetName) return res.status(400).json({ error: 'presetName requis' });
    const cfg = ensureSplitConfig(getConfig(req.guild.id));
    cfg.split.presets[presetName] = {
      vocs: Array.isArray(vocs) ? vocs : [],
      assignments: assignments && typeof assignments === 'object' ? assignments : {},
    };
    saveConfig(cfg);
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/split/active', requireAuth, requireGuildAdmin, (req, res) => {
    const { presetName } = req.body || {};
    const cfg = ensureSplitConfig(getConfig(req.guild.id));
    if (!cfg.split.presets[presetName]) return res.status(404).json({ error: 'Preset introuvable' });
    cfg.split.active = presetName;
    saveConfig(cfg);
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/split/delete', requireAuth, requireGuildAdmin, (req, res) => {
    const { presetName } = req.body || {};
    if (!presetName) return res.status(400).json({ error: 'presetName requis' });
    const cfg = ensureSplitConfig(getConfig(req.guild.id));
    if (!cfg.split.presets[presetName]) return res.status(404).json({ error: 'Preset introuvable' });
    if (Object.keys(cfg.split.presets).length === 1)
      return res.status(400).json({ error: 'Impossible de supprimer le dernier preset restant.' });
    delete cfg.split.presets[presetName];
    if (cfg.split.active === presetName) cfg.split.active = Object.keys(cfg.split.presets)[0];
    saveConfig(cfg);
    res.json({ ok: true, active: cfg.split.active });
  });

  // Lance le split : scanne TOUS les vocaux du serveur, déplace chaque membre
  // trouvé vers le vocal qui lui est assigné dans le preset (peu importe d'où il part).
  app.post('/api/guild/:guildId/split/run', requireAuth, requireGuildAdmin, async (req, res) => {
    const { presetName } = req.body || {};
    const cfg = ensureSplitConfig(getConfig(req.guild.id));
    const runPresetName = presetName || cfg.split.active;
    const preset = cfg.split.presets[runPresetName];
    if (!preset) return res.status(404).json({ error: 'Preset introuvable' });

    const moved = [], failed = [], skipped = [];
    const voiceChannels = req.guild.channels.cache.filter(c => c.type === 2);
    for (const channel of voiceChannels.values()) {
      for (const member of channel.members.values()) {
        const targetId = preset.assignments[member.id];
        if (!targetId || targetId === channel.id) { if (targetId !== channel.id) skipped.push(member.user.tag); continue; }
        const targetChannel = req.guild.channels.cache.get(targetId);
        if (!targetChannel) { failed.push(member.user.tag); continue; }
        try {
          await member.voice.setChannel(targetChannel);
          moved.push(member.user.tag);
        } catch {
          failed.push(member.user.tag);
        }
      }
    }
    res.json({ moved, failed, skipped });
  });

  // Regroupe tout le monde (présent dans n'importe quel vocal du serveur) dans un seul vocal.
  app.post('/api/guild/:guildId/split/regroup', requireAuth, requireGuildAdmin, async (req, res) => {
    const { destinationChannelId } = req.body || {};
    if (!destinationChannelId) return res.status(400).json({ error: 'destinationChannelId requis' });

    const dest = req.guild.channels.cache.get(destinationChannelId);
    if (!dest || dest.type !== 2) return res.status(400).json({ error: 'Vocal de destination invalide' });

    const moved = [], failed = [];
    const voiceChannels = req.guild.channels.cache.filter(c => c.type === 2 && c.id !== dest.id);
    for (const channel of voiceChannels.values()) {
      for (const member of channel.members.values()) {
        try {
          await member.voice.setChannel(dest);
          moved.push(member.user.tag);
        } catch {
          failed.push(member.user.tag);
        }
      }
    }
    res.json({ moved, failed });
  });

  const port = process.env.DASHBOARD_PORT || 3000;

  // ── Alertes de stream (YouTube / Twitch / Kick) ──────────────────────────
  const STREAM_ID_RE = /^[a-f0-9]{8}$/;
  const SNOWFLAKE_RE = /^\d{5,25}$/;
  const validRole = r => r == null || r === '' || ['none', 'everyone', 'here'].includes(r) || SNOWFLAKE_RE.test(String(r));
  const publicEntry = e => ({ id: e.id, platform: e.platform, name: e.name, url: e.url, channelId: e.channelId, roleId: e.roleId, message: e.message, notifyLive: e.notifyLive, notifyVideo: e.notifyVideo, isLive: e.isLive });

  // ── Anti-raid, musique, vocaux temporaires ──────────────────────────────
  const antiraidStore = require('../modules/antiraid/store');
  const antiraidDetector = require('../modules/antiraid/detector');
  const musicStore = require('../modules/music/store');
  const musicPlayer = require('../modules/music/player');
  const tempStore = require('../modules/tempvoice/store');

  const textChannelsOf = g => g.channels.cache.filter(c => c.type === 0 || c.type === 5).map(c => ({ id: c.id, name: c.name }));
  const rolesOf = g => g.roles.cache.filter(r => r.id !== g.id && !r.managed).map(r => ({ id: r.id, name: r.name }));
  const idOrNull = v => (v === '' || v === null || v === undefined) ? null : String(v);

  app.get('/api/guild/:guildId/antiraid', requireAuth, requireGuildAdmin, (req, res) => {
    res.json({ config: antiraidStore.get(req.guild.id), channels: textChannelsOf(req.guild), roles: rolesOf(req.guild), canEdit: !!req.isAdmin });
  });

  app.post('/api/guild/:guildId/antiraid', requireAuth, requireGuildAdmin, requireRealAdmin, (req, res) => {
    const b = req.body || {};
    const patch = {};
    for (const k of ['enabled']) if (k in b) patch[k] = !!b[k];
    for (const k of ['joinCount', 'windowSec', 'minAccountAgeDays', 'timeoutMinutes']) {
      if (k in b) { if (!Number.isFinite(Number(b[k]))) return res.status(400).json({ error: 'Nombre invalide' }); patch[k] = b[k]; }
    }
    if ('action' in b) { if (!antiraidStore.ACTIONS.includes(b.action)) return res.status(400).json({ error: 'Réaction inconnue' }); patch.action = b.action; }
    if ('logChannelId' in b) {
      const id = idOrNull(b.logChannelId);
      if (id && (!SNOW.test(id) || !textChannelsOf(req.guild).some(c => c.id === id))) return res.status(400).json({ error: 'Salon invalide' });
      patch.logChannelId = id;
    }
    if ('pingRoleId' in b) {
      const id = idOrNull(b.pingRoleId);
      if (id && (!SNOW.test(id) || id === req.guild.id || !req.guild.roles.cache.has(id))) return res.status(400).json({ error: 'Rôle invalide' });
      patch.pingRoleId = id;
    }
    res.json({ ok: true, config: antiraidStore.update(req.guild.id, patch) });
  });

  app.post('/api/guild/:guildId/antiraid/test', requireAuth, requireGuildAdmin, requireRealAdmin, async (req, res) => {
    const ok = await antiraidDetector.sendTest(req.guild);
    res.json({ ok });
  });

  app.get('/api/guild/:guildId/music', requireAuth, requireGuildAdmin, (req, res) => {
    const { statusMessageId, ...config } = musicStore.get(req.guild.id);
    res.json({ config, roles: rolesOf(req.guild), channels: textChannelsOf(req.guild), state: musicPlayer.stateOf(req.guild.id) });
  });

  app.post('/api/guild/:guildId/music', requireAuth, requireGuildAdmin, (req, res) => {
    const b = req.body || {};
    const patch = {};
    if ('djRoleId' in b) {
      const id = idOrNull(b.djRoleId);
      if (id && (!SNOW.test(id) || id === req.guild.id || !req.guild.roles.cache.has(id))) return res.status(400).json({ error: 'Rôle invalide' });
      patch.djRoleId = id;
    }
    for (const k of ['defaultVolume', 'maxQueue', 'leaveEmptyMinutes']) {
      if (k in b) { if (!Number.isFinite(Number(b[k]))) return res.status(400).json({ error: 'Nombre invalide' }); patch[k] = b[k]; }
    }
    if ('announce' in b) patch.announce = !!b.announce;
    if ('statusChannelId' in b) {
      const id = idOrNull(b.statusChannelId);
      const ch = id && SNOW.test(id) ? req.guild.channels.cache.get(id) : null;
      if (id && (!ch || (ch.type !== 0 && ch.type !== 5))) return res.status(400).json({ error: 'Salon invalide' });
      patch.statusChannelId = id;
    }
    const saved = musicStore.update(req.guild.id, patch);
    if ('statusChannelId' in patch && saved.statusChannelId) musicPanel.refresh(req.guild, musicPlayer.get(req.guild.id)).catch(() => {});
    const { statusMessageId, ...config } = saved;
    res.json({ ok: true, config });
  });

  app.post('/api/guild/:guildId/music/control', requireAuth, requireGuildAdmin, (req, res) => {
    const s = musicPlayer.get(req.guild.id);
    if (!s) return res.status(409).json({ error: 'Rien n\'est en cours de lecture' });
    switch (req.body?.action) {
      case 'pause': s.pause(); break;
      case 'resume': s.resume(); break;
      case 'skip': s.skip(); break;
      case 'previous': if (!s.previous()) return res.status(409).json({ error: 'Aucun titre précédent' }); break;
      case 'stop': s.destroy(); break;
      default: return res.status(400).json({ error: 'Action inconnue' });
    }
    res.json({ ok: true, state: musicPlayer.stateOf(req.guild.id) });
  });

  app.get('/api/guild/:guildId/tempvoice', requireAuth, requireGuildAdmin, (req, res) => {
    const g = req.guild;
    const cfg = tempStore.get(g.id);
    const active = Object.entries(cfg.temp || {}).map(([id, owner]) => {
      const ch = g.channels.cache.get(id);
      return ch ? { id, name: ch.name, owner: g.members.cache.get(owner)?.displayName || owner, members: ch.members?.size ?? 0 } : null;
    }).filter(Boolean);
    const { temp, ...config } = cfg;
    res.json({
      config,
      voiceChannels: g.channels.cache.filter(c => c.type === 2).map(c => ({ id: c.id, name: c.name })),
      categories: g.channels.cache.filter(c => c.type === 4).map(c => ({ id: c.id, name: c.name })),
      active,
    });
  });

  app.post('/api/guild/:guildId/tempvoice', requireAuth, requireGuildAdmin, (req, res) => {
    const b = req.body || {};
    const g = req.guild;
    const patch = {};
    if ('enabled' in b) patch.enabled = !!b.enabled;
    if ('hubChannelId' in b) {
      const id = idOrNull(b.hubChannelId);
      if (id && (!SNOW.test(id) || g.channels.cache.get(id)?.type !== 2)) return res.status(400).json({ error: 'Salon vocal invalide' });
      patch.hubChannelId = id;
    }
    if ('categoryId' in b) {
      const id = idOrNull(b.categoryId);
      if (id && (!SNOW.test(id) || g.channels.cache.get(id)?.type !== 4)) return res.status(400).json({ error: 'Catégorie invalide' });
      patch.categoryId = id;
    }
    if ('nameTemplate' in b) { if (typeof b.nameTemplate !== 'string') return res.status(400).json({ error: 'Nom invalide' }); patch.nameTemplate = b.nameTemplate; }
    if ('userLimit' in b) { if (!Number.isFinite(Number(b.userLimit))) return res.status(400).json({ error: 'Nombre invalide' }); patch.userLimit = b.userLimit; }
    const { temp, ...config } = tempStore.update(g.id, patch);
    res.json({ ok: true, config });
  });

  app.get('/api/guild/:guildId/streams', requireAuth, requireGuildAdmin, (req, res) => {
    const g = streamStore.getGuild(req.guild.id);
    res.json({
      channelId: g.channelId, roleId: g.roleId,
      entries: Object.values(g.entries).map(publicEntry),
      providers: Object.fromEntries(Object.entries(streamProviders).map(([k, p]) => [k, p.available()])),
      channels: req.guild.channels.cache.filter(c => c.type === TEXT_CHANNEL_TYPE).map(c => ({ id: c.id, name: c.name })),
      roles: req.guild.roles.cache.filter(r => r.id !== req.guild.id).map(r => ({ id: r.id, name: r.name })),
    });
  });

  app.post('/api/guild/:guildId/streams/defaults', requireAuth, requireGuildAdmin, (req, res) => {
    const { channelId, roleId } = req.body || {};
    if (channelId && !req.guild.channels.cache.has(String(channelId))) return res.status(400).json({ error: 'Salon invalide' });
    if (!validRole(roleId)) return res.status(400).json({ error: 'Rôle invalide' });
    streamStore.setDefaults(req.guild.id, { channelId: channelId || null, roleId: roleId && roleId !== 'none' ? roleId : null });
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/streams/add', requireAuth, requireGuildAdmin, async (req, res) => {
    const { platform, input, channelId, roleId, message, notifyLive, notifyVideo } = req.body || {};
    const provider = streamProviders[platform];
    if (!provider) return res.status(400).json({ error: 'Plateforme invalide' });
    if (!provider.available()) return res.status(400).json({ error: `${platform} n'est pas activé sur ce bot (clés API manquantes)` });
    if (typeof input !== 'string' || !input.trim() || input.length > 200) return res.status(400).json({ error: 'Chaîne invalide' });
    if (channelId && !req.guild.channels.cache.has(String(channelId))) return res.status(400).json({ error: 'Salon invalide' });
    if (!validRole(roleId)) return res.status(400).json({ error: 'Rôle invalide' });
    if (message != null && (typeof message !== 'string' || message.length > 500)) return res.status(400).json({ error: 'Message trop long (500 caractères max)' });
    try {
      const r = await provider.resolve(input);
      let seenVideos = [];
      if (platform === 'youtube') {
        const c = await provider.check({ externalId: r.externalId, notifyLive: false }).catch(() => ({ videos: [] }));
        seenVideos = (c.videos || []).map(v => v.id);
      }
      const entry = streamStore.addEntry(req.guild.id, {
        platform, ...r, channelId: channelId || null, roleId: roleId === '' ? null : (roleId ?? null),
        message: message || '', notifyLive: notifyLive !== false, notifyVideo: notifyVideo !== false, seenVideos,
      });
      res.json({ ok: true, entry: publicEntry(entry) });
    } catch (err) { res.status(400).json({ error: err.message }); }
  });

  app.post('/api/guild/:guildId/streams/update', requireAuth, requireGuildAdmin, (req, res) => {
    const { id, channelId, roleId, message, notifyLive, notifyVideo } = req.body || {};
    if (!STREAM_ID_RE.test(String(id))) return res.status(400).json({ error: 'Identifiant invalide' });
    if (channelId && !req.guild.channels.cache.has(String(channelId))) return res.status(400).json({ error: 'Salon invalide' });
    if (!validRole(roleId)) return res.status(400).json({ error: 'Rôle invalide' });
    if (message != null && (typeof message !== 'string' || message.length > 500)) return res.status(400).json({ error: 'Message trop long (500 caractères max)' });
    const cur = streamStore.getGuild(req.guild.id).entries[id];
    if (!cur) return res.status(404).json({ error: 'Chaîne introuvable' });
    const e = streamStore.updateEntry(req.guild.id, id, {
      channelId: channelId || null, roleId: roleId === '' ? null : (roleId ?? null), message: message || '',
      notifyLive: notifyLive !== false, notifyVideo: cur.platform === 'youtube' ? notifyVideo !== false : false,
    });
    res.json({ ok: true, entry: publicEntry(e) });
  });

  app.post('/api/guild/:guildId/streams/remove', requireAuth, requireGuildAdmin, (req, res) => {
    const id = String((req.body || {}).id);
    if (!STREAM_ID_RE.test(id)) return res.status(400).json({ error: 'Identifiant invalide' });
    if (!streamStore.removeEntry(req.guild.id, id)) return res.status(404).json({ error: 'Chaîne introuvable' });
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/streams/test', requireAuth, requireGuildAdmin, async (req, res) => {
    const id = String((req.body || {}).id);
    if (!STREAM_ID_RE.test(id)) return res.status(400).json({ error: 'Identifiant invalide' });
    const g = streamStore.getGuild(req.guild.id);
    const entry = g.entries[id];
    if (!entry) return res.status(404).json({ error: 'Chaîne introuvable' });
    try {
      await streamNotifier.send(req.guild, entry, g, 'live', { title: 'Alerte de test', url: entry.url, game: 'Test' });
      res.json({ ok: true });
    } catch (err) { res.status(400).json({ error: err.message }); }
  });


  // ── Page Infos : statistiques complètes et rapport hebdomadaire ───────────
  app.get('/api/guild/:guildId/overview', requireAuth, requireGuildAdmin, async (req, res) => {
    const days = Number(req.query.days) || 7;
    if (!PERIODS.includes(days)) return res.status(400).json({ error: 'Période invalide (1, 7, 30 ou 90 jours)' });
    try {
      const data = await buildOverview(client, req.guild, days, MODULES);
      const ar = antiraidStore.get(req.guild.id), mu = musicPlayer.stateOf(req.guild.id), mc = musicStore.get(req.guild.id), tv = tempStore.get(req.guild.id);
      const dayAgo = Date.now() - 86400000;
      data.tools = {
        antiraid: { enabled: !!ar.enabled, action: ar.action, joinCount: ar.joinCount, windowSec: ar.windowSec, incidentsTotal: (ar.incidents || []).length, incidents24h: (ar.incidents || []).filter(i => i.ts >= dayAgo).length },
        music: { playing: !!mu.current, paused: !!mu.paused, title: mu.current ? mu.current.title : null, queueLength: mu.queueLength, statusChannel: mc.statusChannelId ? (req.guild.channels.cache.get(mc.statusChannelId)?.name || null) : null },
        tempvoice: { enabled: !!tv.enabled, active: Object.keys(tv.temp || {}).filter(id => req.guild.channels.cache.has(id)).length },
      };
      data.reportChannels = req.guild.channels.cache.filter(c => c.type === TEXT_CHANNEL_TYPE).map(c => ({ id: c.id, name: c.name }));
      res.json(data);
    } catch (err) { console.error('[Dashboard API] overview :', err); res.status(500).json({ error: 'Impossible de calculer les statistiques' }); }
  });

  app.post('/api/guild/:guildId/report', requireAuth, requireGuildAdmin, (req, res) => {
    const { channelId, day, hour } = req.body || {};
    if (channelId && !req.guild.channels.cache.has(String(channelId))) return res.status(400).json({ error: 'Salon invalide' });
    if (!Number.isInteger(day) || day < 0 || day > 6) return res.status(400).json({ error: 'Jour invalide' });
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return res.status(400).json({ error: 'Heure invalide' });
    analyticsStore.setReport(req.guild.id, { channelId: channelId || null, day, hour });
    res.json({ ok: true });
  });

  app.post('/api/guild/:guildId/report/send', requireAuth, requireGuildAdmin, async (req, res) => {
    try { await weeklyReport.sendReport(client, req.guild, MODULES); res.json({ ok: true }); }
    catch (err) { res.status(400).json({ error: err.message }); }
  });

  const host = process.env.DASHBOARD_HOST || '0.0.0.0';
  const certPath = process.env.DASHBOARD_TLS_CERT, keyPath = process.env.DASHBOARD_TLS_KEY;
  if (certPath && keyPath) {
    // HTTPS direct (ex : certificat Let's Encrypt). Le certificat est relu tous les jours : le renouvellement n'exige aucun redémarrage.
    const readTls = () => ({ cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath), minVersion: 'TLSv1.2' });
    const server = https.createServer(readTls(), app);
    setInterval(() => { try { server.setSecureContext(readTls()); } catch (e) { console.error('[Dashboard API] Rechargement du certificat impossible :', e.message); } }, 24 * 3600_000).unref();
    server.listen(port, host, () => console.log(`[Dashboard API] HTTPS en écoute sur ${host}:${port}`));
  } else {
    app.listen(port, host, () => console.log(`[Dashboard API] HTTP en écoute sur ${host}:${port}${process.env.NODE_ENV === 'production' ? ' (sans TLS : à éviter en production)' : ''}`));
  }
}

module.exports = { startDashboardApi };
