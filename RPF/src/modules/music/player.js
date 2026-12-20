// Lecture vocale : une session par serveur (file d'attente, boucle, volume, quitter si vide).
const store = require('./store');
const defaultSource = require('./source');

const sessions = new Map();

function loadVoice() {
  try { return require('@discordjs/voice'); }
  catch { throw new Error('La bibliothèque @discordjs/voice n\'est pas installée (lance npm install)'); }
}

class Session {
  constructor(guild, deps) {
    this.guild = guild; this.deps = deps;
    this.queue = []; this.current = null; this.loop = 'off';
    this.volume = store.get(guild.id).defaultVolume;
    this.paused = false; this.destroyed = false; this.skipping = false;
    this.textChannel = null; this.voiceChannelId = null;
    this.connection = null; this.resource = null; this.live = null;
    this.idleTimer = null; this.emptyTimer = null; this.ticker = null;
    this.history = []; this.startedAt = 0; this.pausedAt = null; this.pausedTotal = 0;
    this.panelBusy = false; this.panelDirty = false;
    const v = deps.voice;
    this.player = v.createAudioPlayer();
    this.player.on(v.AudioPlayerStatus.Idle, () => { if (!this.destroyed) this.next().catch(e => console.error('[Musique]', e.message)); });
    this.player.on('error', e => { console.error('[Musique] Erreur de lecture :', e.message); this.say(`Erreur de lecture : ${e.message}`); });
  }

  async connect(voiceChannel) {
    const v = this.deps.voice;
    if (this.connection && this.voiceChannelId === voiceChannel.id) return;
    this.voiceChannelId = voiceChannel.id;
    this.connection = v.joinVoiceChannel({ channelId: voiceChannel.id, guildId: this.guild.id, adapterCreator: this.guild.voiceAdapterCreator, selfDeaf: true });
    try { await v.entersState(this.connection, v.VoiceConnectionStatus.Ready, 20_000); }
    catch (e) { this.destroy(); throw new Error('Impossible de rejoindre le salon vocal (droits Se connecter et Parler ?)'); }
    this.connection.subscribe(this.player);
    this.startTicker();
    this.connection.on(v.VoiceConnectionStatus.Disconnected, async () => {
      try {
        await Promise.race([v.entersState(this.connection, v.VoiceConnectionStatus.Signalling, 5000), v.entersState(this.connection, v.VoiceConnectionStatus.Connecting, 5000)]);
      } catch { this.destroy(); }
    });
  }

  // Secondes écoulées dans le titre en cours (la pause ne compte pas)
  elapsed() {
    if (!this.current || !this.startedAt) return 0;
    const end = this.pausedAt || Date.now();
    return Math.max(0, Math.floor((end - this.startedAt - this.pausedTotal) / 1000));
  }

  // Met à jour le message de statut du salon choisi (ne plante jamais la lecture)
  refreshPanel() {
    if (this.panelBusy) { this.panelDirty = true; return; }
    this.panelBusy = true;
    require('./panel').refresh(this.guild, this.destroyed ? null : this)
      .catch(() => {})
      .finally(() => {
        this.panelBusy = false;
        if (this.panelDirty) { this.panelDirty = false; this.refreshPanel(); }
      });
  }

  startTicker() {
    if (this.ticker) return;
    this.ticker = setInterval(() => { if (this.current && !this.paused && !this.destroyed) this.refreshPanel(); }, 15_000);
    this.ticker.unref?.();
  }

  say(text) {
    if (!this.textChannel || !store.get(this.guild.id).announce) return;
    this.textChannel.send({ content: String(text).slice(0, 1900), allowedMentions: { parse: [] } }).catch(() => {});
  }

  add(tracks, requestedBy) {
    const max = store.get(this.guild.id).maxQueue;
    const room = Math.max(0, max - this.queue.length);
    const added = tracks.slice(0, room).map(t => ({ ...t, requestedBy: String(requestedBy || '').slice(0, 64) }));
    this.queue.push(...added);
    clearTimeout(this.idleTimer);
    this.refreshPanel();
    return { added, dropped: tracks.length - added.length };
  }

  async next() {
    clearTimeout(this.idleTimer);
    if (this.live) { this.live.kill(); this.live = null; }
    const force = this.skipping; this.skipping = false;
    if (this.current && !(this.loop === 'track' && !force)) {
      this.history.push(this.current);
      if (this.history.length > 20) this.history.shift();
    }
    if (this.current && !force) {
      if (this.loop === 'track') { /* rejoue la même piste */ }
      else if (this.loop === 'queue') { this.queue.push(this.current); this.current = null; }
      else this.current = null;
    } else this.current = null;
    if (!this.current) this.current = this.queue.shift() || null;
    if (!this.current) { this.resource = null; this.scheduleIdleLeave(); this.refreshPanel(); return; }

    const v = this.deps.voice;
    try {
      this.live = this.deps.source.stream(this.current);
      this.resource = v.createAudioResource(this.live.stream, { inputType: v.StreamType.Arbitrary, inlineVolume: true });
      this.resource.volume?.setVolume(this.volume / 100);
      this.player.play(this.resource);
      this.paused = false; this.pausedAt = null; this.pausedTotal = 0; this.startedAt = Date.now();
      this.refreshPanel();
      if (!(this.loop === 'track' && !force && this.announcedUrl === this.current.url)) this.say(`En lecture : **${this.current.title}**${this.current.requestedBy ? ` (demandé par ${this.current.requestedBy})` : ''}`);
      this.announcedUrl = this.current.url;
    } catch (e) {
      console.error('[Musique] Piste ignorée :', e.message);
      this.say(`Piste ignorée : ${this.current.title}`);
      this.current = null;
      return this.next();
    }
  }

