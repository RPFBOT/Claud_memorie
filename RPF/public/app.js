const $ = sel => document.querySelector(sel);
let token = null, currentGuild = null;
let state = { channels:[], members:[], assignments:{}, vocs:[], selected:null };

function setStatus(msg, isError) {
  const el = $('#status');
  el.textContent = msg || '';
  el.style.color = isError ? '#ed4245' : '#a29db2';
}

const API_BASE_URL = location.origin; // le dashboard est servi par le bot : même adresse que l'API
function apiBase() { return API_BASE_URL.replace(/\/$/, ''); }
function authHeaders(json) {
  const h = { Authorization: `Bearer ${token}` };
  if (json) h['Content-Type'] = 'application/json';
  return h;
}
// ── Sécurité : échappement, URL d'images, session ─────────────────────────
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }
// seules les images hébergées par Discord sont acceptées
function safeImg(u) { return /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//.test(String(u || '')) ? u : ''; }
const ID_RE = /^\d{5,25}$/;
const enc = encodeURIComponent;
function endSession() {
  token = null;
  try { sessionStorage.removeItem('dash_token'); localStorage.removeItem('dash_token'); } catch (e) {}
  showView('login');
  $('#logoutBtn').classList.add('hidden');
  $('#inviteBtn').classList.add('hidden');
}
async function api(path, opts = {}) {
  let res;
  try {
    res = await fetch(apiBase() + path, {
      ...opts,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(20000),
      headers: { ...authHeaders(!!opts.body), ...(opts.headers || {}) },
    });
  } catch (err) {
    throw new Error(err.name === 'TimeoutError' ? 'L\'API ne répond pas' : 'API injoignable');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { endSession(); throw new Error(data.error || 'Session expirée. Reconnecte-toi.'); }
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

// ── Init / restauration session ──────────────────────────────────────────
// Le jeton reste en sessionStorage : il disparaît à la fermeture de l'onglet.
const hashToken = new URLSearchParams(location.hash.slice(1)).get('token');
try { localStorage.removeItem('dash_token'); } catch (e) {} // ancien emplacement
if (hashToken) {
  history.replaceState(null, '', location.pathname + location.search);
  if (/^[A-Za-z0-9._~+\/=-]{16,2048}$/.test(hashToken)) {
    token = hashToken;
    try { sessionStorage.setItem('dash_token', token); } catch (e) {}
  }
} else {
  try { token = sessionStorage.getItem('dash_token'); } catch (e) { token = null; }
}

if (token) showGuilds();

$('#loginBtn').onclick = () => {
  location.href = apiBase() + '/auth/login';
};

$('#logoutBtn').onclick = () => {
  // Ferme la session côté serveur (le jeton ne sert plus), puis côté navigateur
  if (token) fetch(apiBase() + '/auth/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, referrerPolicy: 'no-referrer', credentials: 'omit' }).catch(() => {});
  endSession();
};

$('#backBtn').onclick = showGuilds;

$('#inviteBtn').onclick = async () => {
  try {
    const cfg = await api('/api/config');
    const url = `https://discord.com/api/oauth2/authorize?client_id=${enc(cfg.clientId)}&permissions=1099931446359&scope=bot%20applications.commands`;
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

function showView(name) {
  ['login', 'guilds', 'guild'].forEach(v => $('#view-' + v).classList.toggle('hidden', v !== name));
}

async function showGuilds() {
  showView('guilds');
  $('#logoutBtn').classList.remove('hidden');
  $('#inviteBtn').classList.remove('hidden');
  setStatus('Chargement des serveurs…');
  try {
    const guilds = await api('/api/guilds');
    $('#guildList').innerHTML = guilds.map(g => `
      <div class="guild-card" data-id="${esc(g.id)}">
        <img src="${esc(safeImg(g.icon))}" alt="" referrerpolicy="no-referrer">
        <div><div class="name">${esc(g.name)}</div><div class="sub">${esc(g.memberCount)} membres</div></div>
      </div>`).join('') || '<p style="color:var(--muted)">Aucun serveur trouvé où tu es admin et où le bot est présent.</p>';
    document.querySelectorAll('.guild-card').forEach(el => el.onclick = () => openGuild(el.dataset.id));
    setStatus('');
  } catch (err) {
    setStatus('Échec : ' + err.message, true);
  }
}

let isAdminView = false;
const ADMIN_ONLY_TABS = ['perms', 'setup', 'antiraid', 'music', 'tempvoice'];
async function openGuild(id) {
  if (!ID_RE.test(String(id))) return setStatus('Identifiant de serveur invalide.', true);
  currentGuild = id;
  showView('guild');
  try {
    const [info, stats] = await Promise.all([
      api(`/api/guild/${enc(id)}/info`),
      api(`/api/guild/${enc(id)}/stats`),
    ]);
    $('#ghIcon').style.display = ''; $('#ghIcon').src = safeImg(info.icon);
    $('#ghName').textContent = info.name;

    isAdminView = !!info.isAdmin;
    document.querySelectorAll('.tab').forEach(t => { if (ADMIN_ONLY_TABS.includes(t.dataset.tab)) t.classList.toggle('hidden', !isAdminView); });
    document.querySelectorAll('.tab')[0].click();
    loadModules();
    loadCommandsAndRoles();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

// En-tête de chaque page : catégorie du menu au-dessus, nom de la page en titre
(() => {
  let group = '';
  for (const el of document.querySelector('.tabs').children) {
    if (el.classList.contains('tab-group')) { group = el.textContent.trim(); continue; }
    const pane = document.getElementById('tab-' + el.dataset.tab);
    if (!pane || pane.querySelector(':scope > .page-head')) continue;
    const head = document.createElement('div');
    head.className = 'page-head';
    const cat = document.createElement('span'); cat.textContent = group;
    const h = document.createElement('h2'); h.textContent = el.textContent.trim();
    head.append(cat, h);
    pane.prepend(head);
  }
})();

document.querySelectorAll('.tab').forEach(t => t.onclick = () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
  t.classList.add('active');
  ['infos', 'modules', 'perms', 'split', 'stats', 'modmail', 'logs', 'welcome', 'rr', 'setup', 'calendar', 'tickets', 'streams', 'antiraid', 'music', 'tempvoice'].forEach(id => $('#tab-' + id).classList.toggle('hidden', id !== t.dataset.tab));
  if (t.dataset.tab === 'split' && !state.channels.length) loadSplitData();
  if (t.dataset.tab === 'stats') loadStats();
  if (t.dataset.tab === 'modmail') loadModmail();
  if (t.dataset.tab === 'logs') loadLogs();
  if (t.dataset.tab === 'welcome') loadWelcome();
  if (t.dataset.tab === 'rr') loadReactionRoles();
  if (t.dataset.tab === 'setup') loadSetup();
  if (t.dataset.tab === 'calendar') loadCalendar();
  if (t.dataset.tab === 'tickets') loadTickets();
  if (t.dataset.tab === 'streams') loadStreams();
  if (t.dataset.tab === 'antiraid') loadAntiraid();
  if (t.dataset.tab === 'music') loadMusic();
  if (t.dataset.tab === 'tempvoice') loadTempvoice();
  if (t.dataset.tab === 'infos') startOverview(); else stopOverview();
});

// ── Bienvenue / Départ ──────────────────────────────────────────────────
async function loadWelcome() {
  try {
    const data = await api(`/api/guild/${enc(currentGuild)}/welcome`);

    const chOptions = '<option value="">Aucun</option>' + data.channels.map(c => `<option value="${esc(c.id)}">#${esc(c.name)}</option>`).join('');
    $('#wcChannelSelect').innerHTML = chOptions;
    $('#wcLeaveChannelSelect').innerHTML = chOptions;
    $('#wcChannelSelect').value = data.channel || '';
    $('#wcLeaveChannelSelect').value = data.leaveChannel || '';

    $('#wcAutoroleSelect').innerHTML = '<option value="">Aucun</option>' + rolesCache.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');
    $('#wcAutoroleSelect').value = data.autorole || '';

    $('#wcMessage').value = data.message || '';
    $('#wcDmMessage').value = data.dmMessage || '';
    $('#wcLeaveMessage').value = data.leaveMessage || '';
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

$('#wcSaveBtn').onclick = async () => {
  try {
    await api(`/api/guild/${enc(currentGuild)}/welcome`, {
      method: 'POST',
      body: JSON.stringify({
        channel: $('#wcChannelSelect').value || null,
        message: $('#wcMessage').value,
        autorole: $('#wcAutoroleSelect').value || null,
        dmMessage: $('#wcDmMessage').value,
        leaveChannel: $('#wcLeaveChannelSelect').value || null,
        leaveMessage: $('#wcLeaveMessage').value,
      }),
    });
    setStatus('Configuration bienvenue sauvegardée.');
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

// ── Logs ─────────────────────────────────────────────────────────────────
async function loadLogs() {
  try {
    const data = await api(`/api/guild/${enc(currentGuild)}/logs`);

    $('#logsChannelSelect').innerHTML = '<option value="">Aucun</option>' + data.channels.map(c =>
      `<option value="${esc(c.id)}" ${c.id === data.channelId ? 'selected' : ''}># ${esc(c.name)}</option>`).join('');
    $('#ticketsLogChannelSelect').innerHTML = '<option value="">Aucun</option>' + data.channels.map(c =>
      `<option value="${esc(c.id)}" ${c.id === data.ticketsLogChannel ? 'selected' : ''}># ${esc(c.name)}</option>`).join('');

    $('#logsEventList').innerHTML = data.allEvents.map(e => `
      <div class="module-row">
        <span>${esc(e.label)}</span>
        <label class="switch">
          <input type="checkbox" data-log-event="${esc(e.key)}" ${data.events.includes(e.key) ? 'checked' : ''}>
          <span class="slider"></span>
        </label>
      </div>`).join('');
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

$('#logsSaveBtn').onclick = async () => {
  const channelId = $('#logsChannelSelect').value;
  const events = [...document.querySelectorAll('[data-log-event]')].filter(el => el.checked).map(el => el.dataset.logEvent);
  try {
    await api(`/api/guild/${enc(currentGuild)}/logs`, { method: 'POST', body: JSON.stringify({ channelId, events }) });
    setStatus('Logs sauvegardés.');
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

$('#ticketsLogSaveBtn').onclick = async () => {
  const channelId = $('#ticketsLogChannelSelect').value;
  try {
    await api(`/api/guild/${enc(currentGuild)}/logs/tickets`, { method: 'POST', body: JSON.stringify({ channelId }) });
    setStatus('Salon de logs tickets sauvegardé.');
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

// ── ModMail ──────────────────────────────────────────────────────────────
async function loadModmail() {
  try {
    const data = await api(`/api/guild/${enc(currentGuild)}/modmail`);
    $('#modmailInactive').classList.toggle('hidden', data.active);
    $('#modmailActive').classList.toggle('hidden', !data.active);

    if (!data.active) { setStatus(''); return; }

    $('#mmCategorySelect').innerHTML = data.categories.map(c =>
      `<option value="${esc(c.id)}" ${c.id === data.categoryId ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    $('#mmRoleSelect').innerHTML = '<option value="">Aucun</option>' + rolesCache.map(r =>
      `<option value="${esc(r.id)}" ${r.id === data.supportRoleId ? 'selected' : ''}>${esc(r.name)}</option>`).join('');

    renderPresets(data.presets);
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

function renderPresets(presets) {
  $('#mmPresetList').innerHTML = presets.map(p => `
    <div class="grant-item"><b>${esc(p.name)}</b> — ${esc(p.text.slice(0, 60))}${p.text.length > 60 ? '…' : ''}
      <button data-preset="${esc(p.name)}">Retirer</button>
    </div>`).join('') || '<p style="color:var(--muted);font-size:13px">Aucun preset.</p>';
  document.querySelectorAll('[data-preset]').forEach(b => b.onclick = async () => {
    try {
      const r = await api(`/api/guild/${enc(currentGuild)}/modmail/preset/remove`, {
        method: 'POST', body: JSON.stringify({ name: b.dataset.preset }),
      });
      renderPresets(r.presets);
    } catch (err) { setStatus('Échec : ' + err.message, true); }
  });
}

$('#mmActivateBtn').onclick = async () => {
  try {
    await api(`/api/guild/${enc(currentGuild)}/modmail/activate`, { method: 'POST' });
    loadModmail();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

$('#mmDeactivateBtn').onclick = async () => {
  if (!confirm('Désactiver les tickets DM sur ce serveur ?')) return;
  try {
    await api(`/api/guild/${enc(currentGuild)}/modmail/deactivate`, { method: 'POST' });
    loadModmail();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

$('#mmSaveBtn').onclick = async () => {
  try {
    await api(`/api/guild/${enc(currentGuild)}/modmail/config`, {
      method: 'POST',
      body: JSON.stringify({ categoryId: $('#mmCategorySelect').value, supportRoleId: $('#mmRoleSelect').value || null }),
    });
    setStatus('Configuration ModMail sauvegardée.');
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

$('#mmAddPresetBtn').onclick = async () => {
  const name = $('#mmPresetName').value.trim();
  const text = $('#mmPresetText').value.trim();
  if (!name || !text) return setStatus('Renseigne un nom et un texte.', true);
  try {
    const r = await api(`/api/guild/${enc(currentGuild)}/modmail/preset/add`, {
      method: 'POST', body: JSON.stringify({ name, text }),
    });
    $('#mmPresetName').value = '';
    $('#mmPresetText').value = '';
    renderPresets(r.presets);
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

// ── Stats / Rank ─────────────────────────────────────────────────────────
async function loadStats() {
  try {
    const leaderboard = await api(`/api/guild/${enc(currentGuild)}/leaderboard`);

    $('#rankList').innerHTML = leaderboard.map((m, i) => `
      <div class="rank-item">
        <div class="pos">#${i + 1}</div>
        <img src="${esc(safeImg(m.avatar))}" alt="" referrerpolicy="no-referrer">
        <div class="name">${esc(m.username)}</div>
        <div class="xp">${esc(m.xp)} XP</div>
        <div class="lvl">Niv. ${esc(m.level)}</div>
      </div>`).join('') || '<p style="color:var(--muted);font-size:13px">Pas encore de données XP.</p>';
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

// ── Modules ───────────────────────────────────────────────────────────────
const TAB_MODULE_MAP = { split: 'split', modmail: 'modmail', perms: 'perms', stats: 'stats', logs: 'logs', welcome: 'welcome', rr: 'reactionRoles', setup: 'setup', calendar: 'calendar', tickets: 'tickets', antiraid: 'antiraid', music: 'music', tempvoice: 'tempvoice' };

function applyModuleVisibility(modules) {
  const state = Object.fromEntries(modules.map(m => [m.key, m.enabled]));
  document.querySelectorAll('.tab').forEach(t => {
    const key = TAB_MODULE_MAP[t.dataset.tab];
    if (!key) return; // Infos et Modules restent toujours visibles
    t.classList.toggle('hidden', state[key] === false || (!isAdminView && ADMIN_ONLY_TABS.includes(t.dataset.tab)));
  });
  const active = document.querySelector('.tab.active');
  if (active && active.classList.contains('hidden')) {
    document.querySelector('.tab[data-tab="infos"]').click();
  }
}

const MODULE_INFO = {
  welcome:       { group: 'Communauté', desc: 'Message d\'accueil et rôle automatique pour les nouveaux membres', tab: 'welcome' },
  stats:         { group: 'Communauté', desc: 'Classement XP du serveur', tab: 'stats' },
  leveling:      { group: 'Communauté', desc: 'XP et niveaux gagnés en discutant' },
  giveaway:      { group: 'Communauté', desc: 'Concours avec tirage au sort' },
  polls:         { group: 'Communauté', desc: 'Sondages interactifs' },
  reactionRoles: { group: 'Communauté', desc: 'Rôles donnés en cliquant sur une réaction', tab: 'rr' },
  serverTag:     { group: 'Communauté', desc: 'Rôle lié au tag du serveur' },
  calendar:      { group: 'Communauté', desc: 'Calendrier d\'événements et anniversaires', tab: 'calendar' },
  streams:       { group: 'Communauté', desc: 'Alertes quand une chaîne YouTube, Twitch ou Kick démarre un direct ou sort une vidéo', tab: 'streams' },
  aiChat:        { group: 'Communauté', desc: 'Assistant IA avec la commande /ia' },
  tickets:       { group: 'Support', desc: 'Tickets ouverts depuis un panel dans le serveur', tab: 'tickets' },
  modmail:       { group: 'Support', desc: 'Tickets par message privé avec le bot', tab: 'modmail' },
  logs:          { group: 'Support', desc: 'Journal des événements du serveur dans un salon', tab: 'logs' },
  automod:       { group: 'Sécurité et outils', desc: 'Modération automatique des messages' },
  antiraid:      { group: 'Sécurité et outils', desc: 'Détecte les arrivées en masse et prévient le staff', tab: 'antiraid' },
  perms:         { group: 'Sécurité et outils', desc: 'Réserver des commandes à des rôles ou des membres', tab: 'perms' },
  setup:         { group: 'Sécurité et outils', desc: 'Création automatique de salons, catégories et rôles', tab: 'setup' },
  split:         { group: 'Sécurité et outils', desc: 'Répartir les membres dans des salons vocaux', tab: 'split' },
  music:         { group: 'Sécurité et outils', desc: 'Musique dans un salon vocal avec message de statut', tab: 'music' },
  tempvoice:     { group: 'Sécurité et outils', desc: 'Un salon vocal par membre, supprimé quand il se vide', tab: 'tempvoice' },
};
const MODULE_GROUPS = ['Communauté', 'Support', 'Sécurité et outils', 'Autres'];
let modulesState = [];

function renderModules() {
  const q = ($('#modFilter').value || '').trim().toLowerCase();
  const on = modulesState.filter(m => m.enabled).length;
  $('#modCount').textContent = `${on} module${on > 1 ? 's' : ''} actif${on > 1 ? 's' : ''} sur ${modulesState.length}`;
  const html = MODULE_GROUPS.map(g => {
    const all = modulesState.filter(m => (MODULE_INFO[m.key]?.group || 'Autres') === g);
    const shown = all.filter(m => !q || (m.label + ' ' + (MODULE_INFO[m.key]?.desc || '')).toLowerCase().includes(q));
    if (!shown.length) return '';
    return `<section class="mod-group"><h3>${esc(g)} <span>${all.filter(m => m.enabled).length} / ${all.length} actifs</span></h3><div class="mod-grid">${shown.map(m => {
      const info = MODULE_INFO[m.key] || {};
      return `<div class="mod-card${m.enabled ? '' : ' off'}" data-card="${esc(m.key)}">
        <div class="mod-top"><div><div class="mod-name">${esc(m.label)}</div><div class="mod-desc">${esc(info.desc || '')}</div></div>
          <label class="switch"><input type="checkbox" data-key="${esc(m.key)}" aria-label="${esc(m.label)}" ${m.enabled ? 'checked' : ''}><span class="slider"></span></label></div>
        <div class="mod-foot"><span class="mod-state"><i></i>${m.enabled ? 'Activé' : 'Désactivé'}</span>
          ${info.tab ? `<button class="secondary mod-open" data-open="${esc(info.tab)}">Configurer</button>` : ''}</div>
      </div>`;
    }).join('')}</div></section>`;
  }).join('');
  $('#moduleList').innerHTML = html || '<p class="mod-empty">Aucun module ne correspond.</p>';
  document.querySelectorAll('#moduleList [data-key]').forEach(el => el.onchange = async () => {
    const m = modulesState.find(x => x.key === el.dataset.key);
    try {
      await api(`/api/guild/${enc(currentGuild)}/modules`, { method: 'POST', body: JSON.stringify({ key: el.dataset.key, enabled: el.checked }) });
      m.enabled = el.checked;
      setStatus(`${m.label} : ${el.checked ? 'activé' : 'désactivé'}.`);
      applyModuleVisibility(modulesState);
      renderModules();
    } catch (err) { el.checked = !el.checked; setStatus('Échec : ' + err.message, true); }
  });
  document.querySelectorAll('#moduleList [data-open]').forEach(b => b.onclick = () => document.querySelector(`.tab[data-tab="${b.dataset.open}"]`)?.click());
}
$('#modFilter').oninput = renderModules;

async function loadModules() {
  try {
    modulesState = await api(`/api/guild/${enc(currentGuild)}/modules`);
    applyModuleVisibility(modulesState);
    renderModules();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

// ── Permissions ──────────────────────────────────────────────────────────
let rolesCache = [], membersCache = [];
// ── Menus déroulants à choix multiples ────────────────────────────────────
const MS = {};
function msInit(id, label, onChange) {
  const root = $('#' + id);
  MS[id] = { root, label, items: [], sel: new Set(), onChange };
  root.innerHTML = `<summary></summary><div class="ms-pop">
    <input type="search" placeholder="Rechercher" aria-label="Rechercher">
    <div class="ms-acts"><button type="button" data-a="all">Tout</button><button type="button" data-a="none">Aucun</button></div>
    <div class="ms-list" role="group"></div></div>`;
  root.querySelector('input').oninput = () => msRender(id);
  root.querySelectorAll('.ms-acts button').forEach(b => b.onclick = () => {
    const m = MS[id];
    const q = root.querySelector('input').value.trim().toLowerCase();
    const shown = m.items.filter(x => !q || x.name.toLowerCase().includes(q));
    shown.forEach(x => b.dataset.a === 'all' ? m.sel.add(x.id) : m.sel.delete(x.id));
    msRender(id); m.onChange && m.onChange();
  });
  root.addEventListener('toggle', () => { if (root.open) { document.querySelectorAll('.ms[open]').forEach(o => { if (o !== root) o.open = false; }); root.querySelector('input').focus(); } });
  msRender(id);
}
function msSet(id, items) {
  const m = MS[id];
  m.items = items.map(x => ({ id: String(x.id), name: String(x.name ?? x.username ?? x.id) }));
  const ids = new Set(m.items.map(x => x.id));
  m.sel = new Set([...m.sel].filter(v => ids.has(v)));
  msRender(id);
}
function msSelect(id, values) { MS[id].sel = new Set(values.map(String)); msRender(id); }
function msValues(id) { return [...MS[id].sel]; }
function msRender(id) {
  const m = MS[id];
  const n = m.sel.size;
  m.root.querySelector('summary').textContent = n ? `${m.label} · ${n}` : m.label;
  const q = m.root.querySelector('input').value.trim().toLowerCase();
  const shown = m.items.filter(x => !q || x.name.toLowerCase().includes(q));
  const list = m.root.querySelector('.ms-list');
  list.innerHTML = shown.map(x => `<label><input type="checkbox" value="${esc(x.id)}" ${m.sel.has(x.id) ? 'checked' : ''}> <span>${esc(x.name)}</span></label>`).join('') || '<div class="none">Aucun résultat</div>';
  list.querySelectorAll('input').forEach(i => i.onchange = () => {
    i.checked ? m.sel.add(i.value) : m.sel.delete(i.value);
    m.root.querySelector('summary').textContent = m.sel.size ? `${m.label} · ${m.sel.size}` : m.label;
    m.onChange && m.onChange();
  });
}
document.addEventListener('click', e => document.querySelectorAll('.ms[open]').forEach(o => { if (!o.contains(e.target)) o.open = false; }));
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.ms[open]').forEach(o => { o.open = false; o.querySelector('summary').focus(); }); });

async function ensureMembers() {
  if (membersCache.length) return;
  try { membersCache = (await api(`/api/guild/${enc(currentGuild)}/split/data`)).members || []; } catch (e) { membersCache = []; }
}

async function loadAccess() {
  const box = $('#accessBox');
  if (!isAdminView) { box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  try {
    const acc = await api(`/api/guild/${enc(currentGuild)}/access`);
    msSet('msAccess', rolesCache);
    msSelect('msAccess', acc.roleIds);
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}
$('#accessSave').onclick = async () => {
  try {
    await api(`/api/guild/${enc(currentGuild)}/access`, { method: 'POST', body: JSON.stringify({ roleIds: msValues('msAccess') }) });
    setStatus('Accès enregistré.');
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

async function loadCommandsAndRoles() {
  if (!MS.msCmds) {
    msInit('msAccess', 'Rôles autorisés');
    msInit('msCmds', 'Commandes', loadGrants);
    msInit('msRoles', 'Rôles');
    msInit('msMembers', 'Membres');
    $('#msMembers').addEventListener('toggle', async e => { if (e.target.open && !membersCache.length) { await ensureMembers(); msSet('msMembers', membersCache); } });
  }
  try {
    const [cmds, roles] = await Promise.all([
      api(`/api/guild/${enc(currentGuild)}/commands`),
      api(`/api/guild/${enc(currentGuild)}/roles`),
    ]);
    rolesCache = roles;
    membersCache = [];
    msSet('msCmds', cmds.map(c => ({ id: c.name, name: '/' + c.name })));
    msSet('msRoles', roles);
    msSet('msMembers', []);
    if (isAdminView) loadGrants();
    loadAccess();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

async function loadGrants() {
  const cmds = msValues('msCmds');
  const box = $('#grantList');
  if (!cmds.length) { box.innerHTML = '<p style="color:var(--muted);font-size:13px">Choisis une commande pour voir qui peut l\'utiliser.</p>'; return; }
  try {
    const groups = await Promise.all(cmds.map(async cmd => ({ cmd, ...(await api(`/api/guild/${enc(currentGuild)}/permissions/${enc(cmd)}`)) })));
    box.innerHTML = groups.map(g => {
      const items = [
        ...g.users.map(id => ({ id, isRole: false, label: membersCache.find(m => m.id === id)?.username || id })),
        ...g.roles.map(id => ({ id, isRole: true, label: rolesCache.find(r => r.id === id)?.name || id })),
      ];
      return `<div class="grant-group"><h4>/${esc(g.cmd)}</h4>` + (items.map(i => `
        <div class="grant-item">${i.isRole ? 'Rôle' : 'Membre'} · ${esc(i.label)}
          <button data-cmd="${esc(g.cmd)}" data-id="${esc(i.id)}" data-role="${i.isRole}">Retirer</button>
        </div>`).join('') || '<p style="color:var(--muted);font-size:13px">Aucune restriction : tout le monde peut utiliser cette commande.</p>') + '</div>';
    }).join('');
    box.querySelectorAll('button').forEach(b => b.onclick = async () => {
      try {
        await api(`/api/guild/${enc(currentGuild)}/permissions/${enc(b.dataset.cmd)}/revoke`, {
          method: 'POST', body: JSON.stringify({ targetId: b.dataset.id, isRole: b.dataset.role === 'true' }),
        });
        loadGrants();
      } catch (err) { setStatus('Échec : ' + err.message, true); }
    });
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

$('#grantBtn').onclick = async () => {
  const cmds = msValues('msCmds');
  const targets = [...msValues('msRoles').map(id => ({ id, isRole: true })), ...msValues('msMembers').map(id => ({ id, isRole: false }))];
  if (!cmds.length || !targets.length) return setStatus('Choisis au moins une commande et un rôle ou un membre.', true);
  if (cmds.length * targets.length > 100) return setStatus('Trop de combinaisons : 100 maximum à la fois.', true);
  let done = 0;
  try {
    for (const cmd of cmds) for (const t of targets) {
      await api(`/api/guild/${enc(currentGuild)}/permissions/${enc(cmd)}/grant`, { method: 'POST', body: JSON.stringify({ targetId: t.id, isRole: t.isRole }) });
      done++;
    }
    msSelect('msRoles', []); msSelect('msMembers', []);
    loadGrants();
    setStatus(`${done} autorisation${done > 1 ? 's' : ''} ajoutée${done > 1 ? 's' : ''}.`);
  } catch (err) { setStatus(`Échec après ${done} ajout${done > 1 ? 's' : ''} : ${err.message}`, true); }
};

// ── Split ────────────────────────────────────────────────────────────────
async function loadSplitData() {
  setStatus('Chargement du split…');
  try {
    const data = await api(`/api/guild/${enc(currentGuild)}/split/data`);
    state.channels = data.channels;
    state.members = membersCache = data.members;
    state.assignments = { ...(data.preset?.assignments || {}) };
    state.vocs = data.preset?.vocs?.length ? data.preset.vocs : data.channels.map(c => c.id);
    if (MS.msMembers) msSet('msMembers', membersCache);

    $('#presetSelect').innerHTML = data.presets.map(p =>
      `<option value="${esc(p)}" ${p === data.active ? 'selected' : ''}>${esc(p)}</option>`).join('');
    $('#presetName').value = data.active;
    $('#destChannelSelect').innerHTML = data.channels.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    renderVocToggles();
    renderSplit();
    setStatus('');
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

$('#presetSelect').onchange = async (e) => {
  try {
    const preset = await api(`/api/guild/${enc(currentGuild)}/split/preset/${encodeURIComponent(e.target.value)}`);
    state.assignments = { ...preset.assignments };
    state.vocs = preset.vocs.length ? preset.vocs : state.channels.map(c => c.id);
    $('#presetName').value = e.target.value;
    renderVocToggles();
    renderSplit();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

$('#saveBtn').onclick = async () => {
  const presetName = $('#presetName').value.trim();
  if (!presetName) return setStatus('Donne un nom de preset.', true);
  try {
    await api(`/api/guild/${enc(currentGuild)}/split/save`, {
      method: 'POST',
      body: JSON.stringify({ presetName, vocs: state.vocs, assignments: state.assignments }),
    });
    setStatus(`Preset "${presetName}" sauvegardé.`);
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

$('#activeBtn').onclick = async () => {
  const presetName = $('#presetName').value.trim();
  try {
    await api(`/api/guild/${enc(currentGuild)}/split/active`, { method: 'POST', body: JSON.stringify({ presetName }) });
    setStatus(`"${presetName}" est maintenant le preset actif.`);
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

$('#deletePresetBtn').onclick = async () => {
  const presetName = $('#presetName').value.trim();
  if (!presetName) return;
  if (!confirm(`Supprimer le preset "${presetName}" ?`)) return;
  try {
    await api(`/api/guild/${enc(currentGuild)}/split/delete`, { method: 'POST', body: JSON.stringify({ presetName }) });
    setStatus(`Preset "${presetName}" supprimé.`);
    loadSplitData();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

$('#runSplitBtn').onclick = async () => {
  const presetName = $('#presetName').value.trim();
  try {
    const result = await api(`/api/guild/${enc(currentGuild)}/split/run`, {
      method: 'POST', body: JSON.stringify({ presetName }),
    });
    setStatus(`${result.moved.length} déplacés, ${result.skipped.length} sans assignation, ${result.failed.length} échecs.`);
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

$('#regroupBtn').onclick = async () => {
  const destinationChannelId = $('#destChannelSelect').value;
  if (!destinationChannelId) return setStatus('Choisis un vocal de destination.', true);
  try {
    const result = await api(`/api/guild/${enc(currentGuild)}/split/regroup`, {
      method: 'POST', body: JSON.stringify({ destinationChannelId }),
    });
    setStatus(`${result.moved.length} regroupés, ${result.failed.length} échecs.`);
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

function renderVocToggles() {
  $('#vocToggleList').innerHTML = state.channels.map(c => `
    <div class="voc-toggle-row">
      <span>${esc(c.name)}</span>
      <label class="switch">
        <input type="checkbox" data-voc="${esc(c.id)}" ${state.vocs.includes(c.id) ? 'checked' : ''}>
        <span class="slider"></span>
      </label>
    </div>`).join('');

  document.querySelectorAll('[data-voc]').forEach(el => el.onchange = () => {
    const id = el.dataset.voc;
    if (el.checked) {
      if (!state.vocs.includes(id)) state.vocs.push(id);
    } else {
      state.vocs = state.vocs.filter(v => v !== id);
      // Retire les assignations qui pointaient vers ce vocal retiré
      for (const [memberId, chanId] of Object.entries(state.assignments)) {
        if (chanId === id) delete state.assignments[memberId];
      }
    }
    renderSplit();
  });
}

function renderSplit() {
  const assignedIds = new Set(Object.keys(state.assignments));
  const search = ($('#memberSearch').value || '').toLowerCase();
  const unassigned = state.members.filter(m => !assignedIds.has(m.id));
  $('#memberCount').textContent = `(${unassigned.length}/${state.members.length})`;
  const shown = search ? unassigned.filter(m => m.username.toLowerCase().includes(search)) : unassigned;
  $('#memberList').innerHTML = shown.map(memberRow).join('')
    || `<div style="color:var(--muted);font-size:12px">${unassigned.length ? 'Aucun résultat.' : 'Tous assignés.'}</div>`;

  const usedChannels = state.channels.filter(c => state.vocs.includes(c.id));
  $('#channels').innerHTML = usedChannels.map(ch => {
    const members = state.members.filter(m => state.assignments[m.id] === ch.id);
    return `
      <div class="col channel" data-channel="${esc(ch.id)}">
        <h3>${esc(ch.name)} <span>(${members.length})</span></h3>
        <div class="assigned">
          ${members.map(m => `
            <div class="member" draggable="true" data-member="${esc(m.id)}">
              <img src="${esc(safeImg(m.avatar))}" alt="" referrerpolicy="no-referrer"><span>${esc(m.username)}</span>
              <button data-remove="${esc(m.id)}">✕</button>
            </div>`).join('')}
        </div>
      </div>`;
  }).join('');
  attachSplitEvents();
}
function memberRow(m) {
  const sel = state.selected === m.id ? 'selected' : '';
  return `<div class="member ${sel}" draggable="true" data-member="${esc(m.id)}"><img src="${esc(safeImg(m.avatar))}" alt="" referrerpolicy="no-referrer"><span>${esc(m.username)}</span></div>`;
}
function attachSplitEvents() {
  document.querySelectorAll('[data-member]').forEach(el => {
    el.onclick = () => { state.selected = state.selected === el.dataset.member ? null : el.dataset.member; renderSplit(); };
    el.ondragstart = e => { e.dataTransfer.setData('text/plain', el.dataset.member); };
  });
  document.querySelectorAll('.channel').forEach(el => {
    el.onclick = e => {
      if (e.target.closest('[data-remove]')) return;
      if (!state.selected) return;
      state.assignments[state.selected] = el.dataset.channel;
      state.selected = null;
      renderSplit();
    };
    el.ondragover = e => { e.preventDefault(); el.classList.add('dragover'); };
    el.ondragleave = () => el.classList.remove('dragover');
    el.ondrop = e => {
      e.preventDefault(); el.classList.remove('dragover');
      const id = e.dataTransfer.getData('text/plain');
      if (id) state.assignments[id] = el.dataset.channel;
      renderSplit();
    };
  });
  document.querySelectorAll('[data-remove]').forEach(el => {
    el.onclick = e => { e.stopPropagation(); delete state.assignments[el.dataset.remove]; renderSplit(); };
  });
}
$('#memberList').ondragover = e => e.preventDefault();
$('#memberList').ondrop = e => {
  e.preventDefault();
  const id = e.dataTransfer.getData('text/plain');
  if (id) delete state.assignments[id];
  renderSplit();
};
$('#memberSearch').addEventListener('input', renderSplit);

// ── Rôles par réaction ───────────────────────────────────────────────────
async function loadReactionRoles() {
  try {
    const data = await api(`/api/guild/${enc(currentGuild)}/reactionroles`);
    $('#rrChannelSelect').innerHTML = data.channels.map(c => `<option value="${esc(c.id)}">#${esc(c.name)}</option>`).join('');
    renderRrPanels(data.panels);
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

function renderRrPanels(panels) {
  $('#rrPanelList').innerHTML = panels.map(p => `
    <div class="rr-panel" data-panel="${esc(p.messageId)}">
      <div class="rr-panel-head">
        <div>
          <div class="title">${esc(p.title)}</div>
          <div class="meta">#${(state.channels.find(c => c.id === p.channelId) || {}).name || p.channelId} · ID: ${esc(p.messageId)}</div>
        </div>
        <button data-delete-panel="${esc(p.messageId)}" class="danger">Supprimer</button>
      </div>
      ${p.options.map(o => `
        <div class="rr-option">
          <span>${esc(o.emoji)}</span><span>${esc(o.label)}</span><span style="color:var(--muted)">→ ${esc(rolesCache.find(r => r.id === o.roleId)?.name || o.roleId)}</span>
          <button data-remove-option="${esc(p.messageId)}" data-emoji="${esc(o.emoji)}">Retirer</button>
        </div>`).join('')}
      <div class="rr-add-row">
        <input placeholder="Emoji" data-add-emoji="${esc(p.messageId)}" style="max-width:80px">
        <select data-add-role="${esc(p.messageId)}">${rolesCache.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select>
        <input placeholder="Label (ex: GTA)" data-add-label="${esc(p.messageId)}">
        <button data-add-btn="${esc(p.messageId)}">Ajouter</button>
      </div>
    </div>`).join('') || '<p style="color:var(--muted);font-size:13px">Aucun panel pour l\'instant.</p>';

  document.querySelectorAll('[data-delete-panel]').forEach(b => b.onclick = async () => {
    if (!confirm('Supprimer ce panel de la config ? (le message Discord doit être supprimé manuellement)')) return;
    try {
      await api(`/api/guild/${enc(currentGuild)}/reactionroles/${enc(b.dataset.deletePanel)}/delete`, { method: 'POST' });
      loadReactionRoles();
    } catch (err) { setStatus('Échec : ' + err.message, true); }
  });

  document.querySelectorAll('[data-remove-option]').forEach(b => b.onclick = async () => {
    try {
      await api(`/api/guild/${enc(currentGuild)}/reactionroles/${enc(b.dataset.removeOption)}/option/remove`, {
        method: 'POST', body: JSON.stringify({ emoji: b.dataset.emoji }),
      });
      loadReactionRoles();
    } catch (err) { setStatus('Échec : ' + err.message, true); }
  });

  document.querySelectorAll('[data-add-btn]').forEach(b => b.onclick = async () => {
    const messageId = b.dataset.addBtn;
    const emoji = document.querySelector(`[data-add-emoji="${messageId}"]`).value.trim();
    const roleId = document.querySelector(`[data-add-role="${messageId}"]`).value;
    const label = document.querySelector(`[data-add-label="${messageId}"]`).value.trim();
    if (!emoji || !label) return setStatus('Renseigne un emoji et un label.', true);
    try {
      await api(`/api/guild/${enc(currentGuild)}/reactionroles/${enc(messageId)}/option/add`, {
        method: 'POST', body: JSON.stringify({ emoji, roleId, label }),
      });
      loadReactionRoles();
    } catch (err) { setStatus('Échec : ' + err.message, true); }
  });
}

$('#rrCreateBtn').onclick = async () => {
  const channelId = $('#rrChannelSelect').value;
  const title = $('#rrTitle').value.trim();
  const description = $('#rrDescription').value.trim();
  if (!channelId || !title) return setStatus('Choisis un salon et donne un titre.', true);
  try {
    await api(`/api/guild/${enc(currentGuild)}/reactionroles/create`, {
      method: 'POST', body: JSON.stringify({ channelId, title, description }),
    });
    $('#rrTitle').value = '';
    $('#rrDescription').value = '';
    setStatus('Panel créé.');
    loadReactionRoles();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

// ── Setup ────────────────────────────────────────────────────────────────


// ── Panel tickets ────────────────────────────────────────────────────────
let tkLists = { channels: [], parents: [], roles: [] };
let tkPublished = false;

function tkOpts(items, selected, emptyLabel) {
  return `<option value="">${esc(emptyLabel)}</option>` + items.map(i => `<option value="${esc(i.id)}" ${i.id === selected ? 'selected' : ''}>${esc(i.name)}</option>`).join('');
}

function tkCatHtml(c) {
  return `
    <div class="tk-cat" data-id="${esc(c.id || '')}">
      <div class="chan-row">
        <input class="tk-emoji" value="${esc(c.emoji)}" placeholder="Emoji" style="max-width:70px;flex:none">
        <input class="tk-label" value="${esc(c.label)}" placeholder="Nom de l'option (ex: Support)" maxlength="80">
        <input class="tk-desc" value="${esc(c.description)}" placeholder="Description courte (menu)" maxlength="100">
      </div>
      <div class="chan-row">
        <select class="tk-role">${tkOpts(tkLists.roles, c.roleId, 'Rôle support par défaut')}</select>
        <select class="tk-parent">${tkOpts(tkLists.parents, c.parentId, 'Catégorie Discord par défaut')}</select>
      </div>
      <textarea class="tk-msg" rows="2" maxlength="1500" placeholder="Message d'accueil spécifique à cette option (optionnel)">${esc(c.message)}</textarea>
      <div class="tk-cat-actions">
        <button class="secondary tk-up">↑</button><button class="secondary tk-down">↓</button><button class="danger tk-del">Retirer</button>
      </div>
    </div>`;
}

function tkReadCats() {
  return [...document.querySelectorAll('#tkCatList .tk-cat')].map(el => ({
    id: el.dataset.id || undefined,
    emoji: el.querySelector('.tk-emoji').value.trim(),
    label: el.querySelector('.tk-label').value,
    description: el.querySelector('.tk-desc').value,
    roleId: el.querySelector('.tk-role').value || null,
    parentId: el.querySelector('.tk-parent').value || null,
    message: el.querySelector('.tk-msg').value,
  })).filter(c => c.emoji || c.label.trim() || c.description.trim() || c.message.trim());
}

function tkReadConfig() {
  return {
    panelChannel: $('#tkPanelChannel').value || null,
    panel: {
      mode: $('#tkMode').value, color: $('#tkColor').value, title: $('#tkTitle').value,
      description: $('#tkDescription').value, footer: $('#tkFooter').value, placeholder: $('#tkPlaceholder').value,
    },
    categories: tkReadCats(),
    supportRole: $('#tkSupportRole').value || null,
    parentId: $('#tkParent').value || null,
    logChannel: $('#tkLogChannel').value || null,
    maxOpenPerUser: parseInt($('#tkMaxOpen').value, 10) || 1,
    claimEnabled: $('#tkClaim').checked, transcript: $('#tkTranscript').checked, pingSupport: $('#tkPing').checked,
    welcomeMessage: $('#tkWelcome').value,
  };
}

function tkPreview() {
  const cats = tkReadCats();
  const control = $('#tkMode').value === 'buttons'
    ? cats.map(c => `<span class="tk-chip">${esc(c.emoji)} ${esc(c.label)}</span>`).join('')
    : `<div class="tk-select">${esc($('#tkPlaceholder').value || 'Choisis une catégorie')} ▾</div>`;
  $('#tkPreview').innerHTML = `
    <div class="tk-embed" style="border-left-color:${esc($('#tkColor').value)}">
      <div class="tk-embed-title">${esc($('#tkTitle').value)}</div>
      <div class="tk-embed-desc">${esc($('#tkDescription').value)}</div>
      ${$('#tkFooter').value ? `<div class="tk-embed-footer">${esc($('#tkFooter').value)}</div>` : ''}
    </div>${control}`;
}

function tkRenderStatus() {
  $('#tkToggle').checked = tkPublished;
  $('#tkPanelStatus').textContent = tkPublished ? 'Panel actif dans le salon Discord.' : "Panel désactivé (plus affiché dans le salon), config conservée.";
}

async function loadTickets() {
  try {
    const d = await api(`/api/guild/${enc(currentGuild)}/tickets`);
    tkLists = { channels: d.channels, parents: d.parents, roles: d.roles };
    const c = d.config;
    $('#tkPanelChannel').innerHTML = tkOpts(tkLists.channels, c.panelChannel, 'Choisir un salon…');
    $('#tkMode').value = c.panel.mode;
    $('#tkColor').value = c.panel.color;
    $('#tkTitle').value = c.panel.title;
    $('#tkDescription').value = c.panel.description;
    $('#tkFooter').value = c.panel.footer;
    $('#tkPlaceholder').value = c.panel.placeholder;
    $('#tkCatList').innerHTML = c.categories.map(tkCatHtml).join('');
    $('#tkSupportRole').innerHTML = tkOpts(tkLists.roles, c.supportRole, 'Aucun');
    $('#tkParent').innerHTML = tkOpts(tkLists.parents, c.parentId, 'Aucune (haut de la liste)');
    $('#tkLogChannel').innerHTML = tkOpts(tkLists.channels, c.logChannel, 'Aucun');
    $('#tkMaxOpen').value = c.maxOpenPerUser;
    $('#tkClaim').checked = c.claimEnabled;
    $('#tkTranscript').checked = c.transcript;
    $('#tkPing').checked = c.pingSupport;
    $('#tkWelcome').value = c.welcomeMessage;
    tkPublished = !!(d.status && d.status.published);
    tkRenderStatus();
    tkPreview();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

$('#tab-tickets').addEventListener('input', e => { if (e.target.id !== 'tkToggle') tkPreview(); });
$('#tab-tickets').addEventListener('change', e => { if (e.target.id !== 'tkToggle') tkPreview(); });

$('#tkCatList').addEventListener('click', e => {
  const row = e.target.closest('.tk-cat');
  if (!row) return;
  if (e.target.closest('.tk-del')) row.remove();
  else if (e.target.closest('.tk-up') && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling);
  else if (e.target.closest('.tk-down') && row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row);
  tkPreview();
});

$('#tkAddCat').onclick = () => {
  $('#tkCatList').insertAdjacentHTML('beforeend', tkCatHtml({ id: '', emoji: '', label: '', description: '', roleId: null, parentId: null, message: '' }));
  tkPreview();
};

$('#tkSaveBtn').onclick = async () => {
  try {
    await api(`/api/guild/${enc(currentGuild)}/tickets/config`, { method: 'POST', body: JSON.stringify({ config: tkReadConfig() }) });
    setStatus('Configuration sauvegardée (le panel actif dans le salon ne change pas tant que tu ne publies pas).');
    loadTickets();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

$('#tkPublishBtn').onclick = async () => {
  try {
    const r = await api(`/api/guild/${enc(currentGuild)}/tickets/publish`, { method: 'POST', body: JSON.stringify({ config: tkReadConfig() }) });
    setStatus(r.updated ? 'Panel mis à jour dans Discord.' : 'Panel publié dans Discord.');
    loadTickets();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

// Interrupteur : ON republie (avec la config courante du formulaire), OFF retire le message du salon sans toucher à la config.
$('#tkToggle').onchange = async (e) => {
  const turnOn = e.target.checked;
  e.target.disabled = true;
  try {
    if (turnOn) {
      const r = await api(`/api/guild/${enc(currentGuild)}/tickets/publish`, { method: 'POST', body: JSON.stringify({ config: tkReadConfig() }) });
      tkPublished = true;
      setStatus(r.updated ? 'Panel mis à jour dans Discord.' : 'Panel publié dans Discord.');
    } else {
      if (!confirm('Retirer le panel du salon Discord ?')) { e.target.checked = true; return; }
      await api(`/api/guild/${enc(currentGuild)}/tickets/unpublish`, { method: 'POST', body: '{}' });
      tkPublished = false;
      setStatus('Panel retiré du salon (config conservée).');
    }
  } catch (err) {
    setStatus('Échec : ' + err.message, true);
    e.target.checked = !turnOn; // annule le changement visuel si l'appel échoue
  }
  tkRenderStatus();
  e.target.disabled = false;
};

let setupState = { templates: [], aiEnabled: false, categories: [], roles: [], limits: {}, plan: null };

function setSetupStatus(msg, isError) {
  const el = $('#setupStatus');
  el.textContent = msg || '';
  el.style.color = isError ? '#ed4245' : '#a29db2';
}

async function loadSetup() {
  try {
    const data = await api(`/api/guild/${enc(currentGuild)}/setup/templates`);
    setupState = { ...setupState, ...data, plan: null };
    $('#setupEditor').classList.add('hidden');
    $('#setupPicker').classList.remove('hidden');
    renderSetupPicker();
    setSetupStatus('');
  } catch (err) { setSetupStatus('Échec : ' + err.message, true); }
}

function renderSetupPicker() {
  const templateCards = setupState.templates.map(t => `
    <div class="setup-card">
      <h3>${esc(t.label)}</h3>
      <p>${esc(t.plan.summary)}</p>
      <button data-use-template="${esc(t.key)}">Utiliser ce modèle</button>
    </div>`).join('');

  const aiCard = setupState.aiEnabled ? `
    <div class="setup-card">
      <h3>Généré par IA</h3>
      <p>Décris ton serveur, une structure sur mesure est proposée.</p>
      <textarea id="setupAiDesc" rows="3" placeholder="Ex : serveur GTA RP whitelist, 200 membres, avec entretiens, jobs et tickets" style="width:100%;margin-bottom:8px"></textarea>
      <button id="setupAiGenBtn">Générer</button>
    </div>` : `
    <div class="setup-card">
      <h3>Généré par IA</h3>
      <p style="color:var(--muted)">L'IA n'est pas configurée sur ce bot (GEMINI_API_KEY manquante).</p>
    </div>`;

  const suggestCard = setupState.aiEnabled ? `
    <div class="setup-card">
      <h3>Suggestions pour ce serveur existant</h3>
      <p>Analyse ce qui existe déjà et propose uniquement des ajouts pertinents.</p>
      <input id="setupSuggestFocus" placeholder="Priorité (optionnel) : ex. ajoute un système de tickets" style="width:100%;margin-bottom:8px">
      <button id="setupSuggestBtn">Suggérer des ajouts</button>
    </div>` : '';

  $('#setupPicker').innerHTML = `<div class="setup-grid">${templateCards}${aiCard}</div>${suggestCard}`;

  document.querySelectorAll('[data-use-template]').forEach(b => b.onclick = () => {
    const t = setupState.templates.find(x => x.key === b.dataset.useTemplate);
    if (t) openSetupEditor(JSON.parse(JSON.stringify(t.plan)), { title: `Modèle : ${t.label}`, ai: false });
  });

  const genBtn = $('#setupAiGenBtn');
  if (genBtn) genBtn.onclick = async () => {
    const description = $('#setupAiDesc').value.trim();
    if (description.length < 10) return setSetupStatus('Décris ton serveur en au moins 10 caractères.', true);
    setSetupStatus('Génération en cours…');
    genBtn.disabled = true;
    try {
      const { plan } = await api(`/api/guild/${enc(currentGuild)}/setup/ai/generate`, { method: 'POST', body: JSON.stringify({ description }) });
      setupState.aiDescription = description;
      openSetupEditor(plan, { title: 'Proposition IA', ai: true });
      setSetupStatus('');
    } catch (err) { setSetupStatus('Échec : ' + err.message, true); }
    genBtn.disabled = false;
  };

  const sugBtn = $('#setupSuggestBtn');
  if (sugBtn) sugBtn.onclick = async () => {
    const focus = $('#setupSuggestFocus').value.trim();
    setSetupStatus('Analyse du serveur…');
    sugBtn.disabled = true;
    try {
      const { plan } = await api(`/api/guild/${enc(currentGuild)}/setup/ai/suggest`, { method: 'POST', body: JSON.stringify({ focus }) });
      if (!plan.categories.length && !plan.roles.length) {
        setSetupStatus(plan.summary || 'Rien à ajouter pour le moment.');
      } else {
        openSetupEditor(plan, { title: 'Suggestions IA (à ajouter)', ai: true });
        setSetupStatus('');
      }
    } catch (err) { setSetupStatus('Échec : ' + err.message, true); }
    sugBtn.disabled = false;
  };
}

const CHAN_PERMS = [
  ['public', 'Public'], ['readOnly', 'Lecture seule'], ['announce', 'Annonces'],
  ['staffOnly', 'Staff uniquement'], ['ticketPanel', 'Panel tickets'],
];

function channelRowHtml(c = { name: '', type: 'text', perm: 'public' }) {
  const perms = CHAN_PERMS.map(([v, l]) => `<option value="${v}" ${c.perm === v ? 'selected' : ''}>${l}</option>`).join('');
  return `
    <div class="chan-row">
      <input class="chan-name" value="${esc(c.name)}" placeholder="nom-du-salon">
      <select class="chan-type">
        <option value="text" ${c.type !== 'voice' ? 'selected' : ''}>Texte</option>
        <option value="voice" ${c.type === 'voice' ? 'selected' : ''}>Vocal</option>
      </select>
      <select class="chan-perm">${perms}</select>
      <button class="danger chan-remove">✕</button>
    </div>`;
}

function categoryBlockHtml(cat = { name: '', channels: [] }) {
  return `
    <div class="setup-cat">
      <div class="setup-cat-head">
        <input class="cat-name" value="${esc(cat.name)}" placeholder="Nom de la catégorie">
        <button class="danger cat-remove"></button>
      </div>
      <div class="chan-list">${cat.channels.map(channelRowHtml).join('')}</div>
      <button class="secondary cat-add-chan">Salon</button>
    </div>`;
}

const ROLE_KINDS = [['owner', 'Propriétaire'], ['admin', 'Admin'], ['staff', 'Staff'], ['member', 'Membre'], ['other', 'Autre']];

function roleRowHtml(r = { name: '', color: '#99AAB5', kind: 'other' }) {
  const kinds = ROLE_KINDS.map(([v, l]) => `<option value="${v}" ${r.kind === v ? 'selected' : ''}>${l}</option>`).join('');
  return `
    <div class="role-row">
      <input type="text" class="role-name" value="${esc(r.name)}" placeholder="Nom du rôle">
      <input type="color" class="role-color" value="${/^#[0-9a-f]{6}$/i.test(r.color) ? r.color : '#99AAB5'}">
      <select class="role-kind">${kinds}</select>
      <button class="danger role-remove">✕</button>
    </div>`;
}

function openSetupEditor(plan, { title, ai }) {
  setupState.plan = plan;
  setupState.planAi = ai;
  $('#setupPicker').classList.add('hidden');
  $('#setupEditor').classList.remove('hidden');

  $('#setupEditor').innerHTML = `
    <div class="perm-row">
      <button class="secondary" id="setupBackBtn">← Retour</button>
      <span style="font-weight:600">${esc(title)}</span>
    </div>
    ${plan.summary ? `<p style="color:var(--muted);font-size:13px;margin:10px 0">${esc(plan.summary)}</p>` : ''}

    <div class="section-title">Catégories & salons</div>
    <div id="setupCatList">${plan.categories.map(categoryBlockHtml).join('')}</div>
    <button class="secondary" id="setupAddCatBtn">Catégorie</button>

    <div class="section-title">Rôles</div>
    <div id="setupRoleList">${plan.roles.map(roleRowHtml).join('')}</div>
    <button class="secondary" id="setupAddRoleBtn">Rôle</button>

    ${ai ? `
    <div class="section-title">Affiner avec l'IA</div>
    <div class="perm-row">
      <input id="setupRefineInput" placeholder="Ex : ajoute un salon clips, retire le rôle VIP" style="flex:1">
      <button id="setupRefineBtn">Appliquer la modification</button>
    </div>` : ''}

    <div class="setup-actions">
      <button id="setupValidateBtn" class="secondary">Vérifier</button>
      <button id="setupApplyBtn">Créer sur le serveur</button>
    </div>
    <div id="setupResult" style="margin-top:14px"></div>`;

  attachSetupEditorEvents();
}

function attachSetupEditorEvents() {
  $('#setupBackBtn').onclick = () => { $('#setupEditor').classList.add('hidden'); $('#setupPicker').classList.remove('hidden'); };

  $('#setupAddCatBtn').onclick = () => {
    $('#setupCatList').insertAdjacentHTML('beforeend', categoryBlockHtml());
    attachCategoryEvents([...document.querySelectorAll('.setup-cat')].pop());
  };
  $('#setupAddRoleBtn').onclick = () => {
    $('#setupRoleList').insertAdjacentHTML('beforeend', roleRowHtml());
  };

  document.querySelectorAll('.setup-cat').forEach(attachCategoryEvents);

  const refineBtn = $('#setupRefineBtn');
  if (refineBtn) refineBtn.onclick = async () => {
    const instruction = $('#setupRefineInput').value.trim();
    if (!instruction) return setSetupStatus('Décris la modification voulue.', true);
    setSetupStatus('Ajustement en cours…');
    refineBtn.disabled = true;
    try {
      const plan = buildPlanFromDom();
      const { plan: refined } = await api(`/api/guild/${enc(currentGuild)}/setup/ai/refine`, {
        method: 'POST', body: JSON.stringify({ plan, instruction }),
      });
      openSetupEditor(refined, { title: 'Proposition IA (ajustée)', ai: true });
      setSetupStatus('');
    } catch (err) { setSetupStatus('Échec : ' + err.message, true); }
    refineBtn.disabled = false;
  };

  $('#setupValidateBtn').onclick = async () => {
    try {
      const plan = buildPlanFromDom();
      await api(`/api/guild/${enc(currentGuild)}/setup/validate`, { method: 'POST', body: JSON.stringify({ plan }) });
      $('#setupResult').innerHTML = '<p style="color:var(--success)">Plan valide.</p>';
    } catch (err) {
      $('#setupResult').innerHTML = `<p style="color:var(--danger)">${esc(err.message)}</p>`;
    }
  };

  $('#setupApplyBtn').onclick = async () => {
    if (!confirm('Créer ces salons, catégories et rôles sur le serveur ? Les éléments déjà existants (même nom) seront réutilisés, rien n\'est supprimé.')) return;
    const btn = $('#setupApplyBtn');
    btn.disabled = true;
    $('#setupResult').innerHTML = '<p style="color:var(--muted)">Création en cours...</p>';
    try {
      const plan = buildPlanFromDom();
      const { result } = await api(`/api/guild/${enc(currentGuild)}/setup/apply`, { method: 'POST', body: JSON.stringify({ plan }) });
      const lines = [
        `Rôles : ${result.createdRoles.length} créés, ${result.reusedRoles.length} déjà présents`,
        `Catégories : ${result.createdCategories.length} créées, ${result.reusedCategories.length} déjà présentes`,
        `Salons : ${result.createdChannels.length} créés, ${result.skippedChannels.length} déjà présents`,
      ];
      if (result.configured.length) lines.push(`Configuré : ${result.configured.join(', ')}`);
      if (result.errors.length) lines.push('Erreurs : ' + result.errors.join(' · '));
      $('#setupResult').innerHTML = `<div class="setup-card"><h3>${result.errors.length ? 'Terminé avec erreurs' : 'Serveur configuré'}</h3><p style="white-space:pre-line">${esc(lines.join('\n'))}</p></div>`;
    } catch (err) {
      $('#setupResult').innerHTML = `<p style="color:var(--danger)">${esc(err.message)}</p>`;
    }
    btn.disabled = false;
  };
}

function attachCategoryEvents(catEl) {
  catEl.querySelector('.cat-remove').onclick = () => catEl.remove();
  catEl.querySelector('.cat-add-chan').onclick = () => {
    catEl.querySelector('.chan-list').insertAdjacentHTML('beforeend', channelRowHtml());
    attachChannelRemoveEvents(catEl);
  };
  attachChannelRemoveEvents(catEl);
}
function attachChannelRemoveEvents(catEl) {
  catEl.querySelectorAll('.chan-remove').forEach(b => { b.onclick = () => b.closest('.chan-row').remove(); });
}

function buildPlanFromDom() {
  const categories = [...document.querySelectorAll('#setupCatList .setup-cat')].map(catEl => ({
    name: catEl.querySelector('.cat-name').value,
    channels: [...catEl.querySelectorAll('.chan-row')].map(row => ({
      name: row.querySelector('.chan-name').value,
      type: row.querySelector('.chan-type').value,
      perm: row.querySelector('.chan-perm').value,
    })).filter(c => c.name.trim()),
  })).filter(c => c.name.trim());

  const roles = [...document.querySelectorAll('#setupRoleList .role-row')].map(row => ({
    name: row.querySelector('.role-name').value,
    color: row.querySelector('.role-color').value,
    kind: row.querySelector('.role-kind').value,
  })).filter(r => r.name.trim());

  return { summary: setupState.plan?.summary || '', categories, roles };
}

// ── Calendrier & anniversaires ──────────────────────────────────────────
let calState = { members: [], roles: [] };

async function loadCalendar() {
  try {
    const data = await api(`/api/guild/${enc(currentGuild)}/calendar`);
    calState.members = data.members;
    calState.roles = data.roles;

    const chOptions = '<option value="">Aucun</option>' + data.channels.map(c => `<option value="${esc(c.id)}">#${esc(c.name)}</option>`).join('');
    $('#calCalendarChannelSelect').innerHTML = chOptions;
    $('#calAlertChannelSelect').innerHTML = chOptions;
    $('#calCalendarChannelSelect').value = data.calendarChannel || '';
    $('#calAlertChannelSelect').value = data.alertChannel || '';

    $('#calBdayMemberSelect').innerHTML = data.members.map(m => `<option value="${esc(m.id)}">${esc(m.username)}</option>`).join('');
    $('#calEvUsersSelect').innerHTML = data.members.map(m => `<option value="${esc(m.id)}">${esc(m.username)}</option>`).join('');
    $('#calEvRolesSelect').innerHTML = data.roles.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');

    renderBdayList(data.birthdays);
    renderEventList(data.events);
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}

function renderBdayList(list) {
  $('#calBdayList').innerHTML = list.slice().sort((a, b) => a.month - b.month || a.day - b.day).map(b => `
    <div class="grant-item">Anniversaire · <b>${esc(b.username)}</b> — ${String(b.day).padStart(2,'0')}/${String(b.month).padStart(2,'0')}${b.message ? ` — <span style="color:var(--muted)">${esc(b.message)}</span>` : ''}
      <button data-bday-remove="${esc(b.userId)}">Retirer</button>
    </div>`).join('') || '<p style="color:var(--muted);font-size:13px">Aucun anniversaire enregistré.</p>';

  document.querySelectorAll('[data-bday-remove]').forEach(btn => btn.onclick = async () => {
    if (!confirm('Retirer cet anniversaire ?')) return;
    try {
      await api(`/api/guild/${enc(currentGuild)}/calendar/birthday/remove`, { method: 'POST', body: JSON.stringify({ userId: btn.dataset.bdayRemove }) });
      loadCalendar();
    } catch (err) { setStatus('Échec : ' + err.message, true); }
  });
}

function renderEventList(list) {
  $('#calEvList').innerHTML = list.map(e => {
    const time = e.timeStart ? ` ${String(e.timeStart.hour).padStart(2,'0')}:${String(e.timeStart.minute).padStart(2,'0')}` : '';
    const [y, mo, d] = e.date.split('-');
    const who = [...(e.pingUserIds||[]).map(id => calState.members.find(m=>m.id===id)?.username || id), ...(e.pingRoleIds||[]).map(id => calState.roles.find(r=>r.id===id)?.name || id)].join(', ');
    return `
    <div class="grant-item">Événement · <b>${esc(e.description)}</b> — ${esc(d)}/${esc(mo)}/${esc(y)}${time}${who ? ` — <span style="color:var(--muted)">${esc(who)}</span>` : ''}
      <button data-ev-remove="${esc(e.id)}">Retirer</button>
    </div>`;
  }).join('') || '<p style="color:var(--muted);font-size:13px">Aucun événement à venir.</p>';

  document.querySelectorAll('[data-ev-remove]').forEach(btn => btn.onclick = async () => {
    if (!confirm('Retirer cet événement ?')) return;
    try {
      await api(`/api/guild/${enc(currentGuild)}/calendar/event/remove`, { method: 'POST', body: JSON.stringify({ id: btn.dataset.evRemove }) });
      loadCalendar();
    } catch (err) { setStatus('Échec : ' + err.message, true); }
  });
}

$('#calSaveChannelsBtn').onclick = async () => {
  try {
    await api(`/api/guild/${enc(currentGuild)}/calendar/channels`, {
      method: 'POST',
      body: JSON.stringify({ calendarChannel: $('#calCalendarChannelSelect').value || null, alertChannel: $('#calAlertChannelSelect').value || null }),
    });
    setStatus('Salons sauvegardés.');
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

const OK_DATE_JM = /^(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])$/;
const OK_DATE_JMA = /^(0?[1-9]|[12]\d|3[01])\/(0?[1-9]|1[0-2])\/\d{4}$/;
const OK_TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;
$('#calBdayAddBtn').onclick = async () => {
  const userId = $('#calBdayMemberSelect').value;
  const date = $('#calBdayDate').value.trim();
  const message = $('#calBdayMessage').value.trim();
  if (!userId || !date) return setStatus('Choisis un membre et une date (JJ/MM).', true);
  if (!OK_DATE_JM.test(date)) return setStatus('Date invalide. Utilise le format JJ/MM.', true);
  try {
    await api(`/api/guild/${enc(currentGuild)}/calendar/birthday/add`, { method: 'POST', body: JSON.stringify({ userId, date, message }) });
    $('#calBdayDate').value = ''; $('#calBdayMessage').value = '';
    setStatus('Anniversaire ajouté.');
    loadCalendar();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

$('#calEvAddBtn').onclick = async () => {
  const description = $('#calEvDesc').value.trim();
  const date = $('#calEvDate').value.trim();
  const debut = $('#calEvStart').value.trim();
  const fin = $('#calEvEnd').value.trim();
  const userIds = [...$('#calEvUsersSelect').selectedOptions].map(o => o.value);
  const roleIds = [...$('#calEvRolesSelect').selectedOptions].map(o => o.value);
  const message = $('#calEvMessage').value.trim();
  const reminder = $('#calEvReminder').value.trim();
  if (!description || !date) return setStatus('Décris l\'événement et donne une date (JJ/MM/AAAA).', true);
  if (!OK_DATE_JMA.test(date)) return setStatus('Date invalide. Utilise le format JJ/MM/AAAA.', true);
  if ((debut && !OK_TIME.test(debut)) || (fin && !OK_TIME.test(fin))) return setStatus('Heure invalide. Utilise le format HH:MM.', true);
  try {
    await api(`/api/guild/${enc(currentGuild)}/calendar/event/add`, {
      method: 'POST', body: JSON.stringify({ description, date, debut, fin, userIds, roleIds, message, reminder }),
    });
    $('#calEvDesc').value = ''; $('#calEvDate').value = ''; $('#calEvStart').value = ''; $('#calEvEnd').value = '';
    $('#calEvMessage').value = ''; $('#calEvReminder').value = '';
    setStatus('Événement ajouté.');
    loadCalendar();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

// Images en erreur : on masque (aucun gestionnaire inline, requis par la CSP)
document.addEventListener('error', e => {
  const t = e.target;
  if (!t || t.tagName !== 'IMG') return;
  if (t.closest('.brand-mark')) t.remove(); else t.style.display = 'none';
}, true);
document.querySelectorAll('.brand-mark img').forEach(i => { if (i.complete && !i.naturalWidth) i.remove(); });

/* Finitions : compteurs animés sur l'onglet Infos (indépendant de la logique du dashboard) */
(() => {
  const grid = document.getElementById('infoGrid');
  if (!grid || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  new MutationObserver(() => {
    grid.querySelectorAll('.num').forEach(el => {
      const t = el.textContent.trim();
      if (!/^\d{1,9}$/.test(t) || el.dataset.counted === t) return;
      el.dataset.counted = t; const end = +t, t0 = performance.now(), dur = 700;
      const step = n => { const k = Math.min(1, (n - t0) / dur); el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3)));
        if (k < 1) requestAnimationFrame(step); else el.textContent = t; };
      requestAnimationFrame(step);
    });
  }).observe(grid, { childList: true });
})();


// ── Alertes de stream ────────────────────────────────────────────────────
const ST_LABELS = { youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick' };
let stState = { channels: [], roles: [] };
function stRoleOptions(roles, first) {
  return `<option value="">${esc(first)}</option><option value="none">Aucune mention</option><option value="everyone">@everyone</option><option value="here">@here</option>` +
    roles.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');
}
async function loadStreams() {
  try {
    const d = await api(`/api/guild/${enc(currentGuild)}/streams`);
    stState = { channels: d.channels, roles: d.roles };
    const chOpts = d.channels.map(c => `<option value="${esc(c.id)}">#${esc(c.name)}</option>`).join('');
    $('#stDefChannel').innerHTML = '<option value="">Aucun salon</option>' + chOpts;
    $('#stChannel').innerHTML = '<option value="">Salon par défaut</option>' + chOpts;
    $('#stDefRole').innerHTML = stRoleOptions(d.roles, 'Aucune mention');
    $('#stRole').innerHTML = stRoleOptions(d.roles, 'Rôle par défaut');
    $('#stDefChannel').value = d.channelId || '';
    $('#stDefRole').value = d.roleId || '';
    const off = Object.entries(d.providers).filter(([, ok]) => !ok).map(([k]) => ST_LABELS[k]);
    $('#stProviderNote').textContent = off.length ? `${off.join(', ')} : clés API manquantes dans le .env du bot, cette plateforme est désactivée.` : '';
    $('#stList').innerHTML = d.entries.map(e => `
      <div class="module-row" data-st="${esc(e.id)}" style="flex-wrap:wrap;gap:8px">
        <div style="min-width:180px"><strong>${esc(e.name)}</strong> <span style="color:var(--muted);font-size:12px">${esc(ST_LABELS[e.platform] || e.platform)}${e.isLive ? ' · en direct' : ''}</span></div>
        <select data-f="channelId" aria-label="Salon">${'<option value="">Salon par défaut</option>' + chOpts}</select>
        <select data-f="roleId" aria-label="Rôle">${stRoleOptions(d.roles, 'Rôle par défaut')}</select>
        <label style="font-size:12px;color:var(--text2)"><input type="checkbox" data-f="notifyLive"${e.notifyLive ? ' checked' : ''}> Direct</label>
        ${e.platform === 'youtube' ? `<label style="font-size:12px;color:var(--text2)"><input type="checkbox" data-f="notifyVideo"${e.notifyVideo ? ' checked' : ''}> Vidéos</label>` : ''}
        <input data-f="message" maxlength="500" placeholder="Message perso" value="${esc(e.message)}" style="flex:1;min-width:160px">
        <button data-act="save">Sauvegarder</button>
        <button data-act="test">Tester</button>
        <button data-act="del">Retirer</button>
      </div>`).join('') || '<p style="color:var(--muted);font-size:13px">Aucune chaîne suivie pour l\'instant.</p>';
    d.entries.forEach(e => {
      const row = document.querySelector(`[data-st="${e.id}"]`);
      row.querySelector('[data-f="channelId"]').value = e.channelId || '';
      row.querySelector('[data-f="roleId"]').value = e.roleId || '';
    });
    document.querySelectorAll('#stList [data-act]').forEach(b => b.onclick = async () => {
      const row = b.closest('[data-st]'); const id = row.dataset.st;
      const f = n => row.querySelector(`[data-f="${n}"]`);
      try {
        if (b.dataset.act === 'del') {
          if (!confirm('Ne plus suivre cette chaîne ?')) return;
          await api(`/api/guild/${enc(currentGuild)}/streams/remove`, { method: 'POST', body: JSON.stringify({ id }) });
          setStatus('Chaîne retirée.'); loadStreams();
        } else if (b.dataset.act === 'test') {
          await api(`/api/guild/${enc(currentGuild)}/streams/test`, { method: 'POST', body: JSON.stringify({ id }) });
          setStatus('Alerte de test envoyée.');
        } else {
          await api(`/api/guild/${enc(currentGuild)}/streams/update`, { method: 'POST', body: JSON.stringify({
            id, channelId: f('channelId').value, roleId: f('roleId').value, message: f('message').value,
            notifyLive: f('notifyLive').checked, notifyVideo: f('notifyVideo') ? f('notifyVideo').checked : false,
          }) });
          setStatus('Chaîne mise à jour.');
        }
      } catch (err) { setStatus('Échec : ' + err.message, true); }
    });
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}
$('#stDefSaveBtn').onclick = async () => {
  try {
    await api(`/api/guild/${enc(currentGuild)}/streams/defaults`, { method: 'POST', body: JSON.stringify({ channelId: $('#stDefChannel').value, roleId: $('#stDefRole').value }) });
    setStatus('Réglages par défaut sauvegardés.');
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};
$('#stAddBtn').onclick = async () => {
  const input = $('#stInput').value.trim();
  if (!input) return setStatus('Indique la chaîne à suivre.', true);
  try {
    await api(`/api/guild/${enc(currentGuild)}/streams/add`, { method: 'POST', body: JSON.stringify({
      platform: $('#stPlatform').value, input, channelId: $('#stChannel').value, roleId: $('#stRole').value,
      message: $('#stMessage').value, notifyLive: $('#stLive').checked, notifyVideo: $('#stVideo').checked,
    }) });
    $('#stInput').value = ''; $('#stMessage').value = '';
    setStatus('Chaîne ajoutée.'); loadStreams();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};


// ── Anti-raid, musique, vocaux temporaires ───────────────────────────────
const optList = (items, first, prefix = '') => `<option value="">${esc(first)}</option>` + items.map(i => `<option value="${esc(i.id)}">${esc(prefix + i.name)}</option>`).join('');
const ACTION_LABELS = { alert: 'Alerte', timeout: 'Exclusion', kick: 'Expulsion', ban: 'Bannissement' };
const fmtDur = s => s == null ? 'direct' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

async function loadAntiraid() {
  try {
    const d = await api(`/api/guild/${enc(currentGuild)}/antiraid`);
    const c = d.config;
    $('#arChannel').innerHTML = optList(d.channels, 'Salon de logs du serveur', '#');
    $('#arRole').innerHTML = optList(d.roles, 'Aucune mention', '@');
    $('#arEnabled').checked = !!c.enabled;
    $('#arCount').value = c.joinCount; $('#arWindow').value = c.windowSec; $('#arAge').value = c.minAccountAgeDays;
    $('#arAction').value = c.action; $('#arTimeout').value = c.timeoutMinutes;
    $('#arChannel').value = c.logChannelId || ''; $('#arRole').value = c.pingRoleId || '';
    const ro = !d.canEdit;
    document.querySelectorAll('#tab-antiraid input, #tab-antiraid select, #arSave, #arTest').forEach(el => { el.disabled = ro; });
    $('#arNote').textContent = ro ? 'Lecture seule : seuls les administrateurs du serveur peuvent modifier l\'anti-raid.' : 'Surveille les arrivées en masse sur le serveur. Par défaut, il prévient seulement.';
    const inc = c.incidents || [];
    $('#arIncidents').innerHTML = inc.length ? inc.map(i => `
      <div class="inc-item"><strong>${esc(new Date(i.ts).toLocaleString('fr-FR'))}</strong> · ${esc(i.kind === 'young' ? 'compte récent' : String(i.count) + ' arrivées')} · ${esc(ACTION_LABELS[i.action] || i.action)}${i.names && i.names.length ? ' · ' + esc(i.names.slice(0, 5).join(', ')) : ''}</div>`).join('')
      : '<p class="empty" style="margin:0">Aucun incident enregistré.</p>';
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}
$('#arSave').onclick = async () => {
  try {
    await api(`/api/guild/${enc(currentGuild)}/antiraid`, { method: 'POST', body: JSON.stringify({
      enabled: $('#arEnabled').checked, joinCount: +$('#arCount').value, windowSec: +$('#arWindow').value,
      minAccountAgeDays: +$('#arAge').value, action: $('#arAction').value, timeoutMinutes: +$('#arTimeout').value,
      logChannelId: $('#arChannel').value, pingRoleId: $('#arRole').value,
    }) });
    setStatus('Anti-raid sauvegardé.'); loadAntiraid();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};
$('#arTest').onclick = async () => {
  try {
    const r = await api(`/api/guild/${enc(currentGuild)}/antiraid/test`, { method: 'POST', body: '{}' });
    setStatus(r.ok ? 'Alerte de test envoyée.' : 'Aucun salon de logs disponible pour envoyer le test.', !r.ok);
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

function renderMusicNow(st) {
  if (!st.current) { $('#muNow').innerHTML = '<p class="empty" style="margin:0">Rien n\'est en lecture. Lance /music play sur Discord.</p>'; return; }
  const q = st.queue.map(t => `<li>${esc(t.title)} <span style="color:var(--muted)">· ${esc(fmtDur(t.duration))}</span></li>`).join('');
  $('#muNow').innerHTML = `
    <div class="np-title">${esc(st.current.title)}</div>
    <div style="color:var(--text2);font-size:13px">${esc(st.current.author || '')} · ${esc(fmtDur(st.current.duration))}${st.paused ? ' · en pause' : ''} · ${esc(fmtDur(st.elapsed || 0))} écoulées · volume ${esc(String(st.volume))} % · boucle ${esc({ off: 'désactivée', track: 'morceau', queue: 'file' }[st.loop] || st.loop)}</div>
    <div class="perm-row" style="margin:12px 0 0">
      <button class="secondary" data-mc="previous">Précédent</button>
      <button class="secondary" data-mc="${st.paused ? 'resume' : 'pause'}">${st.paused ? 'Reprendre' : 'Pause'}</button>
      <button class="secondary" data-mc="skip">Passer</button>
      <button class="secondary" data-mc="stop">Arrêter et vider</button>
    </div>
    ${q ? `<ul class="q-list">${q}</ul>` : ''}
    ${st.queueLength > st.queue.length ? `<p class="ro-note" style="margin-top:8px">et ${esc(String(st.queueLength - st.queue.length))} de plus dans la file</p>` : ''}`;
  document.querySelectorAll('#muNow [data-mc]').forEach(b => b.onclick = async () => {
    try {
      const r = await api(`/api/guild/${enc(currentGuild)}/music/control`, { method: 'POST', body: JSON.stringify({ action: b.dataset.mc }) });
      renderMusicNow(r.state);
    } catch (err) { setStatus('Échec : ' + err.message, true); }
  });
}
async function loadMusic() {
  try {
    const d = await api(`/api/guild/${enc(currentGuild)}/music`);
    const c = d.config;
    $('#muDj').innerHTML = optList(d.roles, 'Tout le monde', '@');
    $('#muDj').value = c.djRoleId || '';
    $('#muStatus').innerHTML = optList(d.channels, 'Aucun message de statut', '#');
    $('#muStatus').value = c.statusChannelId || '';
    $('#muVol').value = c.defaultVolume; $('#muMax').value = c.maxQueue; $('#muLeave').value = c.leaveEmptyMinutes;
    $('#muAnnounce').checked = !!c.announce;
    renderMusicNow(d.state);
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}
$('#muSave').onclick = async () => {
  try {
    await api(`/api/guild/${enc(currentGuild)}/music`, { method: 'POST', body: JSON.stringify({
      djRoleId: $('#muDj').value, defaultVolume: +$('#muVol').value, maxQueue: +$('#muMax').value,
      leaveEmptyMinutes: +$('#muLeave').value, announce: $('#muAnnounce').checked, statusChannelId: $('#muStatus').value,
    }) });
    setStatus('Réglages musique sauvegardés.'); loadMusic();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};

async function loadTempvoice() {
  try {
    const d = await api(`/api/guild/${enc(currentGuild)}/tempvoice`);
    const c = d.config;
    $('#tvHub').innerHTML = optList(d.voiceChannels, 'Aucun salon');
    $('#tvCat').innerHTML = optList(d.categories, 'Aucune catégorie');
    $('#tvEnabled').checked = !!c.enabled;
    $('#tvHub').value = c.hubChannelId || ''; $('#tvCat').value = c.categoryId || '';
    $('#tvName').value = c.nameTemplate; $('#tvLimit').value = c.userLimit;
    $('#tvActive').innerHTML = d.active.length ? d.active.map(a => `
      <div class="inc-item"><strong>${esc(a.name)}</strong> · ${esc(String(a.owner))} · ${esc(String(a.members))} connecté${a.members > 1 ? 's' : ''}</div>`).join('')
      : '<p class="empty" style="margin:0">Aucun salon temporaire pour le moment.</p>';
  } catch (err) { setStatus('Échec : ' + err.message, true); }
}
$('#tvSave').onclick = async () => {
  try {
    await api(`/api/guild/${enc(currentGuild)}/tempvoice`, { method: 'POST', body: JSON.stringify({
      enabled: $('#tvEnabled').checked, hubChannelId: $('#tvHub').value, categoryId: $('#tvCat').value,
      nameTemplate: $('#tvName').value, userLimit: +$('#tvLimit').value,
    }) });
    setStatus('Vocaux temporaires sauvegardés.'); loadTempvoice();
  } catch (err) { setStatus('Échec : ' + err.message, true); }
};


// ── Page Infos : statistiques du bot et du serveur ───────────────────────
let ovDays = 7, ovTimer = null, ovBusy = false;
const nf = n => Number(n || 0).toLocaleString('fr-FR');
function msHuman(ms) {
  if (ms == null) return '—';
  const m = Math.round(ms / 60000);
  if (m < 1) return '< 1 min';
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h ${m % 60} min`;
  return `${Math.floor(m / 1440)} j ${Math.floor((m % 1440) / 60)} h`;
}
function svgLine(labels, series, h = 150) {
  const W = 600, P = { l: 30, r: 8, t: 8, b: 20 }, iw = W - P.l - P.r, ih = h - P.t - P.b;
  const max = Math.max(1, ...series.flatMap(s => s.values));
  const n = labels.length, step = n > 1 ? iw / (n - 1) : 0;
  const X = i => P.l + (n > 1 ? i * step : iw / 2), Y = v => P.t + ih - (v / max) * ih;
  let g = '';
  for (let k = 0; k <= 2; k++) { const y = P.t + ih * k / 2; g += `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${y}" y2="${y}"/><text class="axis" x="${P.l - 4}" y="${y + 3}" text-anchor="end">${nf(Math.round(max * (1 - k / 2)))}</text>`; }
  const every = Math.ceil(n / 7);
  labels.forEach((l, i) => { if (i % every === 0 || i === n - 1) g += `<text class="axis" x="${X(i)}" y="${h - 4}" text-anchor="middle">${esc(l)}</text>`; });
  const path = vals => vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
  let out = g;
  if (series[0]) out += `<path class="area" d="${path(series[0].values)}L${X(n - 1)},${P.t + ih}L${X(0)},${P.t + ih}Z"/>`;
  series.forEach((s, i) => { out += `<path class="${i ? 'ln2' : 'ln'}" d="${path(s.values)}"/>`; });
  const cw = Math.max(6, iw / Math.max(1, n));
  labels.forEach((l, i) => { out += `<rect class="hit" x="${X(i) - cw / 2}" y="${P.t}" width="${cw}" height="${ih}"><title>${esc(l)} : ${series.map(s => `${esc(s.name)} ${nf(s.values[i])}`).join(', ')}</title></rect>`; });
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(series.map(s => s.name).join(', '))}">${out}</svg>`;
}
function svgBars(labels, values, hiIndex, h = 110, values2) {
  const W = 600, P = { l: 4, r: 4, t: 6, b: 18 }, iw = W - P.l - P.r, ih = h - P.t - P.b;
  const max = Math.max(1, ...values, ...(values2 || []));
  const n = values.length, bw = iw / n;
  let out = `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${P.t + ih}" y2="${P.t + ih}"/>`;
  const every = Math.ceil(n / 8);
  values.forEach((v, i) => {
    const bh = Math.max(v ? 2 : 0, (v / max) * ih), x = P.l + i * bw;
    const w2 = values2 ? bw * 0.38 : bw * 0.7;
    out += `<rect class="bar${i === hiIndex ? ' hi' : ''}" x="${x + bw * 0.15}" y="${P.t + ih - bh}" width="${w2}" height="${bh}" rx="2"><title>${esc(labels[i])} : ${nf(v)}</title></rect>`;
    if (values2) { const b2 = Math.max(values2[i] ? 2 : 0, (values2[i] / max) * ih); out += `<rect class="bar2" x="${x + bw * 0.15 + w2 + 1}" y="${P.t + ih - b2}" width="${w2}" height="${b2}" rx="2"><title>${esc(labels[i])} : ${nf(values2[i])}</title></rect>`; }
    if (i % every === 0) out += `<text class="axis" x="${x + bw / 2}" y="${h - 4}" text-anchor="middle">${esc(labels[i])}</text>`;
  });
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img">${out}</svg>`;
}
function hbars(rows, emptyText) {
  if (!rows.length) return `<div class="empty">${esc(emptyText)}</div>`;
  const max = Math.max(1, ...rows.map(r => r.count));
  return rows.map(r => `<div class="hb"><span class="nm">${esc(r.name)}</span><span class="ct">${nf(r.count)}</span><span class="tr"><b style="width:${Math.max(3, Math.round(r.count / max * 100))}%"></b></span></div>`).join('');
}
const kv = rows => `<dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
const kpi = (cls, num, lbl, sub) => `<div class="panel kpi ${cls}"><div class="num">${num}</div><div class="lbl">${esc(lbl)}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const periodLabel = d => d === 1 ? 'aujourd\'hui' : `${d} derniers jours`;

function renderOverview(o) {
  const net = o.members.joins - o.members.leaves;
  const med = ['2', '1', '3'];
  const order = [o.xp.top3[1], o.xp.top3[0], o.xp.top3[2]];
  const podium = o.xp.top3.length ? `<div class="podium">${order.map((u, i) => u ? `
      <div class="pl p${med[i]}">${u.avatar && safeImg(u.avatar) ? `<img src="${esc(safeImg(u.avatar))}" alt="">` : '<div class="av"></div>'}
        <div class="pn">${esc(u.name)}</div><div class="pv">niv. ${nf(u.level)}</div><div class="blk">${med[i]}</div></div>` : '<div></div>').join('')}</div>` : '<div class="empty">Aucun membre classé pour l\'instant.</div>';
  const rest = o.xp.top10.slice(3).map(u => `<div class="r"><span>${u.rank}. ${esc(u.name)}</span><span>niv. ${nf(u.level)} · ${nf(u.messages)} msg</span></div>`).join('');
  const msgSeries = [{ name: 'Messages', values: o.messages.series.messages }];
  const hours = o.messages.byHour;
  const tracked = o.trackedSince ? `Suivi depuis le ${new Date(o.trackedSince + 'T00:00:00').toLocaleDateString('fr-FR')}` : 'Suivi démarré, les graphiques se rempliront au fil des jours';
  const tk = o.tickets;
  $('#ovGrid').innerHTML = `
    ${kpi('s2', nf(o.server.members), 'Membres', `${nf(o.server.humans)} humains, ${nf(o.server.bots)} bots`)}
    ${kpi('s2', nf(o.messages.total), 'Messages', esc(periodLabel(o.days)))}
    ${kpi('s2', `<span class="${net >= 0 ? 'up' : 'down'}">${net >= 0 ? '+' : ''}${nf(net)}</span>`, 'Croissance', `${nf(o.members.joins)} arrivées, ${nf(o.members.leaves)} départs`)}
    ${kpi('s2', nf(tk.closed), 'Tickets traités', `${nf(tk.openNow)} ouvert${tk.openNow > 1 ? 's' : ''} maintenant`)}
    ${kpi('s2', nf(o.commands.total), 'Commandes utilisées', esc(periodLabel(o.days)))}
    ${kpi('s2', `${nf(o.bot.ping)} ms`, 'Ping du bot', `en ligne depuis ${esc(msHuman(o.bot.uptimeMs))}`)}

    <div class="panel s12"><h3>Messages envoyés <span>${esc(o.days === 1 ? 'par heure, aujourd\'hui' : 'par jour')}</span></h3>
      ${svgLine(o.messages.series.labels, msgSeries, 230)}
      <div class="legend"><span>${nf(o.messages.total)} au total</span><span>${nf(o.messages.perDay)} par jour en moyenne</span><span>${esc(tracked)}</span></div></div>
    <div class="ov-masonry">
    <div class="panel"><h3>Top 3 XP <span>${nf(o.xp.members)} classés</span></h3>${podium}<div class="lst">${rest}</div></div>

    <div class="panel"><h3>Heures de pointe <span>${o.messages.peakHour != null ? `pic à ${o.messages.peakHour} h` : ''}</span></h3>
      ${svgBars(hours.map((_, i) => `${i}h`), hours, o.messages.peakHour)}</div>
    <div class="panel"><h3>Salons les plus actifs</h3>${hbars(o.messages.topChannels.map(c => ({ name: '#' + c.name, count: c.count })), 'Pas encore de données de messages.')}</div>
    <div class="panel"><h3>Commandes les plus utilisées</h3>${hbars(o.commands.top.map(c => ({ name: '/' + c.name, count: c.count })), 'Aucune commande utilisée sur la période.')}</div>

    <div class="panel"><h3>Tickets <span>${esc(periodLabel(o.days))}</span></h3>
      ${kv([['Ouverts sur la période', nf(tk.opened)], ['Traités sur la période', nf(tk.closed)], ['Ouverts en ce moment', nf(tk.openNow)], ['Temps moyen de traitement', msHuman(tk.avgCloseMs)], ['Pris en charge par un membre du staff', tk.claimedPct == null ? '—' : tk.claimedPct + ' %'], ['Total depuis le début', nf(tk.total)], ['Tickets DM (ModMail) ouverts / fermés', `${nf(tk.modmail.opened)} / ${nf(tk.modmail.closed)}`], ['Tickets DM ouverts maintenant', nf(tk.modmail.openNow)]])}
      ${tk.series ? `<div style="margin-top:16px">${svgBars(o.messages.series.labels, tk.series.map(x => x.o), -1, 90, tk.series.map(x => x.c))}<div class="legend"><span><i style="background:var(--surface3)"></i>Ouverts</span><span><i style="background:var(--muted)"></i>Traités</span></div></div>` : ''}</div>
    <div class="panel"><h3>Tickets par catégorie</h3>${hbars(tk.byCategory, 'Aucun ticket traité sur la période.')}</div>
    <div class="panel"><h3>Staff le plus actif</h3>${hbars(tk.staff.map(s => ({ name: s.name, count: s.count })), 'Aucun ticket fermé sur la période.')}</div>

    <div class="panel"><h3>Arrivées et départs <span>${esc(periodLabel(o.days))}</span></h3>
      ${o.messages.series.joins ? `${svgBars(o.messages.series.labels, o.messages.series.joins, -1, 110, o.messages.series.leaves)}<div class="legend"><span><i style="background:var(--surface3)"></i>Arrivées</span><span><i style="background:var(--muted)"></i>Départs</span></div>` : '<div class="empty">Choisis 7 jours ou plus pour voir l\'évolution jour par jour.</div>'}</div>
    <div class="panel"><h3>Modération <span>${esc(periodLabel(o.days))}</span></h3>
      ${kv([['Avertissements', nf(o.moderation.warnings)], ['dont AutoMod', nf(o.moderation.automod)], ['Bans', nf(o.moderation.bans)], ['Expulsions', nf(o.moderation.kicks)], ['Sourdines', nf(o.moderation.mutes)], ['Avertissements depuis le début', nf(o.moderation.warningsTotal)]])}
      ${o.moderation.topWarned.length ? `<div style="margin-top:12px"><div class="empty" style="margin-bottom:8px">Membres les plus avertis</div>${hbars(o.moderation.topWarned, '')}</div>` : ''}</div>

    <div class="panel"><h3>Communauté</h3>${kv([['Giveaways en cours / total', `${nf(o.community.giveawaysActive)} / ${nf(o.community.giveawaysTotal)}`], ['Sondages en cours / total', `${nf(o.community.pollsActive)} / ${nf(o.community.pollsTotal)}`], ['Chaînes de stream suivies', `${nf(o.community.streams)} (${nf(o.community.streamsLive)} en direct)`], ['Anniversaires enregistrés', nf(o.community.birthdays)], ['Panels rôles réaction', nf(o.community.rrPanels)], ['Niveau moyen / max', `${o.xp.avgLevel} / ${nf(o.xp.maxLevel)}`], ['Messages comptés par l\'XP', nf(o.messages.allTimeTracked)]])}</div>
    ${o.tools ? `
    <div class="panel"><h3>Anti-raid <span>${o.tools.antiraid.enabled ? 'actif' : 'désactivé'}</span></h3>${kv([['Réaction', ACTION_LABELS[o.tools.antiraid.action] || o.tools.antiraid.action], ['Seuil', `${nf(o.tools.antiraid.joinCount)} arrivées en ${nf(o.tools.antiraid.windowSec)} s`], ['Incidents sur 24 h', nf(o.tools.antiraid.incidents24h)], ['Derniers incidents gardés', nf(o.tools.antiraid.incidentsTotal)]])}</div>
    <div class="panel"><h3>Musique <span>${o.tools.music.playing ? (o.tools.music.paused ? 'en pause' : 'en lecture') : 'au repos'}</span></h3>${kv([['Titre en cours', o.tools.music.title || '—'], ['Titres en attente', nf(o.tools.music.queueLength)], ['Salon du statut', o.tools.music.statusChannel ? '#' + o.tools.music.statusChannel : 'aucun']])}</div>
    <div class="panel"><h3>Vocaux temporaires <span>${o.tools.tempvoice.enabled ? 'actif' : 'désactivé'}</span></h3>${kv([['Salons actifs en ce moment', nf(o.tools.tempvoice.active)]])}</div>` : ''}
    <div class="panel"><h3>Serveur</h3>${kv([['Nom', o.server.name], ['Propriétaire', o.server.owner], ['Créé le', new Date(o.server.createdAt).toLocaleDateString('fr-FR')], ['Salons texte / vocaux', `${nf(o.server.text)} / ${nf(o.server.voice)}`], ['Catégories', nf(o.server.categories)], ['Rôles', nf(o.server.roles)], ['Émojis', nf(o.server.emojis)], ['Boosts', `${nf(o.server.boosts)} (niveau ${nf(o.server.tier)})`]])}</div>
    <div class="panel"><h3>Bot</h3>${kv([['Compte', o.bot.tag || '—'], ['Serveurs', nf(o.bot.guildCount)], ['Commandes', nf(o.bot.commandCount)], ['Mémoire utilisée', `${nf(o.bot.memoryMb)} Mo`], ['Node.js', o.bot.node], ['discord.js', o.bot.discordjs]])}
      <div class="chips">${o.bot.modules.map(m => `<span class="chip${m.enabled ? '' : ' off'}">${esc(m.label)}</span>`).join('')}</div></div>

    </div>
    <div class="panel s12"><h3>Rapport hebdomadaire Discord <span>résumé de la semaine posté dans un salon</span></h3>
      <div class="perm-row">
        <select id="rpChannel" aria-label="Salon du rapport"><option value="">Désactivé</option>${o.reportChannels.map(c => `<option value="${esc(c.id)}">#${esc(c.name)}</option>`).join('')}</select>
        <select id="rpDay" aria-label="Jour d'envoi">${['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'].map((d, i) => `<option value="${i}">${d}</option>`).join('')}</select>
        <select id="rpHour" aria-label="Heure d'envoi">${Array.from({ length: 24 }, (_, i) => `<option value="${i}">${String(i).padStart(2, '0')} h</option>`).join('')}</select>
        <button id="rpSave">Sauvegarder</button><button id="rpSend">Envoyer maintenant</button>
      </div></div>`;
  $('#rpChannel').value = o.report.channelId || '';
  $('#rpDay').value = String(o.report.day); $('#rpHour').value = String(o.report.hour);
  $('#rpSave').onclick = async () => {
    try {
      await api(`/api/guild/${enc(currentGuild)}/report`, { method: 'POST', body: JSON.stringify({ channelId: $('#rpChannel').value, day: Number($('#rpDay').value), hour: Number($('#rpHour').value) }) });
      setStatus('Rapport hebdomadaire sauvegardé.');
    } catch (err) { setStatus('Échec : ' + err.message, true); }
  };
  $('#rpSend').onclick = async () => {
    if (!$('#rpChannel').value) return setStatus('Choisis d\'abord un salon pour le rapport.', true);
    try {
      await api(`/api/guild/${enc(currentGuild)}/report`, { method: 'POST', body: JSON.stringify({ channelId: $('#rpChannel').value, day: Number($('#rpDay').value), hour: Number($('#rpHour').value) }) });
      await api(`/api/guild/${enc(currentGuild)}/report/send`, { method: 'POST', body: '{}' });
      setStatus('Rapport envoyé.');
    } catch (err) { setStatus('Échec : ' + err.message, true); }
  };
}
async function loadOverview() {
  if (ovBusy || !currentGuild || $('#tab-infos').classList.contains('hidden') || $('#view-guild').classList.contains('hidden')) return;
  ovBusy = true;
  try {
    const keep = ['rpChannel', 'rpDay', 'rpHour'].map(id => document.activeElement && document.activeElement.id === id);
    if (keep.some(Boolean)) return;                       // on ne redessine pas pendant que l'utilisateur règle le rapport
    renderOverview(await api(`/api/guild/${enc(currentGuild)}/overview?days=${ovDays}`));
    $('#ovUpdated').textContent = 'Mis à jour à ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch (err) { setStatus('Échec : ' + err.message, true); }
  finally { ovBusy = false; }
}
function stopOverview() { clearInterval(ovTimer); ovTimer = null; }
function startOverview() {
  stopOverview(); loadOverview();
  ovTimer = setInterval(() => { if ($('#ovLive').checked && !document.hidden) loadOverview(); }, 30000);
}
document.querySelectorAll('.seg [data-days]').forEach(b => b.onclick = () => {
  ovDays = Number(b.dataset.days);
  document.querySelectorAll('.seg [data-days]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  loadOverview();
});

/* Accessibilité : clavier, rôles, noms accessibles */
(function(){
  const tl=document.querySelector('.tabs'); if(tl) tl.setAttribute('role','tablist');
  const sync=()=>document.querySelectorAll('.tab').forEach(t=>t.setAttribute('aria-selected',t.classList.contains('active')));
  const prep=()=>{
    document.querySelectorAll('.tab').forEach(t=>{t.setAttribute('role','tab');t.tabIndex=0;});
    document.querySelectorAll('.guild-card').forEach(c=>{c.setAttribute('role','button');c.tabIndex=0;});
    document.querySelectorAll('input,select,textarea').forEach(i=>{
      if(!i.getAttribute('aria-label') && !i.id?.length || (!i.getAttribute('aria-label') && !document.querySelector('label[for="'+i.id+'"]') && !i.closest('label')))
        { const t=i.placeholder||i.title; if(t) i.setAttribute('aria-label',t); }
    });
    sync();
  };
  document.addEventListener('keydown',e=>{
    if((e.key==='Enter'||e.key===' ') && e.target.matches?.('.tab,.guild-card')){e.preventDefault();e.target.click();}
  });
  document.addEventListener('click',()=>setTimeout(prep,0));
  new MutationObserver(prep).observe(document.body,{childList:true,subtree:true});
  prep();
})();
