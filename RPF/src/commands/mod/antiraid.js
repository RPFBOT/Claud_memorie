const { SlashCommandBuilder, ChannelType } = require('discord.js');
const { embed } = require('../../utils/helpers');
const store = require('../../modules/antiraid/store');
const detector = require('../../modules/antiraid/detector');
const { canManage } = require('../../utils/permissions');

const ACTIONS = [
  { name: 'Alerte seulement', value: 'alert' },
  { name: 'Mise en sourdine', value: 'timeout' },
  { name: 'Expulsion', value: 'kick' },
  { name: 'Bannissement', value: 'ban' },
];

const data = new SlashCommandBuilder()
  .setName('antiraid')
  .setDescription('🛡️ Protection contre les vagues d\'arrivées (raids)')
  .setDMPermission(false)
  .addSubcommand(s => s.setName('statut').setDescription('Voir les réglages et les derniers incidents'))
  .addSubcommand(s => s.setName('activer').setDescription('Activer ou désactiver l\'anti-raid')
    .addBooleanOption(o => o.setName('actif').setDescription('Activer ?').setRequired(true)))
  .addSubcommand(s => s.setName('reglages').setDescription('Seuil, fenêtre, âge des comptes et réaction')
    .addIntegerOption(o => o.setName('arrivees').setDescription('Nombre d\'arrivées qui déclenche l\'alerte (2 à 50)').setMinValue(2).setMaxValue(50))
    .addIntegerOption(o => o.setName('secondes').setDescription('Fenêtre en secondes (2 à 300)').setMinValue(2).setMaxValue(300))
    .addIntegerOption(o => o.setName('age_compte').setDescription('Signaler les comptes plus récents que X jours (0 = non)').setMinValue(0).setMaxValue(365))
    .addStringOption(o => o.setName('action').setDescription('Réaction pendant un raid').addChoices(...ACTIONS))
    .addIntegerOption(o => o.setName('minutes').setDescription('Durée de la sourdine en minutes').setMinValue(1).setMaxValue(40320)))
  .addSubcommand(s => s.setName('logs').setDescription('Choisir où envoyer les logs anti-raid')
    .addChannelOption(o => o.setName('salon').setDescription('Salon des logs (vide = salon de logs général)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addRoleOption(o => o.setName('role').setDescription('Rôle à mentionner lors d\'un raid (inchangé si vide)')))
  .addSubcommand(s => s.setName('test').setDescription('Envoyer un message de test dans le salon des logs'));

async function execute(interaction) {
  if (!canManage(interaction)) return interaction.reply({ content: 'Réservé aux membres avec « Gérer le serveur » ou autorisés dans le panel.', ephemeral: true });
  const sub = interaction.options.getSubcommand();
  const g = interaction.guild;

  if (sub === 'activer') {
    store.update(g.id, { enabled: interaction.options.getBoolean('actif') });
    const on = store.get(g.id).enabled;
    return interaction.reply({ embeds: [embed({ title: 'Anti-raid', desc: on ? 'Activé.' : 'Désactivé.', color: on ? 'success' : 'warning' })], ephemeral: true });
  }

  if (sub === 'reglages') {
    const o = interaction.options;
    const patch = {};
    if (o.getInteger('arrivees') !== null) patch.joinCount = o.getInteger('arrivees');
    if (o.getInteger('secondes') !== null) patch.windowSec = o.getInteger('secondes');
    if (o.getInteger('age_compte') !== null) patch.minAccountAgeDays = o.getInteger('age_compte');
    if (o.getString('action')) patch.action = o.getString('action');
    if (o.getInteger('minutes') !== null) patch.timeoutMinutes = o.getInteger('minutes');
    if (!Object.keys(patch).length) return interaction.reply({ content: 'Indique au moins un réglage à changer.', ephemeral: true });
    store.update(g.id, patch);
  }

  if (sub === 'logs') {
    const ch = interaction.options.getChannel('salon');
    const role = interaction.options.getRole('role');
    store.update(g.id, { logChannelId: ch ? ch.id : null, ...(role ? { pingRoleId: role.id } : {}) });
  }

  if (sub === 'test') {
    await interaction.deferReply({ ephemeral: true });
    const ok = await detector.sendTest(g);
    return interaction.editReply(ok ? 'Message de test envoyé.' : 'Impossible d\'envoyer : aucun salon de logs valide, ou le bot n\'a pas le droit d\'écrire dedans.');
  }

  const c = store.get(g.id);
  const logTarget = c.logChannelId ? `<#${c.logChannelId}>` : 'salon de logs général du serveur';
  const last = (c.incidents || []).slice(0, 3).map(i => `<t:${Math.floor(i.ts / 1000)}:R> · ${i.kind === 'young' ? 'compte récent' : `${i.count} arrivées`}`).join('\n') || 'Aucun incident enregistré.';
  return interaction.reply({
    embeds: [embed({
      title: 'Anti-raid',
      color: c.enabled ? 'success' : 'warning',
      fields: [
        { name: 'État', value: c.enabled ? 'Activé' : 'Désactivé', inline: true },
        { name: 'Seuil', value: `${c.joinCount} arrivées en ${c.windowSec} s`, inline: true },
        { name: 'Réaction', value: `${ACTIONS.find(a => a.value === c.action).name}${c.action === 'timeout' ? ` (${c.timeoutMinutes} min)` : ''}`, inline: true },
        { name: 'Comptes récents', value: c.minAccountAgeDays ? `signalés sous ${c.minAccountAgeDays} jour(s)` : 'non surveillés', inline: true },
        { name: 'Logs', value: logTarget, inline: true },
        { name: 'Rôle mentionné', value: c.pingRoleId ? `<@&${c.pingRoleId}>` : 'aucun', inline: true },
        { name: 'Derniers incidents', value: last },
      ],
    })],
    ephemeral: true,
  });
}

module.exports = { data, execute };
