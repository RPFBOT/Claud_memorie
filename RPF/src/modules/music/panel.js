// Message de statut musique dans un salon choisi : vocal, titre, temps écoulé, boutons.
const store = require('./store');
const { embed } = require('../../utils/helpers');

const fmt = sec => { if (sec == null) return 'direct'; const m = Math.floor(sec / 60), s = Math.floor(sec % 60); return `${m}:${String(s).padStart(2, '0')}`; };
const LOOPS = { off: 'désactivée', track: 'titre', queue: 'file' };

function bar(elapsed, total, size = 14) {
  if (!total) return '▬'.repeat(size);
  const pos = Math.min(size - 1, Math.floor((Math.min(elapsed, total) / total) * size));
  return '▬'.repeat(pos) + '🔘' + '▬'.repeat(size - 1 - pos);
}

function render(guild, session) {
  const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
  const cur = session && session.current;
  if (!cur) {
    return { embeds: [embed({ title: 'Musique', desc: 'Rien en lecture. Lance `/music play` depuis un salon vocal.', color: 'info' })], components: [], allowedMentions: { parse: [] } };
  }
  const st = session.state();
  const clean = t => String(t || '').replace(/[\[\]()`*_~|>]/g, '').slice(0, 120);
  const elapsed = st.elapsed;
  const fields = [
    { name: 'Salon vocal', value: st.voiceChannelId ? `<#${st.voiceChannelId}>` : 'inconnu', inline: true },
    { name: 'Volume', value: `${st.volume} %`, inline: true },
    { name: 'Boucle', value: LOOPS[st.loop] || st.loop, inline: true },
    { name: 'File d\'attente', value: st.queueLength ? `${st.queueLength} titre${st.queueLength > 1 ? 's' : ''}` : 'vide', inline: true },
  ];
  if (cur.requestedBy) fields.push({ name: 'Demandé par', value: clean(cur.requestedBy), inline: true });
  const next = session.queue[0];
  if (next) fields.push({ name: 'Ensuite', value: clean(next.title), inline: false });
  const e = embed({
    title: st.paused ? 'En pause' : 'En lecture',
    desc: `**${clean(cur.title)}**${cur.author ? `\n${clean(cur.author)}` : ''}\n\n${bar(elapsed, cur.duration)}\n\`${fmt(elapsed)} / ${cur.duration ? fmt(cur.duration) : 'direct'}\``,
    fields, color: st.paused ? 'warning' : 'success',
  });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('music_prev').setEmoji('⏮️').setLabel('Précédent').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('music_toggle').setEmoji(st.paused ? '▶️' : '⏸️').setLabel(st.paused ? 'Lecture' : 'Pause').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('music_next').setEmoji('⏭️').setLabel('Suivant').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('music_stop').setEmoji('⏹️').setLabel('Stop').setStyle(ButtonStyle.Danger),
  );
  return { embeds: [e], components: [row], allowedMentions: { parse: [] } };
}

// Crée ou met à jour le message. session = null → état « rien en lecture ».
async function refresh(guild, session) {
  const cfg = store.get(guild.id);
  if (!cfg.statusChannelId) return null;
  const channel = guild.channels.cache.get(cfg.statusChannelId);
  if (!channel || typeof channel.send !== 'function') return null;
  const payload = render(guild, session);
  if (cfg.statusMessageId) {
    try {
      const msg = await channel.messages.fetch(cfg.statusMessageId);
      await msg.edit(payload);
      return msg;
    } catch { /* message supprimé : on en recrée un */ }
  }
  const msg = await channel.send(payload);
  store.update(guild.id, { statusMessageId: msg.id });
  return msg;
}

function canControl(member, cfg) {
  if (!cfg.djRoleId) return true;
  if (member.permissions?.has('ManageGuild') || member.permissions?.has('Administrator')) return true;
  return !!member.roles?.cache?.has(cfg.djRoleId);
}

async function handleButton(interaction) {
  const player = require('./player');
  const say = content => interaction.reply({ content, ephemeral: true, allowedMentions: { parse: [] } });
  if (!interaction.guildId) return;
  const cfg = store.get(interaction.guildId);
  const s = player.get(interaction.guildId);
  if (!s || !s.current && !s.history.length) return say('Rien n\'est en lecture pour le moment.');
  if (interaction.member?.voice?.channelId !== s.voiceChannelId) return say('Rejoins le salon vocal du bot pour utiliser ces boutons.');
  if (!canControl(interaction.member, cfg)) return say(`Seuls les membres avec le rôle <@&${cfg.djRoleId}> peuvent contrôler la musique.`);
  const id = interaction.customId;
  if (id === 'music_prev') { if (!s.previous()) return say('Aucun titre précédent.'); }
  else if (id === 'music_toggle') { if (!s.current) return say('Rien n\'est en lecture.'); s.paused ? s.resume() : s.pause(); }
  else if (id === 'music_next') { if (!s.current) return say('Rien n\'est en lecture.'); s.skip(); }
  else if (id === 'music_stop') s.destroy();
  else return;
  await interaction.deferUpdate().catch(() => {});
}

module.exports = { render, refresh, handleButton, canControl, fmt };
