// Liste blanche optionnelle : si BOT_ALLOWED_GUILDS est définie (ids séparés par des virgules),
// le bot quitte tout serveur qui n'y figure pas. Sans la variable, rien ne change.
module.exports = {
  name: 'guildCreate',
  async execute(guild) {
    const raw = (process.env.BOT_ALLOWED_GUILDS || '').trim();
    if (!raw) return;
    const allowed = raw.split(',').map(s => s.trim()).filter(Boolean);
    if (allowed.includes(guild.id)) return;
    console.warn(`[Sécurité] Serveur non autorisé, le bot le quitte : ${guild.name}`);
    await guild.leave().catch(err => console.error('[Sécurité] Impossible de quitter :', err.message));
  },
};
