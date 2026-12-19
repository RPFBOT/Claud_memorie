const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { embed } = require('../../utils/helpers');
const store = require('../../modules/calendar/store');
const handler = require('../../modules/calendar/handler');
const L = require('../../modules/calendar/logic');

const data = new SlashCommandBuilder()
  .setName('calendrier')
  .setDescription('🗓️ Calendrier du serveur (événements et anniversaires)')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .addSubcommand(s => s.setName('salon').setDescription('Salon où afficher le calendrier du mois')
    .addChannelOption(o => o.setName('salon').setDescription('Salon texte').setRequired(true).addChannelTypes(ChannelType.GuildText)))
  .addSubcommand(s => s.setName('alertes').setDescription('Salon où pinguer les anniversaires et événements du jour')
    .addChannelOption(o => o.setName('salon').setDescription('Salon texte').setRequired(true).addChannelTypes(ChannelType.GuildText)))
  .addSubcommand(s => s.setName('ajouter').setDescription('Ajouter un événement')
    .addStringOption(o => o.setName('description').setDescription('Description de l\'événement').setRequired(true))
    .addStringOption(o => o.setName('date').setDescription('Date JJ/MM/AAAA (ex: 25/12/2026)').setRequired(true))
    .addStringOption(o => o.setName('debut').setDescription('Heure de début HH:MM (optionnel)'))
    .addStringOption(o => o.setName('fin').setDescription('Heure de fin HH:MM (optionnel)'))
    .addStringOption(o => o.setName('participants').setDescription('Membres/rôles à pinguer (mentionne-les ici)'))
    .addStringOption(o => o.setName('message').setDescription('Message personnalisé (optionnel)'))
    .addStringOption(o => o.setName('rappel').setDescription('Rappel avant l\'événement, ex: 1j, 3h, 30m (optionnel)')))
  .addSubcommand(s => s.setName('liste').setDescription('Liste des prochains événements'))
  .addSubcommand(s => s.setName('info').setDescription('Voir ce qu\'il y a un jour précis')
    .addStringOption(o => o.setName('date').setDescription('Date JJ/MM (ex: 25/12)').setRequired(true)))
  .addSubcommand(s => s.setName('retirer').setDescription('Retirer un événement')
    .addStringOption(o => o.setName('id').setDescription('ID de l\'événement (voir /calendrier liste)').setRequired(true)));

