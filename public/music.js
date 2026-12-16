// 🎵 The soundtrack: CC0 music loops by Abstraction Music (abstractionmusic.com, public/music/CREDITS.txt), a playlist per place.
// Each loop is fetched when it's needed, decoded and played gaplessly (AudioBufferSourceNode.loop); a track plays a few minutes
// (at least 3 loops), then crossfades into the next one of that place. Walking into another place crossfades on the spot.
// The tracks were picked from the pack's metadata (tags, energy, brightness) and re-encoded to ~112 kbps Ogg Vorbis.
//
//   const music = createMusic({ ctx: () => audioContext, volume: () => 0..1, mood: () => 'day' | 'night' | 'mine' | 'basement' | 'climb' });
//   music.start(); music.duck(secs); music.nowPlaying()
const TRACKS = {
  day: [['sketchbook-2024-07-03.ogg', 'Sketchbook 2024-07-03'], ['sketchbook-2024-01-24-02.ogg', 'Sketchbook 2024-01-24'], ['patreon-challenge-06.ogg', 'Patreon Challenge 06'], ['three-red-hearts-penguin-town.ogg', 'Penguin Town'], ['piecemeal.ogg', 'Piecemeal'], ['sketchbook-2025-11-12.ogg', 'Sketchbook 2025-11-12']],
  night: [['sketchbook-2024-11-07.ogg', 'Sketchbook 2024-11-07'], ['sketchbook-2024-09-25.ogg', 'Sketchbook 2024-09-25'], ['sketchbook-2024-11-20.ogg', 'Sketchbook 2024-11-20'], ['ludum-dare-32-05.ogg', 'Ludum Dare 32 05']],
  mine: [['ludum-dare-30-05.ogg', 'Ludum Dare 30 05'], ['ludum-dare-28-07.ogg', 'Ludum Dare 28 07'], ['sketchbook-2024-03-20-02.ogg', 'Sketchbook 2024-03-20'], ['ludum-dare-28-03.ogg', 'Ludum Dare 28 03']],
  basement: [['three-red-hearts-penguins-vs-rabbits.ogg', 'Penguins vs Rabbits'], ['three-red-hearts-out-of-time.ogg', 'Out of Time'], ['sketchbook-2024-10-30.ogg', 'Sketchbook 2024-10-30'], ['vgma-challenge-20.ogg', 'VGMA Challenge 20']],
  climb: [['ludum-dare-30-09.ogg', 'Ludum Dare 30 09'], ['ludum-dare-28-08.ogg', 'Ludum Dare 28 08'], ['sketchbook-2024-12-26.ogg', 'Sketchbook 2024-12-26']],
};
const FADE = 2.5, MIN_PLAY = 150, LEVEL = 0.55;   /* crossfade seconds · a track plays at least this long (and 3 loops) · loops are mastered loud */

