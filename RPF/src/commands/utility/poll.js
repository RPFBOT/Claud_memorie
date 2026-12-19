const { SlashCommandBuilder } = require('discord.js');
const { createPoll } = require('../../modules/polls/handler');
const { embed } = require('../../utils/helpers');
const ms = require('ms');

const data = new SlashCommandBuilder()
  .setName('poll')
  .setDescription('📊 Créer un sondage interactif')
  .addStringOption(o => o.setName('question').setDescription('La question').setRequired(true))
  .addStringOption(o => o.setName('options').setDescription('Options séparées par | (ex: Oui | Non | Peut-être)').setRequired(true))
  .addStringOption(o => o.setName('durée').setDescription('Durée optionnelle (ex: 1h, 1d)'))
  .addBooleanOption(o => o.setName('anonyme').setDescription('Votes anonymes ?'));

async function execute(interaction) {
  if (!interaction.guild) return;
  const question = interaction.options.getString('question', true);
  const rawOpts  = interaction.options.getString('options', true);
  const durStr   = interaction.options.getString('durée');
  const anon     = interaction.options.getBoolean('anonyme') ?? false;

  const options = rawOpts.split('|').map(o => o.trim()).filter(Boolean);
  if (options.length < 2)  return interaction.reply({ embeds: [embed({ desc: '❌ Minimum 2 options séparées par `|`', color: 'error' })], ephemeral: true });
  if (options.length > 10) return interaction.reply({ embeds: [embed({ desc: '❌ Maximum 10 options.', color: 'error' })], ephemeral: true });

  let durMs;
  if (durStr) {
    durMs = ms(durStr);
    if (!durMs) return interaction.reply({ embeds: [embed({ desc: '❌ Durée invalide (ex: 1h, 1d)', color: 'error' })], ephemeral: true });
  }

  await interaction.deferReply({ ephemeral: true });
  await createPoll(interaction.channel, interaction.guild.id, question, options, durMs, anon);
  await interaction.editReply({ embeds: [embed({ desc: '✅ Sondage créé !', color: 'success' })] });
}

module.exports = { data, execute };
