// Accès aux plateformes. Chaque fournisseur expose :
//   available()                 -> true si utilisable (clés API présentes si nécessaire)
//   resolve(input)              -> { externalId, name, url } ou lève une erreur
//   check(entry)                -> { live, liveKey, title, game, viewers, thumb, url, videos: [{id,title,url,published}] }
// Les appels réseau ont un délai maximal ; toute erreur est remontée au scheduler, qui l'ignore pour ce cycle.
const TIMEOUT = 12_000;
const UA = 'Mozilla/5.0 (compatible; RPF-Bot stream alerts)';

async function http(url, opts = {}) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(TIMEOUT), headers: { 'User-Agent': UA, ...(opts.headers || {}) } });
  return res;
}

function decode(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

/* ───────────────────────── YouTube (sans clé API) ───────────────────────── */
const YT_HEADERS = { 'Accept-Language': 'fr-FR,fr;q=0.9', Cookie: 'SOCS=CAI; CONSENT=YES+1' }; // évite la page de consentement UE
const YT_CHANNEL_ID = /^UC[\w-]{22}$/;

const youtube = {
  available: () => true,
  async resolve(input) {
    let s = String(input || '').trim();
    if (!s) throw new Error('Indique une chaîne YouTube');
    let page;
    let m = s.match(/youtube\.com\/channel\/(UC[\w-]{22})/i);
    if (m) s = m[1];
    if (YT_CHANNEL_ID.test(s)) page = `https://www.youtube.com/channel/${s}`;
    else {
      m = s.match(/youtube\.com\/(@[\w.-]{2,60})/i);
      const handle = m ? m[1] : (s.startsWith('@') ? s : '@' + s.replace(/^@/, ''));
      if (!/^@[\w.-]{2,60}$/.test(handle)) throw new Error('Nom de chaîne YouTube invalide');
      page = `https://www.youtube.com/${handle}`;
    }
    const res = await http(page, { headers: YT_HEADERS });
    if (!res.ok) throw new Error('Chaîne YouTube introuvable');
    const html = await res.text();
    const id = (html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/) || html.match(/"channelId":"(UC[\w-]{22})"/) || [])[1];
    if (!id) throw new Error('Chaîne YouTube introuvable');
    const name = decode((html.match(/<meta property="og:title" content="([^"]+)"/) || [])[1]) || id;
    return { externalId: id, name, url: `https://www.youtube.com/channel/${id}` };
  },
  async check(entry) {
    const out = { live: false, videos: [] };
    // Nouvelles vidéos : flux RSS public
    const feed = await http(`https://www.youtube.com/feeds/videos.xml?channel_id=${entry.externalId}`);
    if (feed.ok) {
      const xml = await feed.text();
      for (const block of xml.split('<entry>').slice(1, 8)) {
        const id = (block.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/) || [])[1];
        if (!id) continue;
        out.videos.push({
          id,
          title: decode((block.match(/<title>([^<]*)<\/title>/) || [])[1]),
          url: `https://www.youtube.com/watch?v=${id}`,
          published: Date.parse((block.match(/<published>([^<]+)<\/published>/) || [])[1]) || 0,
        });
      }
    }
    // Direct en cours : page /live de la chaîne
    if (entry.notifyLive) {
      const res = await http(`https://www.youtube.com/channel/${entry.externalId}/live`, { headers: YT_HEADERS });
      if (res.ok) {
        const html = await res.text();
        const vid = (html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/) || [])[1];
        const isLive = /"isLiveNow":true/.test(html) || /"isLive":true/.test(html);
        if (vid && isLive) {
          out.live = true;
          out.liveKey = vid;
          out.url = `https://www.youtube.com/watch?v=${vid}`;
          out.title = decode((html.match(/<meta property="og:title" content="([^"]+)"/) || [])[1]);
          out.thumb = `https://i.ytimg.com/vi/${vid}/maxresdefault_live.jpg`;
        }
      }
    }
    return out;
  },
};

