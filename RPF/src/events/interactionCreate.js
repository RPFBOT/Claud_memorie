const { embed, error } = require('../utils/helpers');
const { handleTicketInteraction } = require('../modules/tickets/handler');
const { handleGiveawayButton }    = require('../modules/giveaway/handler');
const { handlePollButton }        = require('../modules/polls/handler');
const { handleSetupInteraction }  = require('../commands/admin/setup');
const { hasPermission }           = require('../utils/permissions');
const { handleModmailSelect, handleModmailButton } = require('../modules/modmail/handler');

// Toute réponse à une commande slash reste visible uniquement par son auteur.
// Les messages publics (panels, sondages, alertes) passent par channel.send, pas par la réponse.
function forcePrivate(interaction) {
  for (const name of ['reply', 'deferReply', 'followUp']) {
    const original = interaction[name]?.bind(interaction);
    if (!original) continue;
    interaction[name] = (opts) => {
      const o = typeof opts === 'string' ? { content: opts } : { ...(opts || {}) };
      o.ephemeral = true;
      return original(o);
    };
  }
}

module.exports = {
  name: 'interactionCreate',
  async execute(interaction, client) {

    // ── Slash commands ──────────────────────────────────────────────────────
    if (interaction.isChatInputCommand()) {
      const cmd = client.commands.get(interaction.commandName);
      if (!cmd) return;

      forcePrivate(interaction);
      try {
        if (!hasPermission(interaction)) {
          return await interaction.reply({
            embeds: [embed({ desc: "❌ Tu n'as pas la permission d'utiliser cette commande.", color: 'error' })],
            ephemeral: true,
          });
        }
        if (interaction.guildId) require('../modules/analytics/store').recordCommand(interaction.guildId, interaction.commandName);
        await cmd.execute(interaction, client);
      } catch (err) {
        error(`/${interaction.commandName}:`, err.stack);
        const e = embed({ desc: '❌ Une erreur est survenue.', color: 'error' });
        if (interaction.replied || interaction.deferred)
          await interaction.followUp({ embeds: [e], ephemeral: true }).catch(() => {});
        else
          await interaction.reply({ embeds: [e], ephemeral: true }).catch(() => {});
      }
      return;
    }

    // ── Buttons ─────────────────────────────────────────────────────────────
    if (interaction.isButton()) {
      if (interaction.customId.startsWith('ticket_'))   return handleTicketInteraction(interaction, client);
      if (interaction.customId.startsWith('giveaway_')) return handleGiveawayButton(interaction, client);
      if (interaction.customId.startsWith('poll_'))     return handlePollButton(interaction, client);
      if (interaction.customId.startsWith('setup_'))    return handleSetupInteraction(interaction, client);
      if (interaction.customId === 'modmail_close')     return handleModmailButton(interaction, client);
      if (interaction.customId.startsWith('music_'))    return require('../modules/music/panel').handleButton(interaction);
    }

    // ── Select menus ─────────────────────────────────────────────────────────
    if (interaction.isStringSelectMenu()) {
      if (interaction.customId.startsWith('ticket_'))  return handleTicketInteraction(interaction, client);
      if (interaction.customId.startsWith('setup_'))   return handleSetupInteraction(interaction, client);
      if (interaction.customId === 'modmail_select_guild') return handleModmailSelect(interaction, client);
    }

    // ── Modals ───────────────────────────────────────────────────────────────
    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith('setup_')) return handleSetupInteraction(interaction, client);
    }
  },
};