async function execute(interaction) {
  if (!interaction.guild) return;
  const sub = interaction.options.getSubcommand();
  const reply = (e) => interaction.reply({ embeds: [e], ephemeral: true });

  if (sub === 'salon') {
    const salon = interaction.options.getChannel('salon', true);
    store.setChannels(interaction.guild.id, { calendarChannel: salon.id, calendarMessageId: null });
    await handler.postOrUpdateCalendar(interaction.guild);
    return reply(embed({ desc: `✅ Calendrier affiché dans ${salon}.`, color: 'success' }));
  }

  if (sub === 'alertes') {
    const salon = interaction.options.getChannel('salon', true);
    store.setChannels(interaction.guild.id, { alertChannel: salon.id });
    return reply(embed({ desc: `✅ Les anniversaires et événements seront annoncés dans ${salon}.`, color: 'success' }));
  }

  if (sub === 'ajouter') {
    const description = interaction.options.getString('description', true);
    const dateStr = interaction.options.getString('date', true);
    const debutStr = interaction.options.getString('debut');
    const finStr = interaction.options.getString('fin');
    const participantsStr = interaction.options.getString('participants') || '';
    const message = interaction.options.getString('message') || '';
    const rappelStr = interaction.options.getString('rappel');

    let day, month, year, timeStart, timeEnd, reminderMs;
    try {
      ({ day, month, year } = L.parseFullDate(dateStr));
      timeStart = L.parseTime(debutStr);
      timeEnd = L.parseTime(finStr);
      reminderMs = L.parseReminder(rappelStr);
    } catch (err) {
      return reply(embed({ desc: `❌ ${err.message}`, color: 'error' }));
    }

    const dateISO = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const eventDate = new Date(year, month - 1, day, timeStart?.hour ?? 23, timeStart?.minute ?? 59);
    if (eventDate < new Date()) {
      return reply(embed({ desc: '❌ Cette date est déjà passée.', color: 'error' }));
    }

    const { userIds, roleIds } = handler.parseParticipants(participantsStr);
    const event = store.addEvent(interaction.guild.id, {
      guildId: interaction.guild.id, createdBy: interaction.user.id,
      pingUserIds: userIds, pingRoleIds: roleIds,
      date: dateISO, timeStart, timeEnd, description, message, reminderMs,
    });

    await handler.postOrUpdateCalendar(interaction.guild);

    const lines = [
      `📅 **${L.formatFullDate({ day, month, year })}**${timeStart ? ` à ${debutStr}` : ''}${timeEnd ? ` → ${finStr}` : ''}`,
      (userIds.length || roleIds.length) ? `📣 Participants : ${handler.mentionsFor(event)}` : null,
      reminderMs ? `⏰ Rappel : ${rappelStr} avant` : null,
      `🆔 \`${event.id}\` (pour le retirer avec \`/calendrier retirer\`)`,
    ].filter(Boolean).join('\n');
    return reply(embed({ title: `✅ Événement ajouté : ${description}`, desc: lines, color: 'success' }));
  }

  if (sub === 'liste') {
    const list = store.listEvents(interaction.guild.id).sort((a, b) => L.eventDateTime(a) - L.eventDateTime(b));
    if (!list.length) return reply(embed({ desc: 'Aucun événement à venir.', color: 'warning' }));
    const lines = list.slice(0, 20).map(e => {
      const dt = L.eventDateTime(e);
      const time = e.timeStart ? ` ${String(e.timeStart.hour).padStart(2, '0')}:${String(e.timeStart.minute).padStart(2, '0')}` : '';
      return `📌 **${e.description}** — ${dt.toLocaleDateString('fr-FR')}${time} · \`${e.id}\``;
    }).join('\n');
    return reply(embed({ title: '🗓️ Prochains événements', desc: lines, color: 'info' }));
  }

  if (sub === 'info') {
    let day, month;
    try {
      ({ day, month } = L.parseDayMonth(interaction.options.getString('date', true)));
    } catch (err) {
      return reply(embed({ desc: `❌ ${err.message}`, color: 'error' }));
    }
    const year = new Date().getFullYear();
    const cfg = store.getGuild(interaction.guild.id);
    const found = L.entriesForDate({ day, month, year }, cfg);
    if (!found.length) {
      return reply(embed({ desc: `Rien de prévu le **${L.formatDayMonth({ day, month })}**.`, color: 'warning' }));
    }
    const lines = found.map(e => e.type === 'birthday'
      ? `🔴 Anniversaire de <@${e.userId}>${e.message ? ` — ${e.message}` : ''}`
      : `🔵 **${e.description}**${e.timeStart ? ` à ${String(e.timeStart.hour).padStart(2,'0')}:${String(e.timeStart.minute).padStart(2,'0')}` : ''}${e.message ? `\n${e.message}` : ''}`
    ).join('\n');
    return reply(embed({ title: `🗓️ ${L.formatDayMonth({ day, month })}`, desc: lines, color: 'info' }));
  }

  if (sub === 'retirer') {
    const id = interaction.options.getString('id', true);
    const removed = store.removeEvent(interaction.guild.id, id);
    if (removed) await handler.postOrUpdateCalendar(interaction.guild);
    return reply(embed({ desc: removed ? '✅ Événement retiré.' : '❌ Événement introuvable (vérifie l\'ID avec `/calendrier liste`).', color: removed ? 'success' : 'error' }));
  }
}

module.exports = { data, execute };
