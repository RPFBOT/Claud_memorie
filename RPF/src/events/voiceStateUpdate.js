// Vocaux temporaires + musique (quitter si le bot est seul)
module.exports = {
  name: 'voiceStateUpdate',
  async execute(oldState, newState, client) {
    try { await require('../modules/tempvoice/handler').onVoiceUpdate(oldState, newState); }
    catch (err) { console.error('[Vocaux temporaires]', err.message); }
    try {
      const guild = newState.guild || oldState.guild;
      const s = require('../modules/music/player').get(guild.id);
      if (s && s.voiceChannelId) {
        const ch = guild.channels.cache.get(s.voiceChannelId);
        if (ch) s.checkEmpty([...ch.members.values()].filter(m => !m.user.bot).length);
      }
    } catch (err) { console.error('[Musique]', err.message); }
  },
};
