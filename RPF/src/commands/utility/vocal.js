const { SlashCommandBuilder, ChannelType, PermissionFlagsBits } = require('discord.js');
const { embed } = require('../../utils/helpers');
const store = require('../../modules/tempvoice/store');
const { canManage } = require('../../utils/permissions');
const { ownedChannel } = require('../../modules/tempvoice/handler');

const data = new SlashCommandBuilder()
  .setName('vocal')
  .setDescription('🔊 Ton vocal temporaire et les réglages du module')
  .setDMPermission(false)
  .addSubcommand(s => s.setName('nom').setDescription('Renommer ton vocal')
    .addStringOption(o => o.setName('nom').setDescription('Nouveau nom').setRequired(true).setMaxLength(100)))
  .addSubcommand(s => s.setName('limite').setDescription('Limiter le nombre de places')
    .addIntegerOption(o => o.setName('places').setDescription('0 = illimité').setRequired(true).setMinValue(0).setMaxValue(99)))
  .addSubcommand(s => s.setName('verrouiller').setDescription('Empêcher de nouvelles personnes de rejoindre'))
  .addSubcommand(s => s.setName('deverrouiller').setDescription('Autoriser de nouveau à rejoindre'))
  .addSubcommandGroup(g => g.setName('config').setDescription('[Admin] Réglages des vocaux temporaires')
    .addSubcommand(s => s.setName('statut').setDescription('Voir les réglages'))
    .addSubcommand(s => s.setName('activer').setDescription('Activer ou désactiver')
      .addBooleanOption(o => o.setName('actif').setDescription('Activer ?').setRequired(true)))
    .addSubcommand(s => s.setName('hub').setDescription('Salon vocal à rejoindre pour créer son vocal')
      .addChannelOption(o => o.setName('salon').setDescription('Salon vocal « hub »').setRequired(true).addChannelTypes(ChannelType.GuildVoice)))
    .addSubcommand(s => s.setName('categorie').setDescription('Catégorie où créer les vocaux (vide = celle du hub)')
      .addChannelOption(o => o.setName('categorie').setDescription('Catégorie').addChannelTypes(ChannelType.GuildCategory)))
    .addSubcommand(s => s.setName('modele').setDescription('Nom des vocaux : {user} = pseudo du membre')
      .addStringOption(o => o.setName('texte').setDescription('Ex. : Vocal de {user}').setRequired(true).setMaxLength(80)))
    .addSubcommand(s => s.setName('limitedefaut').setDescription('Places par défaut des nouveaux vocaux')
      .addIntegerOption(o => o.setName('places').setDescription('0 = illimité').setRequired(true).setMinValue(0).setMaxValue(99))));

async function execute(interaction) {
  const g = interaction.guild;
  const group = interaction.options.getSubcommandGroup(false);
  const sub = interaction.options.getSubcommand();
  const say = (content) => interaction.reply({ content, ephemeral: true, allowedMentions: { parse: [] } });

  if (group === 'config') {
    if (!canManage(interaction)) return say('Réservé aux membres avec « Gérer le serveur » ou autorisés dans le panel.');
    const o = interaction.options;
    if (sub === 'activer') store.update(g.id, { enabled: o.getBoolean('actif') });
    if (sub === 'hub') store.update(g.id, { hubChannelId: o.getChannel('salon').id });
    if (sub === 'categorie') store.update(g.id, { categoryId: o.getChannel('categorie')?.id || null });
    if (sub === 'modele') store.update(g.id, { nameTemplate: o.getString('texte') });
    if (sub === 'limitedefaut') store.update(g.id, { userLimit: o.getInteger('places') });
    const c = store.get(g.id);
    return interaction.reply({ ephemeral: true, embeds: [embed({ title: 'Vocaux temporaires', color: c.enabled ? 'success' : 'warning', fields: [
      { name: 'État', value: c.enabled ? 'Activé' : 'Désactivé', inline: true },
      { name: 'Salon hub', value: c.hubChannelId ? `<#${c.hubChannelId}>` : 'non défini', inline: true },
      { name: 'Catégorie', value: c.categoryId ? `<#${c.categoryId}>` : 'celle du hub', inline: true },
      { name: 'Nom', value: c.nameTemplate, inline: true },
      { name: 'Places par défaut', value: c.userLimit ? String(c.userLimit) : 'illimité', inline: true },
      { name: 'Vocaux actifs', value: String(Object.keys(c.temp || {}).length), inline: true },
    ] })] });
  }

  const own = ownedChannel(g, interaction.member);
  if (own.error) return say(own.error);
  const ch = own.channel;
  try {
    if (sub === 'nom') { const n = store.cleanName(interaction.options.getString('nom')); await ch.setName(n); return say(`Vocal renommé : ${n}`); }
    if (sub === 'limite') { const n = interaction.options.getInteger('places'); await ch.setUserLimit(n); return say(n ? `Limite : ${n} places.` : 'Plus de limite.'); }
    if (sub === 'verrouiller') { await ch.permissionOverwrites.edit(g.roles.everyone, { Connect: false }); return say('Vocal verrouillé : les personnes déjà dedans restent.'); }
    if (sub === 'deverrouiller') { await ch.permissionOverwrites.edit(g.roles.everyone, { Connect: null }); return say('Vocal déverrouillé.'); }
  } catch (e) { return say('Je n\'ai pas pu modifier ce vocal (droit « Gérer les salons » manquant ?).'); }
}

module.exports = { data, execute };