// ===== Purr FM. One breathing loop and one envelope, even at billions of PpS.
function purrLoops(a) {
  const sr = 12000, voice = a.createBuffer(1,4*sr,sr), beat = a.createBuffer(1,sr,sr);
  const samples = voice.getChannelData(0), pulse = beat.getChannelData(0), tau = 2*Math.PI;
  let noise = 0, low = 0;
  for (let i=0;i<samples.length;i++) {
    const t=i/sr, breath=Math.sin(tau*t/4), phase=tau*24*t+1.4*breath+.12*Math.sin(tau*3*t);
    noise += .19*(Math.random()*2-1-noise); low += .045*(noise-low);
    const edge=Math.min(1,i/160,(samples.length-1-i)/160);
    const hum=.085*Math.sin(4*phase)+.045*Math.sin(5*phase)+.028*Math.sin(8*phase);
    const flutter=.18+.82*((1+Math.cos(phase))*.5)**2;
    samples[i]=(.76+.19*breath)*(hum+.79*(noise-low)*flutter*edge);
    if (i<sr) pulse[i]=Math.sin(Math.PI*t)**2;
  }
  return {voice,beat};
}
export function createMusic({ ctx, volume, mood }) {
  let radio = 0, loops, cat, playlist;
  function tunePurr(rate) {
    const t=a.currentTime;
    if (!cat && !rate) return;
    if (!cat) {
      loops ??= purrLoops(a);
      const voice=a.createBufferSource(), beat=a.createBufferSource(), depth=a.createGain(), amp=a.createGain(), out=a.createGain();
      voice.buffer=loops.voice; beat.buffer=loops.beat; voice.loop=beat.loop=true;
      amp.gain.value=0; out.gain.value=0;
      beat.connect(depth).connect(amp.gain); voice.connect(amp).connect(out).connect(master);
      voice.start(t); beat.start(t,.35); cat={voice,beat,depth,amp,out};
    }
    if (cat.rate===rate) return;
    cat.rate=rate;
    playlist.gain.setTargetAtTime(rate?0:1,t,.18);
    if (!rate) {
      cat.out.gain.setTargetAtTime(0,t,.06);
      cat.voice.stop(t+.5); cat.beat.stop(t+.5); cat=null;
      return;
    }
    // At low rates the envelope follows actual production. Crossfade to sustained
    // sound before individual purrs turn into a buzz. No gain scales with PpS.
    const blend=Math.min(1,Math.max(0,(rate-2)/6));
    cat.beat.playbackRate.setTargetAtTime(Math.min(8,rate),t,.05);
    cat.depth.gain.setTargetAtTime(1-blend,t,.09);
    cat.amp.gain.setTargetAtTime(.78*blend,t,.09);
    cat.voice.playbackRate.setTargetAtTime(.91+.045*Math.min(8,Math.log2(1+rate)),t,.25);
    cat.out.gain.setTargetAtTime(1,t,.14);
  }
  let a = null, master = null, cur = null, pending = null, timer = null, duckUntil = 0, prefetched = null;
  const cache = new Map(), order = {};   /* file -> Promise<AudioBuffer | null> (a few kept); mood -> shuffled play order */
  const idle = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 100));
  function init() { a = ctx(); if (!a) return false; master = a.createGain(); master.gain.value = 0; master.connect(a.destination); playlist=a.createGain(); playlist.connect(master); return true; }
  function load(f) {
    if (!cache.has(f)) {
      cache.set(f, fetch('music/' + f).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).then((b) => a.decodeAudioData(b)).catch((e) => { console.warn('music ' + f + ' did not load', e); cache.delete(f); return null; }));
      for (const k of cache.keys()) { if (cache.size <= 3) break; if (k !== f && (!cur || k !== cur.f)) cache.delete(k); }   /* decoded loops are big: keep the last few */
    }
    return cache.get(f);
  }
  function ensureOrder(m) {   /* shuffled, every track once before any repeats, never the same one twice in a row */
    const L = TRACKS[m]; let o = order[m];
    if (!o || o.p >= o.list.length) { const last = o && o.list[o.list.length - 1], list = L.map((_, i) => i); for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } if (list.length > 1 && list[0] === last) list.push(list.shift()); o = order[m] = { list, p: 0 }; }
    return o;
  }
  function nextOf(m) { const o = ensureOrder(m); return TRACKS[m][o.list[o.p++]]; }
  function peekNextOf(m) { const o = ensureOrder(m); return TRACKS[m][o.list[o.p]]; }
  function fadeOut(c) { const t = a.currentTime; c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(Math.max(0.0001, c.g.gain.value), t); c.g.gain.exponentialRampToValueAtTime(0.0001, t + FADE); c.s.stop(t + FADE + 0.1); setTimeout(() => c.g.disconnect(), (FADE + 0.5) * 1000); }
  async function play(m) {
    const [f, name] = nextOf(m), token = (pending = { m });
    prefetched = null;
    const buf = await load(f); if (pending !== token) return; pending = null;
    if (!buf) { if (cur && cur.mood !== m) { fadeOut(cur); cur = null; } return; }   /* couldn't load: try another on the next tick */
    const t = a.currentTime, g = a.createGain(), s = a.createBufferSource();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + FADE); g.connect(playlist);
    s.buffer = buf; s.loop = true; s.connect(g); s.start(t);
    if (cur) fadeOut(cur);
    cur = { mood: m, f, name, s, g, until: t + Math.max(MIN_PLAY, buf.duration * 3), t0: t, step: stepOf(buf.duration) };
  }
  /* T21: the loop's 16th-note length, guessed from its length: loops are a power-of-two number of 4/4 bars, and exactly one of those gives 80-160 BPM */
  function stepOf(D) { for (let n = 1; n <= 64; n *= 2) { const beat = D / (4 * n); if (60 / beat >= 80 && 60 / beat < 160) return beat / 4; } return 0; }
  function tick() {
    if (!a || a.state !== 'running') return;
    const vol = Math.max(0, Math.min(1, volume())), ducked = a.currentTime < duckUntil;
    master.gain.setTargetAtTime(vol * LEVEL * (ducked ? 0.35 : 1), a.currentTime, ducked ? 0.06 : 0.5);   /* dips under big sound effects */
    tunePurr(vol>0 ? radio : 0);
    if (radio) return;
    if (vol <= 0 && !cur) return;   /* muted: don't download anything */
    const m = TRACKS[mood()] ? mood() : 'day';
    if (pending) { if (pending.m !== m) pending = null; else return; }   /* still loading this place's track */
    if (!cur || cur.mood !== m || a.currentTime > cur.until) { play(m); return; }
    /* lazily prefetch at most the next track shortly before crossfade so transitions are gapless without upfront downloads */
    if (vol > 0 && a.currentTime > cur.until - 15) {
      const [nf] = peekNextOf(m);
      if (nf && nf !== prefetched && !cache.has(nf)) { prefetched = nf; idle(() => { if (a && a.state === 'running' && volume() > 0 && !radio) load(nf); }); }
    }
  }
  return {
    start() { if (timer) return; timer = setInterval(() => { if (!a && !init()) return; tick(); }, 250); },
    purr(rate) { radio = rate > 0 ? Math.min(rate,256) : 0; },
    nowPlaying: () => (radio ? 'Purr FM' : cur ? cur.name : null),
    duck(secs) { if (a) duckUntil = Math.max(duckUntil, a.currentTime + secs); },
    grid: () => (a && cur && cur.step && !radio && volume() > 0 ? { t0: cur.t0, step: cur.step } : null),   /* T21: sfx quantises sell chimes to this */
  };
}
