const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { embed } = require('../../utils/helpers');
const store = require('../../modules/calendar/store');
const L = require('../../modules/calendar/logic');

const data = new SlashCommandBuilder()
  .setName('anniversaire')
  .setDescription('🎂 Gérer les anniversaires')
  .addSubcommand(s => s.setName('set').setDescription('Définir un anniversaire')
    .addStringOption(o => o.setName('date').setDescription('Date au format JJ/MM (ex: 25/12)').setRequired(true))
    .addStringOption(o => o.setName('message').setDescription('Message personnalisé (optionnel)'))
    .addUserOption(o => o.setName('utilisateur').setDescription('[Admin] Définir pour un autre membre')))
  .addSubcommand(s => s.setName('voir').setDescription('Voir un anniversaire')
    .addUserOption(o => o.setName('utilisateur').setDescription('Membre (toi par défaut)')))
  .addSubcommand(s => s.setName('liste').setDescription('Liste des prochains anniversaires'))
  .addSubcommand(s => s.setName('retirer').setDescription('Retirer un anniversaire')
    .addUserOption(o => o.setName('utilisateur').setDescription('[Admin] Retirer celui d\'un autre membre')));

async function execute(interaction) {
  if (!interaction.guild) return;
  const sub = interaction.options.getSubcommand();
  const reply = (e) => interaction.reply({ embeds: [e], ephemeral: true });
  const isAdmin = interaction.member.permissions.has(PermissionFlagsBits.ManageGuild);

  if (sub === 'set') {
    const target = interaction.options.getUser('utilisateur') ?? interaction.user;
    if (target.id !== interaction.user.id && !isAdmin) {
      return reply(embed({ desc: '❌ Seul un admin peut définir l\'anniversaire d\'un autre membre.', color: 'error' }));
    }
    let day, month;
    try {
      ({ day, month } = L.parseDayMonth(interaction.options.getString('date', true)));
    } catch (err) {
      return reply(embed({ desc: `❌ ${err.message}`, color: 'error' }));
    }
    const message = interaction.options.getString('message') || '';
    store.setBirthday(interaction.guild.id, target.id, { day, month, message });
    return reply(embed({ desc: `✅ Anniversaire de ${target} défini au **${L.formatDayMonth({ day, month })}**.`, color: 'success' }));
  }

  if (sub === 'voir') {
    const target = interaction.options.getUser('utilisateur') ?? interaction.user;
    const bday = store.getBirthday(interaction.guild.id, target.id);
    if (!bday) return reply(embed({ desc: `${target} n'a pas d'anniversaire enregistré.`, color: 'warning' }));
    const next = L.nextBirthdayDate(bday);
    const days = L.daysUntil(next);
    const when = days === 0 ? "🎉 **aujourd'hui !**" : `dans **${days}** jour${days > 1 ? 's' : ''}`;
    return reply(embed({ desc: `🎂 Anniversaire de ${target} : **${L.formatDayMonth(bday)}** (${when})${bday.message ? `\n💬 ${bday.message}` : ''}`, color: 'info' }));
  }

  if (sub === 'liste') {
    const list = store.listBirthdays(interaction.guild.id)
      .map(b => ({ ...b, days: L.daysUntil(L.nextBirthdayDate(b)) }))
      .sort((a, b) => a.days - b.days)
      .slice(0, 20);
    if (!list.length) return reply(embed({ desc: 'Aucun anniversaire enregistré sur ce serveur.', color: 'warning' }));
    const lines = list.map(b => `${b.days === 0 ? '🎉' : '🎂'} <@${b.userId}> — **${L.formatDayMonth(b)}** (${b.days === 0 ? "aujourd'hui" : `dans ${b.days}j`})`).join('\n');
    return reply(embed({ title: '🎂 Prochains anniversaires', desc: lines, color: 'info' }));
  }

  if (sub === 'retirer') {
    const target = interaction.options.getUser('utilisateur') ?? interaction.user;
    if (target.id !== interaction.user.id && !isAdmin) {
      return reply(embed({ desc: '❌ Seul un admin peut retirer l\'anniversaire d\'un autre membre.', color: 'error' }));
    }
    const removed = store.removeBirthday(interaction.guild.id, target.id);
    return reply(embed({ desc: removed ? `✅ Anniversaire de ${target} retiré.` : `${target} n'avait pas d'anniversaire enregistré.`, color: removed ? 'success' : 'warning' }));
  }
}

module.exports = { data, execute };
