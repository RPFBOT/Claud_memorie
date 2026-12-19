const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { getConfig, saveConfig } = require('../../utils/store');
const { embed } = require('../../utils/helpers');

const data = new SlashCommandBuilder()
  .setName('split')
  .setDescription('🔀 Répartir tous les membres connectés en vocal selon un preset')
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
  .addSubcommand(s => s
    .setName('run')
    .setDescription('Déplacer TOUS les membres connectés en vocal selon le preset')
    .addStringOption(o => o.setName('preset').setDescription('Preset à utiliser (défaut: preset actif)')))
  .addSubcommand(s => s
    .setName('unsplit')
    .setDescription('Regrouper TOUS les membres connectés en vocal dans un seul salon')
    .addChannelOption(o => o.setName('vers').setDescription('Vocal où tout le monde est déplacé').setRequired(true).addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)))
  .addSubcommandGroup(g => g
    .setName('preset')
    .setDescription('Gérer les presets')
    .addSubcommand(s => s.setName('create').setDescription('Créer un preset')
      .addStringOption(o => o.setName('nom').setDescription('Nom du preset').setRequired(true)))
    .addSubcommand(s => s.setName('delete').setDescription('Supprimer un preset')
      .addStringOption(o => o.setName('nom').setDescription('Nom du preset').setRequired(true)))
    .addSubcommand(s => s.setName('use').setDescription('Définir le preset actif')
      .addStringOption(o => o.setName('nom').setDescription('Nom du preset').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('Lister les presets'))
    .addSubcommand(s => s.setName('rename').setDescription('Renommer un preset')
      .addStringOption(o => o.setName('nom').setDescription('Nom actuel').setRequired(true))
      .addStringOption(o => o.setName('nouveau').setDescription('Nouveau nom').setRequired(true)))
    .addSubcommand(s => s.setName('duplicate').setDescription('Dupliquer un preset')
      .addStringOption(o => o.setName('nom').setDescription('Preset à dupliquer').setRequired(true))
      .addStringOption(o => o.setName('nouveau').setDescription('Nom de la copie').setRequired(true))))
  .addSubcommandGroup(g => g
    .setName('voc')
    .setDescription('Gérer les vocaux du preset actif')
    .addSubcommand(s => s.setName('add').setDescription('Ajouter un vocal possible')
      .addChannelOption(o => o.setName('salon').setDescription('Vocal').setRequired(true).addChannelTypes(ChannelType.GuildVoice)))
    .addSubcommand(s => s.setName('remove').setDescription('Retirer un vocal possible')
      .addChannelOption(o => o.setName('salon').setDescription('Vocal').setRequired(true).addChannelTypes(ChannelType.GuildVoice)))
    .addSubcommand(s => s.setName('list').setDescription('Lister les vocaux configurés')))
  .addSubcommandGroup(g => g
    .setName('assign')
    .setDescription('Gérer qui va dans quel vocal (preset actif)')
    .addSubcommand(s => s.setName('set').setDescription('Assigner un membre à un vocal')
      .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true))
      .addChannelOption(o => o.setName('salon').setDescription('Vocal cible').setRequired(true).addChannelTypes(ChannelType.GuildVoice)))
    .addSubcommand(s => s.setName('remove').setDescription('Retirer l\'assignation d\'un membre')
      .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('Lister toutes les assignations')))
  .addSubcommand(s => s.setName('clear').setDescription('Effacer les assignations du preset actif (garde les vocaux)'));

const DEFAULT_PRESET = 'default';

function ensureSplitConfig(cfg) {
  if (!cfg.split) cfg.split = { presets: {}, active: DEFAULT_PRESET };
  if (!cfg.split.presets) cfg.split.presets = {};
  if (!cfg.split.active) cfg.split.active = DEFAULT_PRESET;
  if (!cfg.split.presets[cfg.split.active]) cfg.split.presets[cfg.split.active] = { vocs: [], assignments: {} };
  return cfg;
}

function getPreset(cfg, name) {
  return cfg.split.presets[name];
}

/**
 * Récupère TOUS les membres (hors bots) actuellement connectés
 * dans n'importe quel salon vocal / stage du serveur.
 */
