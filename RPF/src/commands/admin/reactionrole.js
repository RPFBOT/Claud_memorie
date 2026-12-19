const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { embed } = require('../../utils/helpers');
const { createPanel, addOption, removeOption, listPanels, deletePanel } = require('../../modules/reactionRoles/handler');

const data = new SlashCommandBuilder()
  .setName('reactionrole')
  .setDescription('🎭 Rôles à obtenir par réaction')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
  .addSubcommand(s => s.setName('create').setDescription('Créer un panel de rôles par réaction')
    .addStringOption(o => o.setName('titre').setDescription('Titre du panel').setRequired(true))
    .addStringOption(o => o.setName('description').setDescription('Description'))
    .addChannelOption(o => o.setName('salon').setDescription('Salon où poster (défaut: ici)').addChannelTypes(ChannelType.GuildText)))
  .addSubcommand(s => s.setName('add').setDescription('Ajouter une option au panel')
    .addStringOption(o => o.setName('message_id').setDescription('ID du message du panel').setRequired(true))
    .addStringOption(o => o.setName('emoji').setDescription('Emoji (unicode ou custom)').setRequired(true))
    .addRoleOption(o => o.setName('role').setDescription('Rôle à donner').setRequired(true))
    .addStringOption(o => o.setName('label').setDescription('Nom affiché (ex: GTA)').setRequired(true)))
  .addSubcommand(s => s.setName('remove').setDescription('Retirer une option du panel')
    .addStringOption(o => o.setName('message_id').setDescription('ID du message du panel').setRequired(true))
    .addStringOption(o => o.setName('emoji').setDescription('Emoji à retirer').setRequired(true)))
  .addSubcommand(s => s.setName('delete').setDescription('Supprimer complètement un panel')
    .addStringOption(o => o.setName('message_id').setDescription('ID du message du panel').setRequired(true)))
  .addSubcommand(s => s.setName('list').setDescription('Lister les panels de ce serveur'));

async function execute(interaction) {
  if (!interaction.guild) return;
  const sub = interaction.options.getSubcommand();
  const reply = (e) => interaction.reply({ embeds: [e], ephemeral: true });

  if (sub === 'create') {
    const titre = interaction.options.getString('titre', true);
    const description = interaction.options.getString('description');
    const salon = interaction.options.getChannel('salon') ?? interaction.channel;

    const msg = await createPanel(salon, interaction.guild.id, titre, description);
    return reply(embed({ desc: `✅ Panel créé dans ${salon} — ID du message : \`${msg.id}\`\nUtilise \`/reactionrole add\` pour ajouter des options.`, color: 'success' }));
  }

  if (sub === 'add') {
    const messageId = interaction.options.getString('message_id', true);
    const emoji = interaction.options.getString('emoji', true);
    const role = interaction.options.getRole('role', true);
    const label = interaction.options.getString('label', true);

    try {
      await addOption(interaction.guild, messageId, emoji, role.id, label);
      return reply(embed({ desc: `✅ Option ajoutée : ${emoji} → **${label}** (${role})`, color: 'success' }));
    } catch (err) {
      return reply(embed({ desc: `❌ ${err.message}`, color: 'error' }));
    }
  }

  if (sub === 'remove') {
    const messageId = interaction.options.getString('message_id', true);
    const emoji = interaction.options.getString('emoji', true);

    try {
      await removeOption(interaction.guild, messageId, emoji);
      return reply(embed({ desc: `✅ Option ${emoji} retirée.`, color: 'success' }));
    } catch (err) {
      return reply(embed({ desc: `❌ ${err.message}`, color: 'error' }));
    }
  }

  if (sub === 'delete') {
    const messageId = interaction.options.getString('message_id', true);
    deletePanel(messageId);
    return reply(embed({ desc: `✅ Panel \`${messageId}\` supprimé de la config (le message Discord reste, supprime-le manuellement si besoin).`, color: 'success' }));
  }

  if (sub === 'list') {
    const panels = listPanels(interaction.guild.id);
    if (!panels.length) return reply(embed({ desc: 'Aucun panel configuré sur ce serveur.', color: 'warning' }));
    const lines = panels.map(p => `**${p.title}** — \`${p.messageId}\` (${p.options.length} option${p.options.length !== 1 ? 's' : ''}) — <#${p.channelId}>`).join('\n');
    return reply(embed({ title: '🎭 Panels reaction-role', desc: lines, color: 'info' }));
  }
}

module.exports = { data, execute };