/* ───────────────────────── Twitch (API Helix) ───────────────────────── */
let twitchToken = { value: null, exp: 0 };
async function twitchAuth() {
  if (twitchToken.value && Date.now() < twitchToken.exp - 60_000) return twitchToken.value;
  const res = await http('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.TWITCH_CLIENT_ID, client_secret: process.env.TWITCH_CLIENT_SECRET, grant_type: 'client_credentials' }),
  });
  const d = await res.json();
  if (!d.access_token) throw new Error('Authentification Twitch refusée');
  twitchToken = { value: d.access_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
  return twitchToken.value;
}
async function twitchGet(path) {
  const token = await twitchAuth();
  const res = await http(`https://api.twitch.tv/helix/${path}`, { headers: { 'Client-Id': process.env.TWITCH_CLIENT_ID, Authorization: `Bearer ${token}` } });
  if (res.status === 401) twitchToken = { value: null, exp: 0 };
  if (!res.ok) throw new Error(`Twitch HTTP ${res.status}`);
  return res.json();
}
const twitch = {
  available: () => !!(process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET),
  async resolve(input) {
    const m = String(input || '').trim().match(/(?:twitch\.tv\/)?@?([A-Za-z0-9_]{3,25})\/?$/);
    if (!m) throw new Error('Nom de chaîne Twitch invalide');
    const d = await twitchGet(`users?login=${encodeURIComponent(m[1].toLowerCase())}`);
    const u = d.data?.[0];
    if (!u) throw new Error('Chaîne Twitch introuvable');
    return { externalId: u.login, name: u.display_name, url: `https://www.twitch.tv/${u.login}` };
  },
  async check(entry) {
    const d = await twitchGet(`streams?user_login=${encodeURIComponent(entry.externalId)}`);
    const s = d.data?.[0];
    if (!s || s.type !== 'live') return { live: false, videos: [] };
    return {
      live: true, liveKey: s.id, title: s.title, game: s.game_name, viewers: s.viewer_count,
      thumb: `${s.thumbnail_url.replace('{width}', '1280').replace('{height}', '720')}?t=${Date.now()}`,
      url: `https://www.twitch.tv/${entry.externalId}`, videos: [],
    };
  },
};

/* ───────────────────────── Kick ─────────────────────────
   API officielle (KICK_CLIENT_ID / KICK_CLIENT_SECRET, app créée sur kick.com/settings/developer).
   Sans clés, on tente l'ancienne API publique, souvent bloquée par Cloudflare : fiabilité non garantie. */
let kickToken = { value: null, exp: 0 };
async function kickAuth() {
  if (kickToken.value && Date.now() < kickToken.exp - 60_000) return kickToken.value;
  const res = await http('https://id.kick.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: process.env.KICK_CLIENT_ID, client_secret: process.env.KICK_CLIENT_SECRET }),
  });
  const d = await res.json().catch(() => ({}));
  if (!d.access_token) throw new Error('Authentification Kick refusée');
  kickToken = { value: d.access_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
  return kickToken.value;
}
async function kickChannel(slug) {
  if (process.env.KICK_CLIENT_ID && process.env.KICK_CLIENT_SECRET) {
    const token = await kickAuth();
    const res = await http(`https://api.kick.com/public/v1/channels?slug=${encodeURIComponent(slug)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) kickToken = { value: null, exp: 0 };
    if (!res.ok) throw new Error(`Kick HTTP ${res.status}`);
    const c = (await res.json()).data?.[0];
    if (!c) return null;
    return { slug: c.slug || slug, live: !!c.stream?.is_live, title: c.stream_title, game: c.category?.name, viewers: c.stream?.viewer_count, started: c.stream?.start_time, thumb: c.stream?.thumbnail };
  }
  const res = await http(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`, { headers: { Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Kick HTTP ${res.status} (ajoute KICK_CLIENT_ID et KICK_CLIENT_SECRET)`);
  const c = await res.json();
  return { slug: c.slug || slug, live: !!c.livestream, title: c.livestream?.session_title, game: c.livestream?.categories?.[0]?.name, viewers: c.livestream?.viewer_count, started: c.livestream?.created_at, thumb: c.livestream?.thumbnail?.url };
}
const kick = {
  available: () => true,
  async resolve(input) {
    const m = String(input || '').trim().match(/(?:kick\.com\/)?@?([A-Za-z0-9_-]{3,25})\/?$/);
    if (!m) throw new Error('Nom de chaîne Kick invalide');
    const c = await kickChannel(m[1].toLowerCase());
    if (!c) throw new Error('Chaîne Kick introuvable');
    return { externalId: c.slug.toLowerCase(), name: c.slug, url: `https://kick.com/${c.slug}` };
  },
  async check(entry) {
    const c = await kickChannel(entry.externalId);
    if (!c || !c.live) return { live: false, videos: [] };
    return { live: true, liveKey: String(c.started || 'live'), title: c.title, game: c.game, viewers: c.viewers, thumb: c.thumb, url: `https://kick.com/${entry.externalId}`, videos: [] };
  },
};

const providers = { youtube, twitch, kick };
module.exports = { providers };
