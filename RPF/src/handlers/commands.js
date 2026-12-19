const fs   = require('fs');
const path = require('path');
const { Collection } = require('discord.js');
const { ok, error } = require('../utils/helpers');

function loadCommands(client) {
  client.commands = new Collection();
  const base = path.join(__dirname, '../commands');

  for (const folder of fs.readdirSync(base)) {
    const dir = path.join(base, folder);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
      try {
        const cmd = require(path.join(dir, file));
        if (cmd?.data?.name) {
          client.commands.set(cmd.data.name, cmd);
          ok(`Commande chargée : /${cmd.data.name}`);
        }
      } catch (err) {
        error(`Erreur chargement ${file}:`, err.message);
      }
    }
  }
  ok(`${client.commands.size} commandes chargées`);
}

module.exports = { loadCommands };
