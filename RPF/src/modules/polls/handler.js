const { ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits } = require('discord.js');
const { getPolls, savePoll, getConfig } = require('../../utils/store');
const { embed, log } = require('../../utils/helpers');
const { randomUUID } = require('crypto');

const EMOJIS = ['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣','8️⃣','9️⃣','🔟'];

function buildPollEmbed(p) {
  const total = Object.keys(p.votes).length;
  const lines = p.options.map((opt, i) => {
    const count = Object.values(p.votes).filter(v => v === String(i)).length;
    const pct   = total ? Math.round(count / total * 100) : 0;
    const bar   = '█'.repeat(Math.round(pct / 10)) + '░'.repeat(10 - Math.round(pct / 10));
    return `**${EMOJIS[i]} ${opt}**\n\`${bar}\` ${pct}% (${count})`;
  });
  return embed({
    title: `📊 ${p.question}`,
    desc:  lines.join('\n\n'),
    color: p.ended ? 'warning' : 'info',
    fields: [{ name: 'Total', value: `${total} vote${total !== 1 ? 's' : ''}`, inline: true }],
    footer: p.ended ? 'Sondage terminé' : p.anonymous ? 'Vote anonyme' : 'Vote public',
    timestamp: true,
  });
}

function buildRows(p) {
  const rows = [];
  for (let i = 0; i < p.options.length; i += 5) {
    const row = new ActionRowBuilder();
    for (let j = i; j < Math.min(i + 5, p.options.length); j++) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`poll_vote_${p.id}_${j}`)
          .setLabel(`${EMOJIS[j]} ${p.options[j].slice(0, 20)}`)
          .setStyle(ButtonStyle.Primary)
      );
    }
    rows.push(row);
  }
  rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`poll_close_${p.id}`).setLabel('🔒 Fermer').setStyle(ButtonStyle.Danger)
  ));
  return rows;
}

async function createPoll(channel, guildId, question, options, durationMs, anonymous = false) {
  const cfg = getConfig(guildId);
  if (cfg.modules?.polls === false) throw new Error('Module polls désactivé.');

  const p = {
    id: randomUUID().slice(0, 8),
    guildId, channelId: channel.id, messageId: '',
    question, options, votes: {},
    endsAt: durationMs ? Date.now() + durationMs : null,
    ended: false, anonymous,
  };

  const msg = await channel.send({ embeds: [buildPollEmbed(p)], components: buildRows(p) });
  p.messageId = msg.id;
  savePoll(guildId, p);
  return p;
}

async function closePoll(guild, pollId) {
  const polls = getPolls(guild.id);
  const p = polls.find(x => x.id === pollId);
  if (!p) throw new Error('Sondage introuvable.');
  if (p.ended) throw new Error('Ce sondage est déjà terminé.');

  p.ended = true;
  savePoll(guild.id, p);

  const channel = guild.channels.cache.get(p.channelId) ?? await guild.channels.fetch(p.channelId).catch(() => null);
  const msg = channel ? await channel.messages.fetch(p.messageId).catch(() => null) : null;
  if (msg) {
    const disabledRows = msg.components.map(row => {
      const r = new ActionRowBuilder();
      row.components.forEach(c => r.addComponents(ButtonBuilder.from(c).setDisabled(true)));
      return r;
    });
    await msg.edit({ embeds: [buildPollEmbed(p)], components: disabledRows }).catch(() => {});
  }

  const counts = p.options.map((opt, i) => ({
    opt, count: Object.values(p.votes).filter(v => v === String(i)).length,
    voters: Object.entries(p.votes).filter(([, v]) => v === String(i)).map(([userId]) => userId),
  }));
  const max = Math.max(0, ...counts.map(c => c.count));
  const winners = max > 0 ? counts.filter(c => c.count === max).map(c => c.opt) : [];

  const lines = counts.map(c => p.anonymous
    ? `**${c.opt}** — ${c.count} vote${c.count !== 1 ? 's' : ''}`
    : `**${c.opt}** — ${c.count} vote${c.count !== 1 ? 's' : ''}${c.voters.length ? ` : ${c.voters.map(id => `<@${id}>`).join(', ')}` : ''}`
  );
  await log(guild, 'poll', embed({
    title: `🔒 Sondage fermé : ${p.question}`,
    desc: lines.join('\n'),
    color: 'warning',
    footer: p.anonymous ? 'Sondage anonyme — détail des votants non journalisé' : `${Object.keys(p.votes).length} vote(s) au total`,
    timestamp: true,
  }));

  return { poll: p, winners, total: Object.keys(p.votes).length };
}

async function handlePollButton(interaction, client) {
  const cfg = getConfig(interaction.guild.id);
  if (cfg.modules?.polls === false) {
    return interaction.reply({ content: '❌ Le module sondages est désactivé sur ce serveur.', ephemeral: true });
  }

  const parts = interaction.customId.split('_');
  const action = parts[1];
  const id = parts[2];

  if (action === 'close') {
    if (!interaction.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
      return interaction.reply({ content: '❌ Réservé au staff (permission "Gérer les messages").', ephemeral: true });
    }
    try {
      const { winners, total } = await closePoll(interaction.guild, id);
      const resultText = winners.length === 0
        ? 'Aucun vote enregistré.'
        : winners.length === 1
          ? `🏆 **${winners[0]}** l'emporte avec le plus de voix.`
          : `🤝 Égalité entre : **${winners.join('**, **')}**.`;
      return interaction.reply({ embeds: [embed({ desc: `🔒 Sondage fermé — ${total} vote${total !== 1 ? 's' : ''}.\n${resultText}`, color: 'success' })] });
    } catch (err) {
      return interaction.reply({ content: `❌ ${err.message}`, ephemeral: true });
    }
  }

  const optIdx = parts[3];
  const polls = getPolls(interaction.guild.id);
  const p = polls.find(x => x.id === id);

  if (!p || p.ended) return interaction.reply({ content: '❌ Ce sondage est terminé.', ephemeral: true });

  const prev = p.votes[interaction.user.id];
  p.votes[interaction.user.id] = optIdx;
  savePoll(interaction.guild.id, p);

  const changed = prev !== undefined && prev !== optIdx;
  await interaction.reply({
    content: changed
      ? `✅ Vote modifié pour **${p.options[parseInt(optIdx)]}**`
      : `✅ Vote enregistré : **${p.options[parseInt(optIdx)]}**`,
    ephemeral: true,
  });

  try { await interaction.message.edit({ embeds: [buildPollEmbed(p)] }); } catch {}
}

module.exports = { createPoll, handlePollButton, closePoll, buildPollEmbed };
