const {
  SlashCommandBuilder, PermissionFlagsBits,
  ActionRowBuilder, ButtonBuilder, ButtonStyle,
  StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const { embed, error } = require('../../utils/helpers');
const builder = require('../../modules/setup/builder');
const ai = require('../../modules/setup/ai');

// ─── Sessions (plan en cours de validation, par utilisateur) ────────────────
const SESSION_TTL = 30 * 60 * 1000;
const sessions = new Map();
const setSession = (userId, data) => sessions.set(userId, { ...data, at: Date.now() });
function getSession(userId) {
  const s = sessions.get(userId);
  if (!s || Date.now() - s.at > SESSION_TTL) { sessions.delete(userId); return null; }
  return s;
}

// ─── Commande ───────────────────────────────────────────────────────────────
const data = new SlashCommandBuilder()
  .setName('setup')
  .setDescription('🔧 Configure ton serveur automatiquement (salons, rôles, permissions)')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

async function execute(interaction) {
  setSession(interaction.user.id, {});

  const options = builder.listTemplates().map(t => ({ label: t.label, value: t.key, description: t.plan.summary.slice(0, 100) }));
  if (ai.isEnabled()) options.push({ label: 'Généré par IA ✨', value: 'ai', description: 'Décris ton serveur, une structure sur mesure est proposée' });

  const select = new StringSelectMenuBuilder()
    .setCustomId('setup_type')
    .setPlaceholder('Quel type de serveur ?')
    .addOptions(options);

  await interaction.reply({
    embeds: [embed({
      title: '🔧 Wizard de configuration — Étape 1/2',
      desc: 'Choisis un modèle' + (ai.isEnabled() ? ' ou fais-toi proposer une structure par l\'IA' : '') + '.\nJe créerai les salons, catégories, rôles et **permissions**.\n\n💡 Tu peux aussi tout gérer (et modifier avant d\'appliquer) depuis le dashboard.',
      color: 'info',
      footer: '⚠️ Cette action modifie la structure de ton serveur',
    })],
    components: [new ActionRowBuilder().addComponents(select)],
    ephemeral: true,
  });
}

// ─── Aperçu du plan ─────────────────────────────────────────────────────────
function previewPayload(plan, { title, withRetry = false }) {
  const catList = plan.categories
    .map(c => `**${c.name}** — ${c.channels.length} salon${c.channels.length > 1 ? 's' : ''} ${c.channels.map(x => builder.permIcon(x.perm)).join('')}`)
    .join('\n').slice(0, 1024) || '—';
  const roles = plan.roles.map(r => r.name).join(', ').slice(0, 1024) || '—';

  const buttons = [
    new ButtonBuilder().setCustomId('setup_confirm').setLabel('✅ Créer').setStyle(ButtonStyle.Success),
  ];
  if (withRetry) buttons.push(new ButtonBuilder().setCustomId('setup_ai_retry').setLabel('🔄 Autre proposition').setStyle(ButtonStyle.Secondary));
  buttons.push(new ButtonBuilder().setCustomId('setup_cancel').setLabel('❌ Annuler').setStyle(ButtonStyle.Danger));

  return {
    embeds: [embed({
      title,
      desc: plan.summary || 'Voici ce qui va être créé :',
      color: 'warning',
      fields: [
        { name: '📁 Catégories & Salons', value: catList },
        { name: '🎭 Rôles', value: roles },
        { name: '🔐 Légende permissions', value: '📢 Annonces  •  👁️ Lecture seule  •  💬 Public  •  🎫 Tickets  •  🔒 Staff uniquement' },
      ],
      footer: '⚠️ Rien n\'est supprimé ; les éléments déjà existants (même nom) sont réutilisés',
    })],
    components: [new ActionRowBuilder().addComponents(buttons)],
  };
}

async function generateFor(interaction, description) {
  try {
    const plan = await ai.generatePlan(description);
    setSession(interaction.user.id, { plan, description, ai: true });
    await interaction.editReply(previewPayload(plan, { title: '🔧 Wizard — Étape 2/2 — Proposition IA ✨', withRetry: true }));
  } catch (err) {
    error('Setup IA:', err.message);
    await interaction.editReply({ embeds: [embed({ title: '❌ Génération impossible', desc: err.message, color: 'error' })], components: [] });
  }
}

// ─── Router d'interactions ──────────────────────────────────────────────────
async function handleSetupInteraction(interaction, client) {

  if (interaction.isStringSelectMenu() && interaction.customId === 'setup_type') {
    const key = interaction.values[0];

    if (key === 'ai') {
      if (!ai.isEnabled()) return interaction.reply({ content: '❌ L\'IA n\'est pas configurée sur ce bot.', ephemeral: true });
      const modal = new ModalBuilder().setCustomId('setup_ai_modal').setTitle('Décris ton serveur')
        .addComponents(new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('description').setLabel('Thème, taille, besoins particuliers')
            .setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(1000).setRequired(true)
            .setPlaceholder('Ex : serveur GTA RP whitelist, 200 membres, avec entretiens, jobs et tickets'),
        ));
      return interaction.showModal(modal);
    }

    const plan = builder.getTemplate(key);
    if (!plan) return;
    setSession(interaction.user.id, { plan });
    return interaction.update(previewPayload(plan, { title: `🔧 Wizard — Étape 2/2 — ${plan.label}` }));
  }

  if (interaction.isModalSubmit() && interaction.customId === 'setup_ai_modal') {
    const description = interaction.fields.getTextInputValue('description');
    await interaction.deferUpdate();
    await interaction.editReply({ embeds: [embed({ title: '✨ Génération en cours...', desc: 'L\'IA prépare une structure adaptée à ton serveur.', color: 'info' })], components: [] });
    return generateFor(interaction, description);
  }

  if (interaction.isButton() && interaction.customId === 'setup_ai_retry') {
    const session = getSession(interaction.user.id);
    if (!session?.description) return interaction.update({ embeds: [embed({ desc: '⌛ Session expirée, relance `/setup`.', color: 'error' })], components: [] });
    await interaction.update({ embeds: [embed({ title: '✨ Nouvelle génération...', color: 'info' })], components: [] });
    return generateFor(interaction, session.description);
  }

  if (interaction.isButton() && interaction.customId === 'setup_cancel') {
    sessions.delete(interaction.user.id);
    return interaction.update({ embeds: [embed({ desc: '❌ Setup annulé.', color: 'error' })], components: [] });
  }

  if (interaction.isButton() && interaction.customId === 'setup_confirm') {
    const session = getSession(interaction.user.id);
    if (!session?.plan) return interaction.update({ embeds: [embed({ desc: '⌛ Session expirée, relance `/setup`.', color: 'error' })], components: [] });
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Réservé aux administrateurs.', ephemeral: true });
    }

    await interaction.update({
      embeds: [embed({ title: '⏳ Création en cours...', desc: 'Création des rôles, salons et permissions... patiente.', color: 'warning' })],
      components: [],
    });

    try {
      const plan = builder.validatePlan(session.plan);
      const r = await builder.buildServer(interaction.guild, plan);
      sessions.delete(interaction.user.id);

      const lines = [
        `🎭 Rôles : **${r.createdRoles.length}** créés, ${r.reusedRoles.length} déjà présents`,
        `📁 Catégories : **${r.createdCategories.length}** créées, ${r.reusedCategories.length} déjà présentes`,
        `💬 Salons : **${r.createdChannels.length}** créés, ${r.skippedChannels.length} déjà présents`,
      ];
      if (r.configured.length) lines.push(`⚙️ Configuré automatiquement : ${r.configured.join(', ')}`);
      if (r.errors.length) lines.push('', '⚠️ **Erreurs :**', ...r.errors.slice(0, 8).map(e => `• ${e}`));
      lines.push('', 'Utilise `/config` ou le dashboard pour personnaliser les modules.');

      await interaction.editReply({
        embeds: [embed({ title: r.errors.length ? '⚠️ Serveur configuré (avec erreurs)' : '✅ Serveur configuré !', desc: lines.join('\n'), color: r.errors.length ? 'warning' : 'success' })],
      });
    } catch (err) {
      error('Setup error:', err.message);
      await interaction.editReply({ embeds: [embed({ title: '❌ Erreur', desc: err.message, color: 'error' })] });
    }
  }
}

module.exports = { data, execute, handleSetupInteraction };
