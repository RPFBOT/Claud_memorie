const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { getConfig, saveConfig } = require('../../utils/store');
const { embed } = require('../../utils/helpers');
const { sendPanel } = require('../../modules/tickets/handler');

const data = new SlashCommandBuilder()
  .setName('config')
  .setDescription('⚙️ Configurer le bot')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(s => s.setName('info').setDescription('Voir la configuration actuelle'))
  .addSubcommand(s => s
    .setName('module')
    .setDescription('Activer/désactiver un module')
    .addStringOption(o => o.setName('nom').setDescription('Module').setRequired(true).addChoices(
      { name: '⭐ Leveling',   value: 'leveling'  },
      { name: '🛡️ AutoMod',   value: 'automod'   },
      { name: '👋 Bienvenue', value: 'welcome'   },
      { name: '🎫 Tickets',   value: 'tickets'   },
      { name: '🎉 Giveaway',  value: 'giveaway'  },
      { name: '📊 Sondages',  value: 'polls'     },
      { name: '🛡️ Anti-raid', value: 'antiraid'  },
      { name: '🎵 Musique',   value: 'music'     },
      { name: '🔊 Vocaux temporaires', value: 'tempvoice' },
    ))
    .addBooleanOption(o => o.setName('activer').setDescription('Activer ?').setRequired(true)))
  .addSubcommand(s => s
    .setName('welcome')
    .setDescription('Configurer le module bienvenue')
    .addChannelOption(o => o.setName('salon').setDescription('Salon de bienvenue'))
    .addStringOption(o => o.setName('message').setDescription('Message ({user}, {server}, {count})'))
    .addRoleOption(o => o.setName('autorole').setDescription('Rôle automatique')))
  .addSubcommand(s => s
    .setName('logs')
    .setDescription('Configurer les logs')
    .addChannelOption(o => o.setName('salon').setDescription('Salon de logs').setRequired(true)))
  .addSubcommand(s => s
    .setName('leveling')
    .setDescription('Configurer le leveling')
    .addIntegerOption(o => o.setName('xp').setDescription('XP par message').setMinValue(1).setMaxValue(100))
    .addIntegerOption(o => o.setName('cooldown').setDescription('Cooldown (secondes)').setMinValue(5).setMaxValue(3600))
    .addChannelOption(o => o.setName('salon').setDescription('Salon des annonces de level-up')))
  .addSubcommand(s => s
    .setName('automod')
    .setDescription('Configurer l\'automod')
    .addStringOption(o => o.setName('action').setDescription('Action').addChoices(
      { name: '⚠️ Avertissement', value: 'warn' },
      { name: '🔇 Sourdine',      value: 'mute' },
      { name: '👢 Expulsion',     value: 'kick' },
    ))
    .addIntegerOption(o => o.setName('spam').setDescription('Seuil spam (msg/5s)').setMinValue(3).setMaxValue(20))
    .addStringOption(o => o.setName('motsbannnis').setDescription('Mots interdits (séparés par ,)')))
  .addSubcommand(s => s
    .setName('tickets')
    .setDescription('Envoyer le panel de tickets')
    .addChannelOption(o => o.setName('salon').setDescription('Salon').setRequired(true))
    .addRoleOption(o => o.setName('support').setDescription('Rôle support'))
    .addChannelOption(o => o.setName('logs').setDescription('Salon de logs tickets')));

async function execute(interaction) {
  if (!interaction.guild) return;
  const sub = interaction.options.getSubcommand();
  const cfg = getConfig(interaction.guild.id);

  if (sub === 'info') {
    const mods = Object.entries(cfg.modules).map(([k, v]) => `${v ? '✅' : '❌'} ${k}`).join('\n');
    return interaction.reply({
      embeds: [embed({
        title: `⚙️ Config — ${interaction.guild.name}`,
        fields: [
          { name: '📦 Modules',  value: mods,                                                             inline: true },
          { name: '👋 Welcome',  value: cfg.welcome.channel ? `<#${cfg.welcome.channel}>` : 'Non config', inline: true },
          { name: '📋 Logs',     value: cfg.logs.channel    ? `<#${cfg.logs.channel}>`    : 'Non config', inline: true },
        ],
        color: 'info',
      })],
      ephemeral: true,
    });
  }

  if (sub === 'module') {
    const mod     = interaction.options.getString('nom');
    const enabled = interaction.options.getBoolean('activer');
    cfg.modules[mod] = enabled;
    saveConfig(cfg);
    return interaction.reply({ embeds: [embed({ desc: `${enabled ? '✅' : '❌'} Module **${mod}** ${enabled ? 'activé' : 'désactivé'}.`, color: enabled ? 'success' : 'warning' })], ephemeral: true });
  }

  if (sub === 'welcome') {
    const ch  = interaction.options.getChannel('salon');
    const msg = interaction.options.getString('message');
    const ar  = interaction.options.getRole('autorole');
    if (ch)  cfg.welcome.channel  = ch.id;
    if (msg) cfg.welcome.message  = msg;
    if (ar)  cfg.welcome.autorole = ar.id;
    saveConfig(cfg);
    return interaction.reply({ embeds: [embed({ desc: '✅ Module bienvenue configuré !', color: 'success' })], ephemeral: true });
  }

  if (sub === 'logs') {
    const ch = interaction.options.getChannel('salon', true);
    cfg.logs.channel  = ch.id;
    cfg.logs.enabled  = true;
    saveConfig(cfg);
    return interaction.reply({ embeds: [embed({ desc: `✅ Logs configurés dans ${ch} !`, color: 'success' })], ephemeral: true });
  }

  if (sub === 'leveling') {
    const xp = interaction.options.getInteger('xp');
    const cd = interaction.options.getInteger('cooldown');
    const ch = interaction.options.getChannel('salon');
    if (xp) cfg.leveling.xpPerMessage = xp;
    if (cd) cfg.leveling.cooldown     = cd;
    if (ch) cfg.leveling.levelUpChannel = ch.id;
    saveConfig(cfg);
    return interaction.reply({ embeds: [embed({ desc: '✅ Leveling configuré !', color: 'success' })], ephemeral: true });
  }

  if (sub === 'automod') {
    const action = interaction.options.getString('action');
    const spam   = interaction.options.getInteger('spam');
    const words  = interaction.options.getString('motsbannnis');
    if (action) cfg.automod.action         = action;
    if (spam)   cfg.automod.spamThreshold  = spam;
    if (words)  cfg.automod.bannedWords    = words.split(',').map(w => w.trim()).filter(Boolean);
    saveConfig(cfg);
    return interaction.reply({ embeds: [embed({ desc: '✅ AutoMod configuré !', color: 'success' })], ephemeral: true });
  }

  if (sub === 'tickets') {
    const ch      = interaction.options.getChannel('salon', true);
    const support = interaction.options.getRole('support');
    const logs    = interaction.options.getChannel('logs');
    if (support) cfg.tickets.supportRole = support.id;
    if (logs)    cfg.tickets.logChannel  = logs.id;
    saveConfig(cfg);
    await interaction.deferReply({ ephemeral: true });
    await sendPanel(ch, interaction.guild.id);
    return interaction.editReply({ embeds: [embed({ desc: `✅ Panel tickets envoyé dans ${ch} !`, color: 'success' })] });
  }
}

module.exports = { data, execute };
