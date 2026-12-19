require('dotenv').config();

const fs = require('fs');
const path = require('path');
const https = require('https');
const { spawn } = require('child_process');
const { Client, GatewayIntentBits, Partials } = require('discord.js');
const { loadCommands } = require('./handlers/commands');
const { loadEvents }   = require('./handlers/events');
const { startGiveawayScheduler } = require('./modules/giveaway/scheduler');
const { startCalendarScheduler } = require('./modules/calendar/scheduler');
const { startStreamScheduler } = require('./modules/streams/scheduler');
const { startReportScheduler } = require('./modules/analytics/report');
const { startDashboardApi } = require('./api/server');
const { info, ok, error, warn } = require('./utils/helpers');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.DirectMessages,
    GatewayIntentBits.GuildMessageReactions,
  ],
  partials: [Partials.Message, Partials.Channel, Partials.User, Partials.GuildMember, Partials.Reaction],
});

// ── Cloudflare Tunnel (téléchargé manuellement, sans script npm) ───────────
const CLOUDFLARED_BIN = path.join(__dirname, '../bin/cloudflared');
const CLOUDFLARED_URL = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64';

function download(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('Trop de redirections'));
    const file = fs.createWriteStream(dest);
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        file.close();
        fs.unlinkSync(dest);
        return download(res.headers.location, dest, redirects + 1).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        file.close();
        return reject(new Error(`HTTP ${res.statusCode} lors du téléchargement`));
      }
      res.pipe(file);
      file.on('finish', () => file.close(resolve));
    }).on('error', reject);
  });
}

async function ensureCloudflared() {
  if (fs.existsSync(CLOUDFLARED_BIN)) return CLOUDFLARED_BIN;
  info('Téléchargement du binaire cloudflared...');
  fs.mkdirSync(path.dirname(CLOUDFLARED_BIN), { recursive: true });
  await download(CLOUDFLARED_URL, CLOUDFLARED_BIN);
  fs.chmodSync(CLOUDFLARED_BIN, 0o755);
  ok('cloudflared téléchargé.');
  return CLOUDFLARED_BIN;
}

async function startTunnel(port) {
  if (process.env.DASHBOARD_TUNNEL !== '1') return null;

  try {
    const bin = await ensureCloudflared();
    const child = spawn(bin, ['tunnel', '--url', `http://localhost:${port}`]);

    let announced = false;
    const onData = (data) => {
      const text = data.toString();
      const match = text.match(/https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com/);
      if (match && !announced) {
        announced = true;
        ok(`Tunnel Cloudflare actif : ${match[0]}`);
        warn(`Mets à jour DASHBOARD_REDIRECT_URI (${match[0]}/auth/callback) et DASHBOARD_FRONTEND_URL dans le .env, puis les Redirections Discord (URL différente à chaque redémarrage).`);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', (err) => error('Erreur tunnel Cloudflare :', err.message));

    return child;
  } catch (err) {
    error('Impossible de démarrer le tunnel Cloudflare :', err.message);
    return null;
  }
}

(async () => {
  info('Démarrage du bot...');
  loadCommands(client);
  loadEvents(client);
  startGiveawayScheduler(client);
  startCalendarScheduler(client);
  startStreamScheduler(client);
  startReportScheduler(client);
  await client.login(process.env.DISCORD_TOKEN);
  startDashboardApi(client);
  await startTunnel(process.env.DASHBOARD_PORT || 30176);
})().catch(err => {
  error('Erreur fatale:', err);
  process.exit(1);
});

module.exports = client;
