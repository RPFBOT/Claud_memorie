const { ActivityType } = require('discord.js');
const { ok, info } = require('../utils/helpers');

module.exports = {
  name: 'ready',
  once: true,
  execute(client) {
    ok(`Connecté : ${client.user.tag}`);
    info(`Serveurs : ${client.guilds.cache.size}`);
    require('../modules/tempvoice/handler').cleanup(client).catch(err => console.error('[Vocaux temporaires]', err.message));

    // Présence fixe : « Joue à RPF.exe » avec « Dev en cours ... » en sous-texte.
    // Discord n'affiche pas d'image d'activité pour un bot (texte seul).
    // Si la ligne du dessous n'apparaît pas, remplace par : name: 'RPF.exe • Dev en cours ...'
    const presence = {
      activities: [{ name: 'RPF.exe', state: 'Dev en cours ...', type: ActivityType.Playing }],
      status: 'online',
    };
    client.user.setPresence(presence);
    // Rappel périodique : Discord peut oublier la présence après une reconnexion
    setInterval(() => client.user.setPresence(presence), 10 * 60_000).unref?.();
  },
};
