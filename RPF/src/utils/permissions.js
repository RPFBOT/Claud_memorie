const fs = require('fs');
const path = require('path');
const { PermissionFlagsBits } = require('discord.js');
const { writeJsonAtomic } = require('./atomic');

const FILE_PATH = path.join(__dirname, '../../data/permissions.json');
const GUILDS_PATH = path.join(__dirname, '../../data/guilds.json');
const SNOWFLAKE = /^\d{5,25}$/;
// « cmd », « cmd sous-commande » ou « cmd groupe sous-commande »
const SAFE_NAME = /^[a-z0-9_-]{1,32}( [a-z0-9_-]{1,32}){0,2}$/;
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

// Format : { [guildId]: { [commande]: { users: [], roles: [] } } }
// Ancien format (partagé entre tous les serveurs) : { [commande]: { users, roles } }.
// Au premier chargement, les anciennes règles sont copiées dans chaque serveur déjà configuré.
function loadPermissions() {
  let data = {};
  try { data = JSON.parse(fs.readFileSync(FILE_PATH, 'utf8')); } catch { return {}; }
  const legacy = Object.keys(data).filter(k => !SNOWFLAKE.test(k));
  if (legacy.length) {
    let guildIds = [];
    try { guildIds = Object.keys(JSON.parse(fs.readFileSync(GUILDS_PATH, 'utf8'))).filter(k => SNOWFLAKE.test(k)); } catch { /* aucun serveur connu */ }
    const migrated = Object.fromEntries(Object.entries(data).filter(([k]) => SNOWFLAKE.test(k)));
    for (const gid of guildIds) {
      migrated[gid] = migrated[gid] || {};
      for (const cmd of legacy) if (SAFE_NAME.test(cmd) && !migrated[gid][cmd]) migrated[gid][cmd] = JSON.parse(JSON.stringify(data[cmd]));
    }
    try { writeJsonAtomic(FILE_PATH, migrated); } catch { /* on réessaiera au prochain chargement */ }
    return migrated;
  }
  return data;
}
function savePermissions(data) {
  fs.mkdirSync(path.dirname(FILE_PATH), { recursive: true });
  writeJsonAtomic(FILE_PATH, data);
}
function check(guildId, commandName, targetId) {
  if (!SNOWFLAKE.test(String(guildId))) throw new Error('Serveur invalide');
  if (!SAFE_NAME.test(String(commandName)) || String(commandName).split(' ').some(p => FORBIDDEN.has(p))) throw new Error('Commande invalide');
  if (targetId !== undefined && !SNOWFLAKE.test(String(targetId))) throw new Error('Identifiant invalide');
}
function rule(perms, guildId, commandName) {
  const g = Object.prototype.hasOwnProperty.call(perms, guildId) ? perms[guildId] : null;
  return g && Object.prototype.hasOwnProperty.call(g, commandName) ? g[commandName] : null;
}

function grant(guildId, commandName, targetId, isRole) {
  check(guildId, commandName, targetId);
  const perms = loadPermissions();
  perms[guildId] = perms[guildId] || {};
  if (!perms[guildId][commandName]) perms[guildId][commandName] = { users: [], roles: [] };
  const key = isRole ? 'roles' : 'users';
  const r = perms[guildId][commandName];
  if (!r[key].includes(targetId) && r[key].length < 100) r[key].push(targetId);
  savePermissions(perms);
}
function revoke(guildId, commandName, targetId, isRole) {
  check(guildId, commandName, targetId);
  const perms = loadPermissions();
  const r = rule(perms, guildId, commandName);
  if (!r) return;
  const key = isRole ? 'roles' : 'users';
  r[key] = r[key].filter(id => id !== targetId);
  savePermissions(perms);
}
function list(guildId, commandName) {
  check(guildId, commandName);
  return rule(loadPermissions(), guildId, commandName) || { users: [], roles: [] };
}

// Clés testées pour une interaction, de la plus précise à la plus large :
// « cmd groupe sous-commande », « cmd groupe » ou « cmd sous-commande », puis « cmd ».
function keysFor(interaction) {
  const cmd = interaction.commandName;
  const opts = interaction.options;
  let group = null, sub = null;
  try { group = opts?.getSubcommandGroup?.(false) || null; } catch { group = null; }
  try { sub = opts?.getSubcommand?.(false) || null; } catch { sub = null; }
  const keys = [];
  if (group && sub) keys.push(`${cmd} ${group} ${sub}`);
  if (group) keys.push(`${cmd} ${group}`);
  if (!group && sub) keys.push(`${cmd} ${sub}`);
  keys.push(cmd);
  return keys;
}

// Première règle non vide trouvée (la plus précise gagne), sinon null.
function decidingRule(interaction) {
  const perms = loadPermissions();
  for (const key of keysFor(interaction)) {
    if (!SAFE_NAME.test(key)) continue;
    const r = rule(perms, interaction.guildId, key);
    if (r && ((r.users || []).length || (r.roles || []).length)) return { key, rule: r };
  }
  return null;
}

function allowedBy(interaction, r) {
  if (interaction.member?.permissions?.has(PermissionFlagsBits.Administrator)) return true;
  if ((r.users || []).includes(interaction.user.id)) return true;
  const memberRoleIds = interaction.member?.roles?.cache?.map(x => x.id) || [];
  return (r.roles || []).some(roleId => memberRoleIds.includes(roleId));
}

// Sans restriction configurée sur CE serveur, tout le monde peut utiliser la commande.
// Dès qu'une restriction existe, seuls les utilisateurs/rôles autorisés (ou les administrateurs) le peuvent.
function hasPermission(interaction) {
  const found = decidingRule(interaction);
  return !found || allowedBy(interaction, found.rule);
}

// Pour les commandes d'administration : « Gérer le serveur » OU une règle du panel qui autorise ce membre.
function canManage(interaction) {
  if (interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) return true;
  const found = decidingRule(interaction);
  return !!found && allowedBy(interaction, found.rule);
}

module.exports = { grant, revoke, list, hasPermission, decidingRule, canManage, keysFor };
