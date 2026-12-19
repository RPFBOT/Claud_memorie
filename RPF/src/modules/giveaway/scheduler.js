const fs   = require('fs');
const path = require('path');
const { endGiveaway } = require('./handler');
const { info } = require('../../utils/helpers');

function startGiveawayScheduler(client) {
  setInterval(async () => {
    const dir = path.join(__dirname, '../../../data');
    if (!fs.existsSync(dir)) return;

    const now = Date.now();
    for (const file of fs.readdirSync(dir).filter(f => f.startsWith('giveaways_'))) {
      try {
        const giveaways = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
        for (const g of giveaways) {
          if (!g.ended && g.endsAt <= now) {
            info(`Giveaway terminé : ${g.prize} (${g.id})`);
            await endGiveaway(g, client);
          }
        }
      } catch {}
    }
  }, 10_000);
}

module.exports = { startGiveawayScheduler };
