const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Ping un membre et/ou un rôle plusieurs fois')
    .addIntegerOption(option =>
      option.setName('nombre')
        .setDescription('Nombre de pings (1-1000)')
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(1000))
    .addUserOption(option =>
      option.setName('membre')
        .setDescription('Le membre à ping'))
    .addRoleOption(option =>
      option.setName('role')
        .setDescription('Le rôle à ping'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  async execute(interaction) {
    const count = interaction.options.getInteger('nombre');
    const target = interaction.options.getUser('membre');
    const role = interaction.options.getRole('role');

    if (!target && !role) {
      return interaction.reply({ content: '❌ Précise un membre et/ou un rôle à ping.', ephemeral: true });
    }

    const mention = [target ? `${target}` : null, role ? `${role}` : null].filter(Boolean).join(' ');

    await interaction.reply({ content: `Ping de ${mention} lancé (${count}x).`, ephemeral: true });

    const channel = interaction.channel;

    for (let i = 1; i <= count; i++) {
      await channel.send(mention);
    }
  },
};