  skip() { this.skipping = true; this.player.stop(true); if (!this.current) this.skipping = false; }
  pause() {
    this.paused = this.player.pause();
    if (this.paused && !this.pausedAt) this.pausedAt = Date.now();
    this.refreshPanel();
    return this.paused;
  }
  resume() {
    const ok = this.player.unpause();
    if (ok) { this.paused = false; if (this.pausedAt) { this.pausedTotal += Date.now() - this.pausedAt; this.pausedAt = null; } this.refreshPanel(); }
    return ok;
  }
  // Titre précédent ; après 5 s d'écoute, ou sans historique, relance d'abord le titre en cours
  previous() {
    const restart = this.current && (this.elapsed() > 5 || !this.history.length);
    if (!this.current && !this.history.length) return false;
    if (this.current) this.queue.unshift(this.current);
    if (!restart && this.history.length) this.queue.unshift(this.history.pop());
    const wasPlaying = !!this.current;
    this.current = null;
    this.skipping = true;
    if (wasPlaying) this.player.stop(true);
    else { this.skipping = false; this.next().catch(e => console.error('[Musique]', e.message)); }
    return true;
  }
  setVolume(n) { this.volume = Math.min(100, Math.max(1, Math.trunc(n))); this.resource?.volume?.setVolume(this.volume / 100); }
  setLoop(mode) { if (['off', 'track', 'queue'].includes(mode)) this.loop = mode; }
  shuffle() { for (let i = this.queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]]; } }
  remove(pos) { if (pos < 1 || pos > this.queue.length) return null; return this.queue.splice(pos - 1, 1)[0]; }

  scheduleIdleLeave() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.destroy(), 2 * 60_000);
    this.idleTimer.unref?.();
  }

  // Appelé quand les membres du salon changent : quitte si le bot est seul
  checkEmpty(humansInChannel) {
    clearTimeout(this.emptyTimer);
    if (humansInChannel > 0) return;
    this.emptyTimer = setTimeout(() => this.destroy(), store.get(this.guild.id).leaveEmptyMinutes * 60_000);
    this.emptyTimer.unref?.();
  }

  state() {
    return {
      playing: !!this.current && !this.paused, paused: this.paused, loop: this.loop, volume: this.volume,
      voiceChannelId: this.voiceChannelId, elapsed: this.elapsed(), hasPrevious: this.history.length > 0,
      current: this.current ? pub(this.current) : null,
      queue: this.queue.slice(0, 25).map(pub), queueLength: this.queue.length,
    };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    clearTimeout(this.idleTimer); clearTimeout(this.emptyTimer); clearInterval(this.ticker); this.ticker = null;
    this.queue = []; this.current = null;
    try { this.player.stop(true); } catch {}
    if (this.live) { this.live.kill(); this.live = null; }
    try { this.connection?.destroy(); } catch {}
    if (sessions.get(this.guild.id) === this) sessions.delete(this.guild.id);
    this.refreshPanel();
  }
}

const pub = t => ({ title: t.title, url: t.url, duration: t.duration, author: t.author, requestedBy: t.requestedBy || '' });

function get(guildId) { return sessions.get(guildId) || null; }

async function ensure(guild, voiceChannel, textChannel, deps) {
  const d = deps || { voice: loadVoice(), source: defaultSource };
  let s = sessions.get(guild.id);
  if (s && s.voiceChannelId && voiceChannel && s.voiceChannelId !== voiceChannel.id) {
    throw new Error('Le bot joue déjà dans un autre salon vocal');
  }
  if (!s) { s = new Session(guild, d); sessions.set(guild.id, s); }
  if (textChannel) s.textChannel = textChannel;
  await s.connect(voiceChannel);
  return s;
}

function stateOf(guildId) { const s = sessions.get(guildId); return s ? s.state() : { playing: false, paused: false, loop: 'off', volume: store.get(guildId).defaultVolume, current: null, queue: [], queueLength: 0, voiceChannelId: null }; }

function fmt(sec) { if (sec == null) return 'direct'; const m = Math.floor(sec / 60), s = sec % 60; return `${m}:${String(s).padStart(2, '0')}`; }

module.exports = { ensure, get, stateOf, fmt, sessions };
