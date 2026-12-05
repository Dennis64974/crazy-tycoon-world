// 🎵 The soundtrack: CC0 music loops by Abstraction Music (abstractionmusic.com, public/music/CREDITS.txt), a playlist per place.
// Each loop is fetched when it's needed, decoded and played gaplessly (AudioBufferSourceNode.loop); a track plays a few minutes
// (at least 3 loops), then crossfades into the next one of that place. Walking into another place crossfades on the spot.
// The tracks were picked from the pack's metadata (tags, energy, brightness) and re-encoded to ~112 kbps Ogg Vorbis.
//
//   const music = createMusic({ ctx: () => audioContext, volume: () => 0..1, mood: () => 'day' | 'night' | 'mine' | 'basement' | 'farm' | 'casino' | 'climb' });
//   music.start(); music.duck(secs); music.nowPlaying()
const TRACKS = {
  day: [['sketchbook-2024-07-03.ogg', 'Sketchbook 2024-07-03'], ['sketchbook-2024-01-24-02.ogg', 'Sketchbook 2024-01-24'], ['patreon-challenge-06.ogg', 'Patreon Challenge 06'], ['three-red-hearts-penguin-town.ogg', 'Penguin Town'], ['piecemeal.ogg', 'Piecemeal'], ['sketchbook-2025-11-12.ogg', 'Sketchbook 2025-11-12']],
  night: [['sketchbook-2024-11-07.ogg', 'Sketchbook 2024-11-07'], ['sketchbook-2024-09-25.ogg', 'Sketchbook 2024-09-25'], ['sketchbook-2024-11-20.ogg', 'Sketchbook 2024-11-20'], ['ludum-dare-32-05.ogg', 'Ludum Dare 32 05']],
  mine: [['ludum-dare-30-05.ogg', 'Ludum Dare 30 05'], ['ludum-dare-28-07.ogg', 'Ludum Dare 28 07'], ['sketchbook-2024-03-20-02.ogg', 'Sketchbook 2024-03-20'], ['ludum-dare-28-03.ogg', 'Ludum Dare 28 03']],
  basement: [['three-red-hearts-penguins-vs-rabbits.ogg', 'Penguins vs Rabbits'], ['three-red-hearts-out-of-time.ogg', 'Out of Time'], ['sketchbook-2024-10-30.ogg', 'Sketchbook 2024-10-30'], ['vgma-challenge-20.ogg', 'VGMA Challenge 20']],
  farm: [['troubadeck-08-the-fanciest-mud.ogg', 'The Fanciest Mud'], ['troubadeck-36-end-of-the-rainbow.ogg', 'End of the Rainbow'], ['troubadeck-42-round-and-round.ogg', 'Round and Round'], ['troubadeck-02-leapfrogs.ogg', 'Leapfrogs']],
  casino: [['patreon-challenge-03.ogg', 'Patreon Challenge 03'], ['schmoovin.ogg', 'Schmoovin'], ['patreon-challenge-07.ogg', 'Patreon Challenge 07']],
  climb: [['ludum-dare-30-09.ogg', 'Ludum Dare 30 09'], ['ludum-dare-28-08.ogg', 'Ludum Dare 28 08'], ['sketchbook-2024-12-26.ogg', 'Sketchbook 2024-12-26']],
};
const FADE = 2.5, MIN_PLAY = 150, LEVEL = 0.55;   /* crossfade seconds · a track plays at least this long (and 3 loops) · loops are mastered loud */

export function createMusic({ ctx, volume, mood }) {
  let a = null, master = null, cur = null, pending = null, timer = null, duckUntil = 0;
  const cache = new Map(), order = {};   /* file -> Promise<AudioBuffer | null> (a few kept); mood -> shuffled play order */
  function init() { a = ctx(); if (!a) return false; master = a.createGain(); master.gain.value = 0; master.connect(a.destination); return true; }
  function load(f) {
    if (!cache.has(f)) {
      cache.set(f, fetch('music/' + f).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).then((b) => a.decodeAudioData(b)).catch((e) => { console.warn('music ' + f + ' did not load', e); return null; }));
      for (const k of cache.keys()) { if (cache.size <= 3) break; if (k !== f && (!cur || k !== cur.f)) cache.delete(k); }   /* decoded loops are big: keep the last few */
    }
    return cache.get(f);
  }
  function nextOf(m) {   /* shuffled, every track once before any repeats, never the same one twice in a row */
    const L = TRACKS[m]; let o = order[m];
    if (!o || o.p >= o.list.length) { const last = o && o.list[o.list.length - 1], list = L.map((_, i) => i); for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } if (list.length > 1 && list[0] === last) list.push(list.shift()); o = order[m] = { list, p: 0 }; }
    return L[o.list[o.p++]];
  }
  function fadeOut(c) { const t = a.currentTime; c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(Math.max(0.0001, c.g.gain.value), t); c.g.gain.exponentialRampToValueAtTime(0.0001, t + FADE); c.s.stop(t + FADE + 0.1); setTimeout(() => c.g.disconnect(), (FADE + 0.5) * 1000); }
  async function play(m) {
    const [f, name] = nextOf(m), token = (pending = { m });
    const buf = await load(f); if (pending !== token) return; pending = null;
    if (!buf) { if (cur && cur.mood !== m) { fadeOut(cur); cur = null; } return; }   /* couldn't load: try another on the next tick */
    const t = a.currentTime, g = a.createGain(), s = a.createBufferSource();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + FADE); g.connect(master);
    s.buffer = buf; s.loop = true; s.connect(g); s.start(t);
    if (cur) fadeOut(cur);
    cur = { mood: m, f, name, s, g, until: t + Math.max(MIN_PLAY, buf.duration * 3) };
  }
  function tick() {
    if (!a || a.state !== 'running') return;
    const vol = Math.max(0, Math.min(1, volume())), ducked = a.currentTime < duckUntil;
    master.gain.setTargetAtTime(vol * LEVEL * (ducked ? 0.35 : 1), a.currentTime, ducked ? 0.06 : 0.5);   /* dips under big sound effects */
    if (vol <= 0 && !cur) return;   /* muted: don't download anything */
    const m = TRACKS[mood()] ? mood() : 'day';
    if (pending) { if (pending.m !== m) pending = null; else return; }   /* still loading this place's track */
    if (!cur || cur.mood !== m || a.currentTime > cur.until) play(m);
  }
  return {
    start() { if (timer) return; timer = setInterval(() => { if (!a && !init()) return; tick(); }, 250); },
    nowPlaying: () => (cur ? cur.name : null),
    duck(secs) { if (a) duckUntil = Math.max(duckUntil, a.currentTime + secs); },
  };
}
