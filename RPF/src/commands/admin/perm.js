const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { grant, revoke, list } = require('../../utils/permissions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('perm')
    .setDescription('Gérer qui a accès à une commande')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addSubcommand(sub =>
      sub.setName('give')
        .setDescription('Donner l\'accès à une commande')
        .addStringOption(opt =>
          opt.setName('commande')
            .setDescription('Nom de la commande (sans le /)')
            .setRequired(true))
        .addMentionableOption(opt =>
          opt.setName('cible')
            .setDescription('Utilisateur ou rôle')
            .setRequired(true)))
    .addSubcommand(sub =>
      sub.setName('remove')
        .setDescription('Retirer l\'accès à une commande')
        .addStringOption(opt =>
          opt.setName('commande')
            .setDescription('Nom de la commande (sans le /)')
            .setRequired(true))
        .addMentionableOption(opt =>
          opt.setName('cible')
            .setDescription('Utilisateur ou rôle')
            .setRequired(true)))
    .addSubcommand(sub =>
      sub.setName('list')
        .setDescription('Voir qui a accès à une commande')
        .addStringOption(opt =>
          opt.setName('commande')
            .setDescription('Nom de la commande (sans le /)')
            .setRequired(true))),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const commandName = interaction.options.getString('commande');

    // Vérifie que la commande existe bien
    if (!interaction.client.commands.has(commandName)) {
      return interaction.reply({
        content: `La commande \`${commandName}\` n'existe pas.`,
        ephemeral: true,
      });
    }

    if (sub === 'give' || sub === 'remove') {
      const target = interaction.options.getMentionable('cible');
      const isRole = target.constructor.name === 'Role' || !!target.permissions;
      const label = isRole ? `@${target.name}` : `${target.username ?? target.user?.username}`;

      if (sub === 'give') {
        grant(interaction.guildId, commandName, target.id, isRole);
        return interaction.reply({
          content: `✅ ${label} peut maintenant utiliser \`/${commandName}\`.`,
          ephemeral: true,
        });
      } else {
        revoke(interaction.guildId, commandName, target.id, isRole);
        return interaction.reply({
          content: `❌ ${label} n'a plus accès à \`/${commandName}\`.`,
          ephemeral: true,
        });
      }
    }

    if (sub === 'list') {
      const { users, roles } = list(interaction.guildId, commandName);
      if (users.length === 0 && roles.length === 0) {
        return interaction.reply({
          content: `\`/${commandName}\` n'a aucune restriction : tout le monde peut l'utiliser.`,
          ephemeral: true,
        });
      }
      const lines = [
        ...users.map(id => `👤 <@${id}>`),
        ...roles.map(id => `🏷️ <@&${id}>`),
      ];
      return interaction.reply({
        content: `Accès à \`/${commandName}\` :\n${lines.join('\n')}`,
        ephemeral: true,
      });
    }
  },
};
