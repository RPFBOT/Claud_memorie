const { getConfig } = require('./store');
const { embed, log } = require('./helpers');

// Un membre "a le tag du serv" si son primaryGuild (Server Tag Discord)
// pointe vers CE serveur et est activé.
function hasServerTag(member) {
  const pg = member.user.primaryGuild;
  return !!(pg?.identityEnabled && pg.identityGuildId === member.guild.id);
}

async function syncServerTagRole(member, client) {
  const cfg = getConfig(member.guild.id);
  const roleId = cfg.serverTag?.roleId || process.env.SERVER_TAG_ROLE_ID;
  if (!roleId) return;

  const role = member.guild.roles.cache.get(roleId);
  if (!role) return;

  const shouldHave = hasServerTag(member);
  const already = member.roles.cache.has(roleId);
  if (shouldHave === already) return;

  try {
    if (shouldHave) {
      await member.roles.add(role);
      await log(member.guild, 'serverTag', embed({
        title: '🏷️ Tag du serveur activé',
        desc: `${member.user.tag} a activé le tag du serveur → rôle **${role.name}** ajouté`,
        color: 'success',
        timestamp: true,
      }));
    } else {
      await member.roles.remove(role);
      await log(member.guild, 'serverTag', embed({
        title: '🏷️ Tag du serveur retiré',
        desc: `${member.user.tag} a retiré le tag du serveur → rôle **${role.name}** retiré`,
        color: 'warning',
        timestamp: true,
      }));
    }
  } catch (err) {}
}

module.exports = { hasServerTag, syncServerTagRole };
