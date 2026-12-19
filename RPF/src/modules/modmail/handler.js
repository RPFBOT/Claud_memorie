const {
  ChannelType, PermissionFlagsBits,
  ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle,
} = require('discord.js');
const ms = require('ms');
const { embed } = require('../../utils/helpers');
const { getConfig } = require('../../utils/store');
const {
  getGuildConfig, getAllGuildConfigs,
  getTicketByUser, getTicketByChannel, saveTicket,
} = require('./store');

// userId -> { content, attachments } — message en attente pendant le choix du serveur
const pendingMessages = new Map();
// channelId -> { timeout, staffId, staffTag } — fermetures programmées via !x <durée>
const scheduledCloses = new Map();

async function createTicketChannel(guild, cfg, user) {
  const overwrites = [
    { id: guild.roles.everyone, deny: [PermissionFlagsBits.ViewChannel] },
  ];
  if (cfg.supportRoleId) {
    overwrites.push({
      id: cfg.supportRoleId,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages],
    });
  }
  return guild.channels.create({
    name: `${user.username}`.slice(0, 90).toLowerCase(),
    type: ChannelType.GuildText,
    parent: cfg.categoryId || undefined,
    permissionOverwrites: overwrites,
    topic: `Ticket MP — ${user.tag} (${user.id})`,
  });
}

async function openTicket(guild, guildId, cfg, user) {
  const channel = await createTicketChannel(guild, cfg, user);
  saveTicket({ guildId, channelId: channel.id, userId: user.id, status: 'open', openedAt: Date.now() });

  const member = guild.members.cache.get(user.id) ?? await guild.members.fetch(user.id).catch(() => null);
  const roles = member
    ? (member.roles.cache.filter(r => r.id !== guild.id).map(r => r.name).join(', ') || 'Aucun')
    : 'Inconnu';

  const closeRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('modmail_close').setLabel('Fermer le ticket').setEmoji('🔒').setStyle(ButtonStyle.Danger),
  );

  await channel.send({
    embeds: [embed({
      title: '📬 Nouveau ticket',
      desc: `**${user.tag}** (\`${user.id}\`)`,
      color: 'info',
      fields: [
        { name: 'Compte créé', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true },
        { name: 'A rejoint', value: member ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : 'Inconnu', inline: true },
        { name: 'Rôles', value: roles, inline: false },
      ],
      footer: '!mv <catégorie>  ·  !r <texte>  ·  !! <preset>  ·  !rename <nom>  ·  !close / !x  ·  !x <durée>',
      timestamp: true,
    })],
    components: [closeRow],
  }).catch(() => {});

  return channel;
}

async function forwardToChannel(channel, message) {
  await channel.send({
    embeds: [embed({
      desc: `**${message.author.tag} :**\n${message.content || '*(pièce jointe ou message vide)*'}`,
      color: 'info',
    })],
    files: [...message.attachments.values()],
  }).catch(() => {});
}

function cancelScheduledClose(channelId) {
  const sched = scheduledCloses.get(channelId);
  if (sched) {
    clearTimeout(sched.timeout);
    scheduledCloses.delete(channelId);
  }
  return sched || null;
}

async function closeTicketNow(channel, ticket, client, closedBy) {
  cancelScheduledClose(channel.id);
  ticket.status = 'closed';
  ticket.closedAt = Date.now();
  saveTicket(ticket);

  const user = await client.users.fetch(ticket.userId).catch(() => null);
  if (user) {
    await user.send({ content: '🔒 Ton ticket a été fermé. Merci de nous avoir contactés !' }).catch(() => {});
  }

  // Log dans le salon "logs tickets" configuré sur le dashboard (cfg.tickets.logChannel)
  try {
    const cfg = getConfig(channel.guild.id);
    const logChannelId = cfg.tickets?.logChannel;
    if (logChannelId) {
      const logCh = channel.guild.channels.cache.get(logChannelId);
      if (logCh) {
        const duration = ticket.openedAt ? msToHuman(Date.now() - ticket.openedAt) : 'Inconnue';
        await logCh.send({
          embeds: [embed({
            title: '🔒 Ticket DM fermé',
            color: 'warning',
            fields: [
              { name: 'Utilisateur', value: user ? user.tag : ticket.userId, inline: true },
              { name: 'Fermé par',   value: closedBy ? `<@${closedBy}>` : 'Automatique', inline: true },
              { name: 'Durée',       value: duration, inline: true },
            ],
            timestamp: true,
          })],
        }).catch(() => {});
      }
    }
  } catch {}

  await channel.send('🔒 Ticket fermé, suppression du salon ...').catch(() => {});
  setTimeout(() => channel.delete().catch(() => {}), 5000);
}

