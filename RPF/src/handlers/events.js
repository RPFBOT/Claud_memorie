const fs   = require('fs');
const path = require('path');
const { ok, error } = require('../utils/helpers');

function loadEvents(client) {
  const dir = path.join(__dirname, '../events');
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
    try {
      const evt = require(path.join(dir, file));
      if (!evt?.name) continue;
      const fn = (...args) => evt.execute(...args, client);
      evt.once ? client.once(evt.name, fn) : client.on(evt.name, fn);
      ok(`Événement : ${evt.name}`);
    } catch (err) {
      error(`Erreur event ${file}:`, err.message);
    }
  }
}

module.exports = { loadEvents };
