const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getGiveaways, saveGiveaway, getConfig } = require('../../utils/store');
const { embed } = require('../../utils/helpers');
const { randomUUID } = require('crypto');

function buildEmbed(g) {
  const endsIn = g.ended ? 'Terminé ✅' : `<t:${Math.floor(g.endsAt / 1000)}:R>`;
  return embed({
    title: `🎉 GIVEAWAY — ${g.prize}`,
    desc: `Clique sur **🎉 Participer** pour tenter ta chance !\n\n**Fin :** ${endsIn}\n**Gagnants :** ${g.winnersCount}\n**Organisé par :** <@${g.hostId}>`,
    color: g.ended ? 'warning' : 0xFFA500,
    fields: [{ name: '👥 Participants', value: String(g.participants.length), inline: true }],
    footer: g.requiredRole ? `Rôle requis` : 'Bonne chance à tous !',
    timestamp: true,
  });
}

async function createGiveaway(channel, guildId, opts) {
  const cfg = getConfig(guildId);
  if (cfg.modules?.giveaway === false) throw new Error('Module giveaway désactivé.');

  const g = {
    id: randomUUID().slice(0, 8),
    guildId, channelId: channel.id, messageId: '',
    prize: opts.prize, winnersCount: opts.winners,
    endsAt: Date.now() + opts.durationMs,
    ended: false, hostId: opts.hostId,
    participants: [], winners: [],
    requiredRole: opts.requiredRole ?? null,
  };

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`giveaway_join_${g.id}`).setLabel('🎉 Participer').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`giveaway_leave_${g.id}`).setLabel('❌ Quitter').setStyle(ButtonStyle.Secondary),
  );

  const msg = await channel.send({ embeds: [buildEmbed(g)], components: [row] });
  g.messageId = msg.id;
  saveGiveaway(guildId, g);
  return g;
}

async function handleGiveawayButton(interaction, client) {
  const cfg = getConfig(interaction.guild.id);
  if (cfg.modules?.giveaway === false) {
    return interaction.reply({ content: '❌ Le module giveaway est désactivé sur ce serveur.', ephemeral: true });
  }

  const parts = interaction.customId.split('_'); // giveaway_join_id or giveaway_leave_id
  const action = parts[1];
  const id     = parts[2];

  const giveaways = getGiveaways(interaction.guild.id);
  const g = giveaways.find(x => x.id === id);

  if (!g || g.ended) return interaction.reply({ content: '❌ Ce giveaway est terminé.', ephemeral: true });

  if (action === 'join') {
    if (g.participants.includes(interaction.user.id))
      return interaction.reply({ content: '⚠️ Tu participes déjà !', ephemeral: true });
    g.participants.push(interaction.user.id);
    saveGiveaway(interaction.guild.id, g);
    await interaction.reply({ content: '✅ Tu participes ! Bonne chance 🍀', ephemeral: true });
  } else if (action === 'leave') {
    g.participants = g.participants.filter(p => p !== interaction.user.id);
    saveGiveaway(interaction.guild.id, g);
    await interaction.reply({ content: '✅ Tu t\'es retiré du giveaway.', ephemeral: true });
  }

  // Update embed count
  try {
    const ch  = interaction.guild.channels.cache.get(g.channelId);
    const msg = await ch?.messages.fetch(g.messageId);
    if (msg) await msg.edit({ embeds: [buildEmbed(g)] });
  } catch {}
}

async function endGiveaway(g, client) {
  g.ended = true;
  const pool = [...g.participants];
  const winners = [];
  for (let i = 0; i < g.winnersCount && pool.length; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    winners.push(...pool.splice(idx, 1));
  }
  g.winners = winners;
  saveGiveaway(g.guildId, g);

  try {
    const guild = client.guilds.cache.get(g.guildId);
    const ch    = guild?.channels.cache.get(g.channelId);
    if (!ch) return;

    const msg = await ch.messages.fetch(g.messageId).catch(() => null);
    if (msg) await msg.edit({ embeds: [buildEmbed(g)], components: [] });

    if (!winners.length) {
      await ch.send({ embeds: [embed({ desc: `🎉 Giveaway **${g.prize}** terminé — Aucun participant.`, color: 'warning' })] });
    } else {
      const mentions = winners.map(w => `<@${w}>`).join(', ');
      await ch.send({
        content: mentions,
        embeds: [embed({
          title: '🎉 Giveaway terminé !',
          desc:  `Félicitations ${mentions} ! Vous avez gagné **${g.prize}** !`,
          color: 'success',
        })],
      });
    }
  } catch {}
}

module.exports = { createGiveaway, handleGiveawayButton, endGiveaway, buildEmbed };