function msToHuman(ms) {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

// ── Message reçu en DM du bot ──────────────────────────────────────────────
async function handleDM(message, client) {
  const existing = getTicketByUser(message.author.id);
  if (existing) {
    const guild = client.guilds.cache.get(existing.guildId);
    const channel = guild?.channels.cache.get(existing.channelId)
      ?? await guild?.channels.fetch(existing.channelId).catch(() => null);

    if (channel) {
      // L'utilisateur répond -> annule une éventuelle fermeture programmée
      const cancelled = cancelScheduledClose(channel.id);
      if (cancelled) {
        await channel.send(`⏳ Fermeture annulée — <@${cancelled.staffId}>, l'utilisateur vient de répondre.`).catch(() => {});
      }
      return forwardToChannel(channel, message);
    }

    const cfg = getGuildConfig(existing.guildId);
    if (guild && cfg?.categoryId) {
      const newChannel = await openTicket(guild, existing.guildId, cfg, message.author);
      return forwardToChannel(newChannel, message);
    }
  }

  const eligible = [];
  for (const [guildId, cfg] of Object.entries(getAllGuildConfigs())) {
    if (!cfg.categoryId) continue;
    const guild = client.guilds.cache.get(guildId);
    if (!guild) continue;
    const member = guild.members.cache.get(message.author.id)
      ?? await guild.members.fetch(message.author.id).catch(() => null);
    if (member) eligible.push({ guildId, guild, cfg });
  }

  if (!eligible.length) {
    await message.channel.send({
      embeds: [embed({ desc: '❌ Aucun serveur commun ne propose de support par MP pour le moment.', color: 'error' })],
    }).catch(() => {});
    return;
  }

  if (eligible.length === 1) {
    const { guildId, guild, cfg } = eligible[0];
    const channel = await openTicket(guild, guildId, cfg, message.author);
    await message.channel.send({ content: `Bonjour, ton message a été transféré au staff ⏳` }).catch(() => {});
    return forwardToChannel(channel, message);
  }

  pendingMessages.set(message.author.id, {
    content: message.content,
    attachments: [...message.attachments.values()],
  });

  const menu = new StringSelectMenuBuilder()
    .setCustomId('modmail_select_guild')
    .setPlaceholder('Choisis un serveur')
    .addOptions(eligible.slice(0, 25).map(e => ({ label: e.guild.name.slice(0, 100), value: e.guildId })));

  await message.channel.send({
    embeds: [embed({ desc: 'Tu es sur plusieurs serveurs avec support par MP. Sur lequel veux-tu contacter le staff ?', color: 'info' })],
    components: [new ActionRowBuilder().addComponents(menu)],
  }).catch(() => {});
}

// ── Sélection du serveur (menu déroulant envoyé en DM) ──────────────────────
async function handleModmailSelect(interaction, client) {
  const guildId = interaction.values[0];
  const cfg = getGuildConfig(guildId);
  const guild = client.guilds.cache.get(guildId);
  if (!cfg || !guild) {
    return interaction.update({ content: '❌ Ce serveur n\'est plus disponible.', embeds: [], components: [] }).catch(() => {});
  }

  const channel = await openTicket(guild, guildId, cfg, interaction.user);
  const pending = pendingMessages.get(interaction.user.id);
  pendingMessages.delete(interaction.user.id);

  if (pending) {
    await channel.send({
      embeds: [embed({ desc: `**${interaction.user.tag} :**\n${pending.content || '*(vide)*'}`, color: 'info' })],
    }).catch(() => {});
  }

  await interaction.update({
    content: `Bonjour, ton message a été transféré au staff ⏳`,
    embeds: [], components: [],
  }).catch(() => {});
}

// ── Bouton "Fermer le ticket" ────────────────────────────────────────────────
async function handleModmailButton(interaction, client) {
  if (interaction.customId !== 'modmail_close') return;
  const ticket = getTicketByChannel(interaction.channel.id);
  if (!ticket) return interaction.reply({ content: '❌ Ticket introuvable.', ephemeral: true });

  await interaction.deferUpdate().catch(() => {});
  await closeTicketNow(interaction.channel, ticket, client, interaction.user.id);
}

// ── Message dans un salon de ticket (commandes staff) ──────────────────────
async function handleTicketMessage(message, client) {
  const ticket = getTicketByChannel(message.channel.id);
  if (!ticket) return false;
  if (ticket.status !== 'open') return true;
  if (!message.content.startsWith('!')) return true; // chat normal du staff, non transmis

  const [rawCmd, ...rest] = message.content.slice(1).split(' ');
  const cmd = rawCmd.toLowerCase();
  const arg = rest.join(' ').trim();
  const cfg = getGuildConfig(ticket.guildId) || { presets: [] };

  if (cmd === 'mv') {
    if (!arg) return message.reply('❌ Précise un nom (ou début de nom) de catégorie.');
    const target = message.guild.channels.cache.find(c =>
      c.type === ChannelType.GuildCategory && c.name.toLowerCase().startsWith(arg.toLowerCase())
    );
    if (!target) return message.reply('❌ Catégorie introuvable.');
    await message.channel.setParent(target.id, { lockPermissions: false }).catch(() => {});
    await message.channel.send(`📁 Déplacé vers **${target.name}**.`);
    return true;
  }

  if (cmd === 'rename') {
    if (!arg) return message.reply('❌ Précise le nouveau nom du salon.');
    const newName = arg.toLowerCase().replace(/\s+/g, '-').slice(0, 90);
    await message.channel.setName(newName).catch(() => {});
    await message.channel.send(`🏷️ Salon renommé en **${newName}**.`);
    return true;
  }

  if (cmd === 'r' || cmd === '!') {
    let text = arg;
    if (cmd === '!') {
      const preset = cfg.presets.find(p => p.name.toLowerCase().startsWith(arg.toLowerCase()));
      if (!preset) return message.reply('❌ Preset introuvable.');
      text = preset.text;
    }
    if (!text) return message.reply('❌ Texte manquant.');

    const user = await client.users.fetch(ticket.userId).catch(() => null);
    if (!user) return message.reply('❌ Utilisateur introuvable (a peut-être quitté tous les serveurs communs).');

    const roleName = message.member.roles.highest?.name ?? 'Staff';
    // Réponse envoyée à l'utilisateur : texte simple, format "[Rôle] Nom: message"
    await user.send({ content: `**[${roleName}] ${message.member.displayName} :** ${text}` }).catch(() => {});

    // Côté staff on garde l'embed de confirmation
    await message.channel.send({
      embeds: [embed({ desc: `**${message.member.displayName}** (${roleName}) :\n\n ${text}`, color: 'success' })],
    });
    return true;
  }

  // !close ou !x (sans argument) -> fermeture immédiate
  if (cmd === 'close' || (cmd === 'x' && !arg)) {
    await closeTicketNow(message.channel, ticket, client, message.author.id);
    return true;
  }

  // !x <durée> -> fermeture programmée, annulée si l'utilisateur répond avant
  if (cmd === 'x' && arg) {
    const duration = ms(arg);
    if (!duration) return message.reply('❌ Durée invalide (ex: 10m, 1h).');

    cancelScheduledClose(message.channel.id);

    const timeout = setTimeout(async () => {
      scheduledCloses.delete(message.channel.id);
      await closeTicketNow(message.channel, ticket, client, message.author.id);
    }, duration);

    scheduledCloses.set(message.channel.id, {
      timeout, staffId: message.author.id, staffTag: message.member.displayName,
    });

    await message.channel.send(`⏳ Fermeture programmée dans **${arg}** — annulée automatiquement si l'utilisateur répond avant.`);
    return true;
  }

  return true;
}

module.exports = { handleDM, handleTicketMessage, handleModmailSelect, handleModmailButton };
