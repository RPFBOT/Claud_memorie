// Recherche et lecture via yt-dlp (programme à installer sur le serveur, voir DEPLOY.md / README).
// Aucun shell : les arguments sont passés tels quels, après "--" pour éviter toute injection d'option.
const { spawn } = require('child_process');

const BIN = process.env.YTDLP_PATH || 'yt-dlp';
const HOST_OK = /^(www\.|m\.|music\.)?(youtube\.com|youtu\.be|soundcloud\.com)$/i;

function isUrl(q) { try { return /^https?:$/.test(new URL(q).protocol); } catch { return false; } }
function allowedUrl(q) { try { return HOST_OK.test(new URL(q).hostname); } catch { return false; } }

function run(args, timeoutMs = 25_000) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return reject(e); }
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('Recherche trop longue')); }, timeoutMs);
    child.stdout.on('data', d => { if (out.length < 5_000_000) out += d; });
    child.stderr.on('data', d => { if (err.length < 4000) err += d; });
    child.on('error', e => { clearTimeout(timer); reject(e.code === 'ENOENT' ? new Error('yt-dlp n\'est pas installé sur le serveur') : e); });
    child.on('close', code => { clearTimeout(timer); code === 0 ? resolve(out) : reject(new Error(err.split('\n').find(l => l.includes('ERROR')) || 'Lecture impossible')); });
  });
}

function toTrack(j) {
  const url = j.webpage_url || j.url;
  if (!url || !allowedUrl(url)) return null;
  const thumbs = Array.isArray(j.thumbnails) ? j.thumbnails : [];
  return {
    title: String(j.title || 'Sans titre').slice(0, 200),
    url,
    duration: Number.isFinite(j.duration) ? Math.round(j.duration) : null,
    thumbnail: j.thumbnail || thumbs[thumbs.length - 1]?.url || null,
    author: String(j.uploader || j.channel || '').slice(0, 100),
  };
}

// Lien (vidéo ou playlist) ou recherche par nom -> liste de pistes
async function resolve(query, maxItems = 25) {
  const q = String(query || '').trim().slice(0, 300);
  if (!q) throw new Error('Requête vide');
  let args;
  if (isUrl(q)) {
    if (!allowedUrl(q)) throw new Error('Lien non pris en charge (YouTube et SoundCloud seulement)');
    args = ['--dump-json', '--flat-playlist', '--no-warnings', '--playlist-end', String(maxItems), '--', q];
  } else {
    args = ['--dump-json', '--no-warnings', '--no-playlist', '--', `ytsearch1:${q}`];
  }
  const out = await run(args);
  const tracks = out.split('\n').filter(Boolean).map(l => { try { return toTrack(JSON.parse(l)); } catch { return null; } }).filter(Boolean);
  if (!tracks.length) throw new Error('Aucun résultat');
  return tracks;
}

// Flux audio d'une piste (le processus est arrêté avec kill())
function stream(track) {
  if (!allowedUrl(track.url)) throw new Error('Lien non autorisé');
  const child = spawn(BIN, ['-f', 'bestaudio/best', '-o', '-', '-q', '--no-warnings', '--no-playlist', '--', track.url], { stdio: ['ignore', 'pipe', 'ignore'] });
  child.on('error', () => {});
  return { stream: child.stdout, kill: () => { try { child.kill('SIGKILL'); } catch {} } };
}

module.exports = { resolve, stream, isUrl, allowedUrl };
