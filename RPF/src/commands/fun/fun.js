const { SlashCommandBuilder } = require('discord.js');
const { embed } = require('../../utils/helpers');

const EIGHTBALL = [
  '✅ Oui, absolument !',   '✅ C\'est certain.',      '✅ Sans aucun doute.',
  '✅ Très probablement.',  '✅ Les signes disent oui.',
  '⚠️ Je ne suis pas sûr...', '⚠️ Difficile à dire.',  '⚠️ Pose la question plus tard.',
  '❌ Non.',                '❌ Absolument pas.',      '❌ Mes sources disent non.',
  '❌ Très peu probable.',
];

const data = new SlashCommandBuilder()
  .setName('fun')
  .setDescription('🎮 Commandes fun')
  .addSubcommand(s => s.setName('8ball').setDescription('Pose une question à la boule magique 🎱')
    .addStringOption(o => o.setName('question').setDescription('Ta question').setRequired(true)))
  .addSubcommand(s => s.setName('dice').setDescription('Lancer un dé 🎲')
    .addIntegerOption(o => o.setName('faces').setDescription('Nombre de faces (défaut: 6)').setMinValue(2).setMaxValue(1000)))
  .addSubcommand(s => s.setName('coinflip').setDescription('Pile ou face 🪙'))
  .addSubcommand(s => s.setName('rps').setDescription('Pierre Feuille Ciseaux ✊')
    .addStringOption(o => o.setName('choix').setDescription('Ton choix').setRequired(true).addChoices(
      { name: '✊ Pierre',   value: 'pierre'  },
      { name: '✋ Feuille',  value: 'feuille' },
      { name: '✌️ Ciseaux', value: 'ciseaux' },
    )));

async function execute(interaction) {
  const sub = interaction.options.getSubcommand();

  if (sub === '8ball') {
    const q = interaction.options.getString('question', true);
    const a = EIGHTBALL[Math.floor(Math.random() * EIGHTBALL.length)];
    return interaction.reply({
      embeds: [embed({
        title: '🎱 Boule Magique',
        fields: [
          { name: '❓ Question', value: q, inline: false },
          { name: '💬 Réponse',  value: a, inline: false },
        ],
        color: 'purple',
      })],
    });
  }

  if (sub === 'dice') {
    const faces  = interaction.options.getInteger('faces') ?? 6;
    const result = Math.floor(Math.random() * faces) + 1;
    return interaction.reply({
      embeds: [embed({
        desc:  `🎲 Tu lances un **D${faces}**...\n\n# ${result}`,
        color: result === faces ? 'success' : 'info',
        footer: result === faces ? '🎉 Maximum !' : `Sur ${faces}`,
      })],
    });
  }

  if (sub === 'coinflip') {
    const r = Math.random() < 0.5;
    return interaction.reply({
      embeds: [embed({
        desc:  `🪙 La pièce tourne...\n\n# ${r ? '🔴 PILE' : '🔵 FACE'} !`,
        color: r ? 'error' : 'info',
      })],
    });
  }

  if (sub === 'rps') {
    const choices = ['pierre','feuille','ciseaux'];
    const emojis  = { pierre: '✊', feuille: '✋', ciseaux: '✌️' };
    const user    = interaction.options.getString('choix', true);
    const bot     = choices[Math.floor(Math.random() * 3)];

    let result = '🤝 **Égalité !**';
    let color  = 'warning';
    if ((user==='pierre'&&bot==='ciseaux')||(user==='feuille'&&bot==='pierre')||(user==='ciseaux'&&bot==='feuille')) {
      result = '🎉 **Tu gagnes !**'; color = 'success';
    } else if (user !== bot) {
      result = '😈 **J\'ai gagné !**'; color = 'error';
    }

    return interaction.reply({
      embeds: [embed({
        title: '✊ Pierre Feuille Ciseaux',
        fields: [
          { name: 'Ton choix', value: `${emojis[user]} ${user}`, inline: true },
          { name: 'Mon choix', value: `${emojis[bot]} ${bot}`,   inline: true },
          { name: 'Résultat',  value: result,                     inline: false },
        ],
        color,
      })],
    });
  }
}

module.exports = { data, execute };
