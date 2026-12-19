const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '../../../data/reactionroles.json');

function load() {
  if (!fs.existsSync(FILE)) return { panels: {} };
  try {
    return { panels: {}, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
  } catch {
    return { panels: {} };
  }
}

function save(data) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  require('../../utils/atomic').writeJsonAtomic(FILE, data);
}

function getPanel(messageId) {
  return load().panels[messageId] || null;
}

function savePanel(messageId, panel) {
  const data = load();
  data.panels[messageId] = panel;
  save(data);
}

function deletePanel(messageId) {
  const data = load();
  delete data.panels[messageId];
  save(data);
}

function listPanels(guildId) {
  const data = load();
  return Object.entries(data.panels)
    .filter(([, p]) => p.guildId === guildId)
    .map(([messageId, p]) => ({ messageId, ...p }));
}

module.exports = { getPanel, savePanel, deletePanel, listPanels };