async function getConnectedMembers(guild) {
  const members = [];
  for (const vs of guild.voiceStates.cache.values()) {
    if (!vs.channelId) continue;
    const member = vs.member ?? await guild.members.fetch(vs.id).catch(() => null);
    if (!member || member.user.bot) continue;
    members.push(member);
  }
  return members;
}

async function execute(interaction) {
  if (!interaction.guild) return;
  const group = interaction.options.getSubcommandGroup(false);
  const sub   = interaction.options.getSubcommand();
  const cfg   = ensureSplitConfig(getConfig(interaction.guild.id));
  const reply = (e) => interaction.reply({ embeds: [e], ephemeral: true });
  const active = cfg.split.active;
  const preset = getPreset(cfg, active);

  // ─── /split preset ... ────────────────────────────────────────────
  if (group === 'preset') {
    if (sub === 'create') {
      const nom = interaction.options.getString('nom', true);
      if (cfg.split.presets[nom])
        return reply(embed({ desc: `⚠️ Le preset **${nom}** existe déjà.`, color: 'warning' }));
      cfg.split.presets[nom] = { vocs: [], assignments: {} };
      saveConfig(cfg);
      return reply(embed({ desc: `✅ Preset **${nom}** créé.`, color: 'success' }));
    }

    if (sub === 'delete') {
      const nom = interaction.options.getString('nom', true);
      if (!cfg.split.presets[nom])
        return reply(embed({ desc: `❌ Preset **${nom}** introuvable.`, color: 'error' }));
      if (Object.keys(cfg.split.presets).length === 1)
        return reply(embed({ desc: '❌ Impossible de supprimer le dernier preset restant.', color: 'error' }));
      delete cfg.split.presets[nom];
      if (cfg.split.active === nom) cfg.split.active = Object.keys(cfg.split.presets)[0];
      saveConfig(cfg);
      return reply(embed({ desc: `✅ Preset **${nom}** supprimé.`, color: 'success' }));
    }

    if (sub === 'use') {
      const nom = interaction.options.getString('nom', true);
      if (!cfg.split.presets[nom])
        return reply(embed({ desc: `❌ Preset **${nom}** introuvable. Utilise \`/split preset create\`.`, color: 'error' }));
      cfg.split.active = nom;
      saveConfig(cfg);
      return reply(embed({ desc: `✅ Preset actif : **${nom}**`, color: 'success' }));
    }

    if (sub === 'list') {
      const names = Object.keys(cfg.split.presets);
      if (!names.length)
        return reply(embed({ desc: 'Aucun preset. Utilise `/split preset create`.', color: 'warning' }));
      const lines = names.map(n => {
        const p = cfg.split.presets[n];
        const star = n === active ? ' ⭐ (actif)' : '';
        return `**${n}**${star} — 🔊 ${p.vocs.length} vocaux, 👤 ${Object.keys(p.assignments).length} assignations`;
      }).join('\n');
      return reply(embed({ title: '🔀 Presets', desc: lines, color: 'info' }));
    }

    if (sub === 'rename') {
      const nom     = interaction.options.getString('nom', true);
      const nouveau = interaction.options.getString('nouveau', true);
      if (!cfg.split.presets[nom])
        return reply(embed({ desc: `❌ Preset **${nom}** introuvable.`, color: 'error' }));
      if (cfg.split.presets[nouveau])
        return reply(embed({ desc: `⚠️ Le preset **${nouveau}** existe déjà.`, color: 'warning' }));
      cfg.split.presets[nouveau] = cfg.split.presets[nom];
      delete cfg.split.presets[nom];
      if (cfg.split.active === nom) cfg.split.active = nouveau;
      saveConfig(cfg);
      return reply(embed({ desc: `✅ **${nom}** renommé en **${nouveau}**.`, color: 'success' }));
    }

    if (sub === 'duplicate') {
      const nom     = interaction.options.getString('nom', true);
      const nouveau = interaction.options.getString('nouveau', true);
      const src = cfg.split.presets[nom];
      if (!src)
        return reply(embed({ desc: `❌ Preset **${nom}** introuvable.`, color: 'error' }));
      if (cfg.split.presets[nouveau])
        return reply(embed({ desc: `⚠️ Le preset **${nouveau}** existe déjà.`, color: 'warning' }));
      cfg.split.presets[nouveau] = { vocs: [...src.vocs], assignments: { ...src.assignments } };
      saveConfig(cfg);
      return reply(embed({ desc: `✅ **${nom}** dupliqué en **${nouveau}**.`, color: 'success' }));
    }
  }

  // ─── /split voc ... (sur le preset actif) ────────────────────────
  if (group === 'voc') {
    if (sub === 'add') {
      const salon = interaction.options.getChannel('salon', true);
      if (preset.vocs.includes(salon.id))
        return reply(embed({ desc: `⚠️ **${salon.name}** est déjà dans **${active}**.`, color: 'warning' }));
      preset.vocs.push(salon.id);
      saveConfig(cfg);
      return reply(embed({ desc: `✅ **${salon.name}** ajouté au preset **${active}**.`, color: 'success' }));
    }

    if (sub === 'remove') {
      const salon = interaction.options.getChannel('salon', true);
      if (!preset.vocs.includes(salon.id))
        return reply(embed({ desc: `⚠️ **${salon.name}** n'est pas dans **${active}**.`, color: 'warning' }));
      preset.vocs = preset.vocs.filter(id => id !== salon.id);
      saveConfig(cfg);
      return reply(embed({ desc: `✅ **${salon.name}** retiré du preset **${active}**.`, color: 'success' }));
    }

    if (sub === 'list') {
      if (!preset.vocs.length)
        return reply(embed({ desc: `Aucun vocal dans **${active}**. Utilise \`/split voc add\`.`, color: 'warning' }));
      const lines = preset.vocs.map(id => `🔊 <#${id}>`).join('\n');
      return reply(embed({ title: `🔀 Vocaux — preset ${active}`, desc: lines, color: 'info' }));
    }
  }

  // ─── /split assign ... (sur le preset actif) ─────────────────────
  if (group === 'assign') {
    if (sub === 'set') {
      const membre = interaction.options.getUser('membre', true);
      const salon  = interaction.options.getChannel('salon', true);
      if (!preset.vocs.includes(salon.id))
        return reply(embed({ desc: `❌ **${salon.name}** n'est pas dans les vocaux du preset **${active}** (\`/split voc add\` d'abord).`, color: 'error' }));
      preset.assignments[membre.id] = salon.id;
      saveConfig(cfg);
      return reply(embed({ desc: `✅ [${active}] **${membre.username}** → 🔊 **${salon.name}**`, color: 'success' }));
    }

    if (sub === 'remove') {
      const membre = interaction.options.getUser('membre', true);
      if (!preset.assignments[membre.id])
        return reply(embed({ desc: `⚠️ **${membre.username}** n'a pas d'assignation dans **${active}**.`, color: 'warning' }));
      delete preset.assignments[membre.id];
      saveConfig(cfg);
      return reply(embed({ desc: `✅ Assignation de **${membre.username}** retirée (preset **${active}**).`, color: 'success' }));
    }

    if (sub === 'list') {
      const entries = Object.entries(preset.assignments);
      if (!entries.length)
        return reply(embed({ desc: `Aucune assignation dans **${active}**. Utilise \`/split assign set\`.`, color: 'warning' }));
      const lines = entries.map(([userId, chanId]) => `👤 <@${userId}> → 🔊 <#${chanId}>`).join('\n');
      return reply(embed({ title: `🔀 Assignations — preset ${active}`, desc: lines, color: 'info' }));
    }
  }

  // ─── /split clear ─────────────────────────────────────────────────
  if (sub === 'clear' && !group) {
    preset.assignments = {};
    saveConfig(cfg);
    return reply(embed({ desc: `✅ Assignations du preset **${active}** effacées.`, color: 'success' }));
  }

  // ─── /split run : TOUS les membres connectés en vocal ────────────
  if (sub === 'run' && !group) {
    const runPresetName = interaction.options.getString('preset') ?? active;
    const runPreset     = cfg.split.presets[runPresetName];

    if (!runPreset)
      return reply(embed({ desc: `❌ Preset **${runPresetName}** introuvable.`, color: 'error' }));

    if (!Object.keys(runPreset.assignments).length)
      return reply(embed({ desc: `❌ Aucune assignation dans **${runPresetName}**. Utilise \`/split assign set\`.`, color: 'error' }));

    if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.MoveMembers))
      return reply(embed({ desc: '❌ Il me manque la permission **Déplacer des membres**.', color: 'error' }));

    await interaction.deferReply({ ephemeral: true });

    const connected = await getConnectedMembers(interaction.guild);
    if (!connected.length)
      return interaction.editReply({ embeds: [embed({ desc: '⚠️ Personne n\'est connecté en vocal sur le serveur.', color: 'warning' })] });

    const moved   = [];
    const already = [];
    const skipped = [];
    const failed  = [];

    for (const member of connected) {
      const targetId = runPreset.assignments[member.id];
      if (!targetId) { skipped.push(member); continue; }

      const targetChannel = interaction.guild.channels.cache.get(targetId);
      if (!targetChannel || !targetChannel.isVoiceBased()) { failed.push(member); continue; }

      if (member.voice.channelId === targetChannel.id) { already.push(member); continue; }

      try {
        await member.voice.setChannel(targetChannel);
        moved.push(`👤 ${member.user.tag} → 🔊 ${targetChannel.name}`);
      } catch {
        failed.push(member);
      }
    }

    const fields = [];
    if (moved.length)   fields.push({ name: `✅ Déplacés (${moved.length})`, value: moved.join('\n').slice(0, 1024) });
    if (already.length) fields.push({ name: `📍 Déjà au bon endroit (${already.length})`, value: already.map(m => m.user.tag).join(', ').slice(0, 1024) });
    if (skipped.length) fields.push({ name: `⏭️ Sans assignation (${skipped.length})`, value: skipped.map(m => m.user.tag).join(', ').slice(0, 1024) });
    if (failed.length)  fields.push({ name: `❌ Échecs (${failed.length})`, value: failed.map(m => m.user.tag).join(', ').slice(0, 1024) });

    return interaction.editReply({
      embeds: [embed({
        title: `🔀 Split [${runPresetName}] — ${connected.length} membre(s) en vocal`,
        fields: fields.length ? fields : [{ name: 'Résultat', value: 'Personne à déplacer.' }],
        color: moved.length ? 'success' : 'warning',
      })],
    });
  }

  // ─── /split unsplit : TOUS les membres connectés en vocal ────────
  if (sub === 'unsplit' && !group) {
    const dest = interaction.options.getChannel('vers', true);
    const destChannel = interaction.guild.channels.cache.get(dest.id);

    if (!destChannel || !destChannel.isVoiceBased())
      return reply(embed({ desc: '❌ Le salon de destination n\'est pas un vocal.', color: 'error' }));

    if (!interaction.guild.members.me.permissions.has(PermissionFlagsBits.MoveMembers))
      return reply(embed({ desc: '❌ Il me manque la permission **Déplacer des membres**.', color: 'error' }));

    await interaction.deferReply({ ephemeral: true });

    const connected = await getConnectedMembers(interaction.guild);
    if (!connected.length)
      return interaction.editReply({ embeds: [embed({ desc: '⚠️ Personne n\'est connecté en vocal sur le serveur.', color: 'warning' })] });

    const moved   = [];
    const already = [];
    const failed  = [];

    for (const member of connected) {
      if (member.voice.channelId === destChannel.id) { already.push(member.user.tag); continue; }
      try {
        await member.voice.setChannel(destChannel);
        moved.push(member.user.tag);
      } catch {
        failed.push(member.user.tag);
      }
    }

    const fields = [];
    if (moved.length)   fields.push({ name: `✅ Regroupés (${moved.length})`, value: moved.join(', ').slice(0, 1024) });
    if (already.length) fields.push({ name: `📍 Déjà dans le salon (${already.length})`, value: already.join(', ').slice(0, 1024) });
    if (failed.length)  fields.push({ name: `❌ Échecs (${failed.length})`, value: failed.join(', ').slice(0, 1024) });

    return interaction.editReply({
      embeds: [embed({
        title: `🔀 Unsplit → ${destChannel.name}`,
        fields: fields.length ? fields : [{ name: 'Résultat', value: 'Personne à déplacer.' }],
        color: moved.length ? 'success' : 'warning',
      })],
    });
  }
}

module.exports = { data, execute };
