// Sound effects and ambience, synthesised in code, plus recorded UI / reward samples from public/sfx (SAMPLES below;
//   Idle Tycoon SFX by Anonimous Studio, see public/sfx/CREDITS.txt). A sampled sound falls back to its synth version until its file loads.
//   - Every effect is layered from three building blocks: FM bells (coins, gems, chimes), filtered noise (impacts,
//     whooshes, footsteps) and pitch-swept tones (thumps, brass). Pitch and level vary a little on every play so
//     repeated sounds never feel robotic.
//   - World sounds go through a reverb that follows where you are (open air, tower hall, mine cave) and can be
//     placed in the world: play(name, { x, z }) pans and fades by distance from the listener.
//   - UI sounds stay dry and centred.
//   - Ambience beds: wind, birds by day and crickets at night outside; machine hum and conveyor rattle in a tower;
//     a low drone and water drips in the mine. They crossfade as you move between places.
//
//   const fx = createSfx({ ctx: (create) => AudioContext|null, volume: () => 0..1, ambience: () => 0..1, onBig: (secs) => {} });
//   fx.play('cash'); fx.play('stomp', { x, z }); fx.step('metal'); fx.listener(x, z, yaw); fx.tick({ where, night, busy });
/* J3 ka-ching ladder: +1 semitone per purchase within `win` s of the last one, back to the root after a pause, capped at `cap` (1 octave). Pure. */
export function ladderStep(lad, t, win = 1.5, cap = 12) { lad.n = t - lad.t < win ? Math.min(cap, lad.n + 1) : 0; lad.t = t; return lad.n; }

/* 10-Theme procedural Web Audio ambient beds (<=4 oscillators + 1 filtered noise node per active bed, zero extra .ogg downloads).
   Wake-up curve scales with floor completion (0..1): 0-15% sub-drone -> 15-50% rhythmic LFO -> 50-95% harmonics + stereo accents -> 100% shimmer. */
export const THEME_BEDS = {
  foundry:   { sub: { f: 55,    type: 'sawtooth', g: 0.44 }, harm: { f: 110.2, type: 'triangle', g: 0.30 }, shimmer: { f: 220,   type: 'sine',     g: 0.16 }, lfo: { f: 1.2,  type: 'sine',     depth: 260 }, noise: { pink: true,  ft: 'lowpass',  f: 420,  q: 1.4, g: 0.34 }, lpBase: 320, lpOpen: 1400, vol: 0.055, accent: 'anvil' },
  crystal:   { sub: { f: 220,   type: 'sine',     g: 0.34 }, harm: { f: 330,   type: 'sine',     g: 0.28 }, shimmer: { f: 440,   type: 'triangle', g: 0.22 }, lfo: { f: 0.45, type: 'sine',     depth: 320 }, noise: { pink: true,  ft: 'bandpass', f: 2400, q: 3.0, g: 0.14 }, lpBase: 380, lpOpen: 2200, vol: 0.048, accent: 'chime' },
  arcade:    { sub: { f: 65.4,  type: 'square',   g: 0.26 }, harm: { f: 130.8, type: 'sawtooth', g: 0.22 }, shimmer: { f: 261.6, type: 'square',   g: 0.14 }, lfo: { f: 4.0,  type: 'square',   depth: 380 }, noise: { pink: false, ft: 'bandpass', f: 1800, q: 2.5, g: 0.12 }, lpBase: 320, lpOpen: 1600, vol: 0.045, accent: 'arp' },
  garden:    { sub: { f: 130.8, type: 'sine',     g: 0.24 }, harm: { f: 196.0, type: 'sine',     g: 0.20 }, shimmer: { f: 392.0, type: 'sine',     g: 0.14 }, lfo: { f: 0.25, type: 'sine',     depth: 280 }, noise: { pink: true,  ft: 'bandpass', f: 650,  q: 0.8, g: 0.46 }, lpBase: 360, lpOpen: 1500, vol: 0.050, accent: 'garden' },
  ice:       { sub: { f: 110,   type: 'sine',     g: 0.25 }, harm: { f: 164.8, type: 'triangle', g: 0.18 }, shimmer: { f: 440,   type: 'sine',     g: 0.16 }, lfo: { f: 0.35, type: 'sine',     depth: 420 }, noise: { pink: true,  ft: 'highpass', f: 2800, q: 1.5, g: 0.36 }, lpBase: 500, lpOpen: 4200, vol: 0.048, accent: 'crackle' },
  quantum:   { sub: { f: 73.4,  type: 'sine',     g: 0.40 }, harm: { f: 74.6,  type: 'sine',     g: 0.38 }, shimmer: { f: 293.6, type: 'sine',     g: 0.18 }, lfo: { f: 1.6,  type: 'sine',     depth: 340 }, noise: { pink: true,  ft: 'bandpass', f: 1400, q: 3.5, g: 0.16 }, lpBase: 320, lpOpen: 1800, vol: 0.052, accent: 'ion' },
  magma:     { sub: { f: 41.2,  type: 'sawtooth', g: 0.50 }, harm: { f: 82.4,  type: 'triangle', g: 0.30 }, shimmer: { f: 164.8, type: 'sine',     g: 0.15 }, lfo: { f: 0.6,  type: 'sine',     depth: 220 }, noise: { pink: true,  ft: 'lowpass',  f: 260,  q: 1.8, g: 0.44 }, lpBase: 280, lpOpen: 1200, vol: 0.060, accent: 'bubble' },
  biolume:   { sub: { f: 138.6, type: 'sine',     g: 0.36 }, harm: { f: 207.7, type: 'triangle', g: 0.28 }, shimmer: { f: 415.3, type: 'sine',     g: 0.18 }, lfo: { f: 0.5,  type: 'sine',     depth: 300 }, noise: { pink: true,  ft: 'bandpass', f: 900,  q: 1.6, g: 0.18 }, lpBase: 340, lpOpen: 1600, vol: 0.050, accent: 'marimba' },
  clockwork: { sub: { f: 98.0,  type: 'sawtooth', g: 0.35 }, harm: { f: 196.0, type: 'sawtooth', g: 0.26 }, shimmer: { f: 392.0, type: 'triangle', g: 0.16 }, lfo: { f: 2.0,  type: 'square',   depth: 360 }, noise: { pink: false, ft: 'bandpass', f: 2200, q: 4.0, g: 0.14 }, lpBase: 320, lpOpen: 1400, vol: 0.050, accent: 'ticktock' },
  cyber:     { sub: { f: 61.7,  type: 'sawtooth', g: 0.38 }, harm: { f: 123.5, type: 'square',   g: 0.22 }, shimmer: { f: 246.9, type: 'sine',     g: 0.16 }, lfo: { f: 4.0,  type: 'triangle', depth: 350 }, noise: { pink: false, ft: 'bandpass', f: 3200, q: 2.2, g: 0.16 }, lpBase: 320, lpOpen: 1700, vol: 0.050, accent: 'telemetry' },
};

export function createSfx({ ctx, volume, ambience, onBig, grid }) {
  let a = null, bus, uiIn, worldIn, sendRoom, sendCave, noiseBuf, pinkBuf, amb = null, nextAmbEvent = 0, nextGust = 0;
  let themeBed = null, nextThemeAccent = 0;
  const L = { x: 0, z: 0, yaw: 0 }, last = {};
  let vmul = 1;   /* frequent sounds vary more (feedback: effects too repetitive) */
  const R = (x, amt = 0.06) => x * (1 + (Math.random() * 2 - 1) * amt * vmul);
  const VARY = { dig: 2.5, hit: 2.5, drop: 2.2, dock: 2, cash: 2, click: 1.8, place: 2, remove: 2, jump: 1.8, land: 2, step_grass: 2.5, step_concrete: 2.5, step_metal: 2.5, step_stone: 2.5, hitmark: 2, clank: 2, gun: 1.6, break: 2.2 };
  const recent = {};
  const N = (base, semis) => base * Math.pow(2, semis / 12);
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  let pmul = 1;   /* J3: pitch multiplier of the sound being played (purchase ladder); tone/bell/samples read it, like vmul */
  const LADDER = new Set(['buy', 'upgrade']), ladder = { t: -9, n: 0 };
  /* T21 (R29): round-robin. Frequent synth sounds step through 4 voicings (pitch + tone colour) in turn, on top of VARY's random wobble;
     QUANT sounds (tower sell chimes) wait for the music's next 16th note (music.grid()) so a busy tower plays in time with the soundtrack. */
  const RR = {}, RR_P = [1, 1.045, 0.965, 1.09], RR_F = [7000, 4200, 10500, 5600], QUANT = new Set(['dock', 'dockGild']);

  // ---------- set-up ----------
  function impulse(secs, decay, bright) {   // a generated reverb tail: filtered noise, a short pre-delay, a few early reflections
    const len = Math.floor(a.sampleRate * secs), b = a.createBuffer(2, len, a.sampleRate), pre = Math.floor(a.sampleRate * 0.012);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let lp = 0;
      for (let i = 0; i < len; i++) { lp += (Math.random() * 2 - 1 - lp) * bright; d[i] = i < pre ? 0 : lp * Math.pow(1 - i / len, decay); }
      for (let k = 0; k < 7; k++) { const at = pre + Math.floor(a.sampleRate * Math.random() * 0.07); d[at] += (Math.random() < 0.5 ? -1 : 1) * (0.45 - k * 0.05); }
    }
    return b;
  }
  function init() {
    a = ctx(true); if (!a) return false;
    bus = a.createGain(); bus.gain.value = 0.9;
    const comp = a.createDynamicsCompressor(); comp.threshold.value = -15; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    bus.connect(comp).connect(a.destination);
    uiIn = a.createGain(); uiIn.connect(bus);
    worldIn = a.createGain(); worldIn.connect(bus);
    const room = a.createConvolver(), cave = a.createConvolver(); room.buffer = impulse(1.4, 3.2, 0.35); cave.buffer = impulse(3.6, 2.1, 0.16);
    sendRoom = a.createGain(); sendCave = a.createGain(); sendRoom.gain.value = 0.12; sendCave.gain.value = 0;
    worldIn.connect(sendRoom).connect(room).connect(bus); worldIn.connect(sendCave).connect(cave).connect(bus);
    noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate); { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    pinkBuf = a.createBuffer(1, a.sampleRate * 4, a.sampleRate);
    { const d = pinkBuf.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0;   // Paul Kellet's pink filter
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + w * 0.5362) * 0.11; } }
    loadSamples();
    return true;
  }
  const ready = (create) => { if (!a) { if (!create) return false; if (!init()) return false; } return a.state === 'running' || create; };

  // ---------- building blocks ----------
  function env(g, t, peak, att, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec); }
  function tone(o) {   // f, to, glide, type, att, dec, vol, lp, lpTo, q, det
    const t = o.t, att = o.att || 0.004, s = a.createOscillator(), g = a.createGain(); s.type = o.type || 'sine'; if (o.det) s.detune.value = o.det;
    s.frequency.setValueAtTime(o.f * pmul, t); if (o.to) s.frequency.exponentialRampToValueAtTime(o.to * pmul, t + (o.glide || att + o.dec));
    env(g, t, o.vol, att, o.dec); let n = s;
    if (o.lp) { const f = a.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = o.q || 0.7; f.frequency.setValueAtTime(o.lp, t); if (o.lpTo) f.frequency.exponentialRampToValueAtTime(o.lpTo, t + att + o.dec); n.connect(f); n = f; }
    n.connect(g).connect(o.out); s.start(t); s.stop(t + att + o.dec + 0.05);
  }
  function bell(o) {   // FM bell: f, ratio, index, att, dec, vol
    const t = o.t, att = o.att || 0.002, c = a.createOscillator(), m = a.createOscillator(), mg = a.createGain(), g = a.createGain();
    c.frequency.value = o.f * pmul; m.frequency.value = o.f * pmul * (o.ratio || 3.5);
    mg.gain.setValueAtTime(o.f * (o.index || 2), t); mg.gain.exponentialRampToValueAtTime(o.f * 0.02 + 0.01, t + att + o.dec);
    m.connect(mg).connect(c.frequency); env(g, t, o.vol, att, o.dec); c.connect(g).connect(o.out);
    const end = t + att + o.dec + 0.05; c.start(t); m.start(t); c.stop(end); m.stop(end);
  }
  function burst(o) {   // filtered noise: ft (filter type), f, to, q, att, d, vol, pink
    const t = o.t, att = o.att || 0.002, s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain(), buf = o.pink ? pinkBuf : noiseBuf;
    s.buffer = buf; fl.type = o.ft || 'bandpass'; fl.Q.value = o.q ?? 1; fl.frequency.setValueAtTime(o.f, t); if (o.to) fl.frequency.exponentialRampToValueAtTime(o.to, t + att + o.d);
    env(g, t, o.vol, att, o.d); s.connect(fl).connect(g).connect(o.out);
    const len = att + o.d + 0.05; s.start(t, Math.random() * Math.max(0, buf.duration - len - 0.05)); s.stop(t + len);
  }
  function brass(t, out, f, dur, vol) {   // two detuned saws through an opening low-pass: a soft synth-brass stab
    for (const det of [-8, 8]) tone({ t, out, f, type: 'sawtooth', det, att: 0.03, dec: dur, vol: vol / 2, lp: 700, lpTo: 2600, q: 1 });
  }
  const sparkle = (t, out, base, n, step, vol, dec = 0.35) => { for (let i = 0; i < n; i++) bell({ t: t + i * step, out, f: N(base, PENTA[i % PENTA.length]), ratio: 3.01, index: 1.1, dec, vol }); };
  const coin = (t, out, k, f = 2093) => { burst({ t, out, d: 0.012, vol: 0.09 * k, ft: 'highpass', f: 4500 }); bell({ t, out, f: R(f, 0.02), ratio: 2.76, index: 0.9, dec: 0.22, vol: 0.05 * k }); bell({ t: t + 0.06, out, f: R(f * 1.335, 0.02), ratio: 2.76, index: 0.9, dec: 0.42, vol: 0.06 * k }); };

  // ---------- the sounds ----------
  // each gets (start time, output node, loudness 0..1, options)
  const D = {
    purr: (t, out, k) => {   /* 🐱 Purr Tycoon pet: a soft rumble (low pink-noise pulses ~24 Hz) + a quiet hum */
      const n = 7 + Math.floor(Math.random() * 3), f = R(210, 0.12);
      for (let i = 0; i < n; i++) burst({ t: t + i * 0.042, out, pink: true, ft: 'lowpass', f, q: 2.5, att: 0.012, d: 0.03, vol: 0.16 * k * (1 - i / (n + 2)) });
      tone({ t, out, f: R(92, 0.05), to: 84, att: 0.03, dec: n * 0.042, vol: 0.03 * k, type: 'triangle', lp: 300 });
    },
    meow: (t, out, k) => {   /* 🐱 a small synth meow: rising then falling saw through a moving low-pass */
      tone({ t, out, f: R(520, 0.08), to: 880, glide: 0.16, type: 'sawtooth', att: 0.03, dec: 0.16, vol: 0.035 * k, lp: 1200, lpTo: 2600, q: 4 });
      tone({ t: t + 0.17, out, f: 880, to: 470, glide: 0.24, type: 'sawtooth', att: 0.01, dec: 0.26, vol: 0.03 * k, lp: 2600, lpTo: 900, q: 4 });
    },
    click: (t, out, k) => { burst({ t, out, d: 0.016, vol: 0.1 * k, f: R(3400, 0.1), q: 2 }); tone({ t, out, f: R(1500, 0.04), dec: 0.025, vol: 0.04 * k }); },
    open: (t, out, k) => { burst({ t, out, att: 0.05, d: 0.14, vol: 0.05 * k, f: 500, to: 2800, q: 1.2 }); tone({ t: t + 0.03, out, f: 880, to: 1320, glide: 0.07, dec: 0.12, vol: 0.03 * k, type: 'triangle' }); },
    close: (t, out, k) => { burst({ t, out, att: 0.02, d: 0.12, vol: 0.04 * k, f: 2400, to: 500, q: 1.2 }); tone({ t, out, f: 1100, to: 700, glide: 0.07, dec: 0.09, vol: 0.025 * k, type: 'triangle' }); },
    notify: (t, out, k) => { bell({ t, out, f: 1047, ratio: 2, index: 0.6, dec: 0.3, vol: 0.045 * k }); bell({ t: t + 0.08, out, f: 1568, ratio: 2, index: 0.6, dec: 0.5, vol: 0.045 * k }); },
    error: (t, out, k) => { tone({ t, out, f: 330, to: 250, dec: 0.1, vol: 0.08 * k, type: 'triangle', lp: 1400 }); tone({ t: t + 0.11, out, f: 247, to: 196, dec: 0.16, vol: 0.08 * k, type: 'triangle', lp: 1200 }); },
    reel: (t, out, k) => { burst({ t, out, d: 0.008, vol: 0.12 * k, ft: 'highpass', f: 3000 }); tone({ t, out, f: R(2200, 0.05), dec: 0.018, vol: 0.03 * k, type: 'triangle' }); },
    place: (t, out, k) => { tone({ t, out, f: R(190), to: 85, dec: 0.14, vol: 0.22 * k }); burst({ t, out, d: 0.05, vol: 0.1 * k, ft: 'lowpass', f: 1500 }); bell({ t: t + 0.012, out, f: R(1600), ratio: 2.4, index: 1, dec: 0.09, vol: 0.03 * k }); },
    remove: (t, out, k) => { tone({ t, out, f: 420, to: 180, dec: 0.16, vol: 0.08 * k, type: 'triangle' }); burst({ t, out, d: 0.1, vol: 0.05 * k, f: 1800, to: 600 }); },
    cash: (t, out, k) => coin(t, out, k),
    collect: (t, out, k) => {
      const notes = [2093, 2349, 2637, 3136, 3520];
      for (let i = 0; i < 10; i++) coin(t + i * 0.045 + Math.random() * 0.02, out, k * (1 - i * 0.06), notes[Math.floor(Math.random() * notes.length)]);
      for (const s of [0, 4, 7]) tone({ t, out, f: N(523, s), type: 'triangle', att: 0.02, dec: 0.7, vol: 0.035 * k });
      burst({ t, out, att: 0.1, d: 0.4, vol: 0.03 * k, ft: 'highpass', f: 6000 });
    },
    upgrade: (t, out, k) => {
      tone({ t, out, f: 165, to: 110, dec: 0.07, vol: 0.09 * k, type: 'sine' });
      burst({ t, out, att: 0.09, d: 0.2, vol: 0.055 * k, f: 380, to: 4800, q: 0.95 });
      [0, 4, 7, 12].forEach((s, i) => { tone({ t: t + 0.06 + i * 0.048, out, f: N(523, s), type: 'triangle', dec: 0.24, vol: 0.065 * k }); bell({ t: t + 0.06 + i * 0.048, out, f: N(1047, s), ratio: 2, index: 0.85, dec: 0.36, vol: 0.026 * k }); });
      bell({ t: t + 0.24, out, f: N(1047, 19), ratio: 3.01, index: 0.65, dec: 0.42, vol: 0.02 * k });
    },
    level: (t, out, k) => {
      brass(t, out, 262, 0.25, 0.09 * k); brass(t, out, 330, 0.25, 0.07 * k); brass(t, out, 392, 0.25, 0.07 * k);
      for (const f of [523, 659, 784, 1047]) brass(t + 0.2, out, f / 2, 0.7, 0.06 * k);
      sparkle(t + 0.2, out, 1047, 7, 0.05, 0.035 * k, 0.5);
      burst({ t: t + 0.05, out, att: 0.25, d: 0.6, vol: 0.035 * k, ft: 'highpass', f: 6500 });
      tone({ t: t + 0.2, out, f: 65, dec: 0.5, vol: 0.18 * k });
    },
    quest: (t, out, k) => { bell({ t, out, f: 784, ratio: 2, index: 0.8, dec: 0.4, vol: 0.06 * k }); bell({ t: t + 0.09, out, f: 1175, ratio: 2, index: 0.8, dec: 0.6, vol: 0.06 * k }); brass(t + 0.09, out, 392, 0.4, 0.05 * k); },
    achievement: (t, out, k) => {
      const chords = [[262, 330, 392], [349, 440, 523], [392, 494, 587], [523, 659, 784]];
      chords.forEach((c, i) => c.forEach((f) => brass(t + i * 0.16, out, f, i === 3 ? 0.9 : 0.16, (i === 3 ? 0.07 : 0.05) * k)));
      sparkle(t + 0.48, out, 1568, 8, 0.045, 0.03 * k, 0.6);
      burst({ t, out, att: 0.45, d: 0.9, vol: 0.04 * k, ft: 'highpass', f: 6000 });
      tone({ t: t + 0.48, out, f: 70, to: 45, dec: 0.6, vol: 0.25 * k });
    },
    ascend: (t, out, k) => {   /* ⭐ J7 Ascension: a 2 s rising sweep into a wide major chord, a sub drop and sparkles */
      burst({ t, out, att: 1.6, d: 0.5, vol: 0.06 * k, f: 200, to: 9000, q: 1.2 });
      for (const s of [0, 7, 12]) tone({ t, out, f: N(131, s), to: N(262, s), type: 'sawtooth', att: 1.5, dec: 0.4, vol: 0.022 * k, lp: 2600 });
      for (const f of [262, 330, 392, 523, 659, 784]) brass(t + 1.7, out, f, 1.6, 0.05 * k);
      tone({ t: t + 1.7, out, f: 82, to: 41, dec: 1.2, vol: 0.3 * k }); sparkle(t + 1.7, out, 1568, 14, 0.06, 0.035 * k, 1.2);
      burst({ t: t + 1.7, out, att: 0.02, d: 1.4, vol: 0.05 * k, ft: 'highpass', f: 5000 });
    },
    medal: (t, out, k) => {
      [0, 7, 12, 16].forEach((s, i) => bell({ t: t + i * 0.12, out, f: N(784, s), ratio: 3.5, index: 1.4, att: 0.003, dec: 1.4, vol: 0.06 * k }));
      burst({ t: t + 0.3, out, att: 0.3, d: 0.8, vol: 0.03 * k, ft: 'highpass', f: 7000 });
    },
    win: (t, out, k) => { [0, 4, 7, 12, 16].forEach((s, i) => { bell({ t: t + i * 0.07, out, f: N(659, s), ratio: 2, index: 0.9, dec: 0.5, vol: 0.05 * k }); tone({ t: t + i * 0.07, out, f: N(330, s), type: 'triangle', dec: 0.3, vol: 0.04 * k }); }); brass(t + 0.35, out, 330, 0.6, 0.07 * k); brass(t + 0.35, out, 415, 0.6, 0.05 * k); brass(t + 0.35, out, 494, 0.6, 0.05 * k); },
    lucky: (t, out, k) => { sparkle(t, out, 880, 11, 0.035, 0.045 * k, 0.4); burst({ t, out, att: 0.2, d: 0.5, vol: 0.035 * k, ft: 'highpass', f: 7000 }); },
    gem: (t, out, k) => { const b = R(1568, 0.03); [0, 4, 7, 12, 19].forEach((s, i) => bell({ t: t + i * 0.05, out, f: N(b, s), ratio: 3.01, index: 1.15, dec: i === 4 ? 0.65 : 0.48, vol: (i === 4 ? 0.035 : 0.05) * k })); burst({ t, out, att: 0.04, d: 0.36, vol: 0.028 * k, ft: 'highpass', f: 7200 }); },
    hitmark: (t, out, k, o) => { const c = o && o.crit; bell({ t, out, f: c ? 3600 : 2900, ratio: 2.01, index: 0.6, dec: c ? 0.12 : 0.06, vol: (c ? 0.07 : 0.05) * k }); burst({ t, out, d: 0.025, vol: 0.08 * k, f: 5200, q: 2 }); },
    kill: (t, out, k) => { bell({ t, out, f: 1568, ratio: 2, index: 0.8, dec: 0.18, vol: 0.06 * k }); bell({ t: t + 0.06, out, f: 2349, ratio: 2, index: 0.8, dec: 0.25, vol: 0.06 * k }); tone({ t, out, f: 120, to: 50, dec: 0.12, vol: 0.18 * k }); },
    clank: (t, out, k) => { bell({ t, out, f: R(820, 0.05), ratio: 2.76, index: 3, dec: 0.3, vol: 0.06 * k }); burst({ t, out, d: 0.04, vol: 0.1 * k, f: 3000, q: 3 }); },
    hit: (t, out, k) => { bell({ t, out, f: R(1900, 0.08), ratio: 3.7, index: 1.6, dec: 0.07, vol: 0.05 * k }); burst({ t, out, d: 0.07, vol: 0.24 * k, f: R(1100, 0.15), q: 1.4 }); tone({ t, out, f: R(140), to: 70, dec: 0.08, vol: 0.16 * k }); },
    dig: (t, out, k, o) => { const h = o.hard || 0; burst({ t, out, d: 0.06, vol: 0.16 * k, f: R(3000 - h * 500, 0.12), q: 1.3 }); bell({ t, out, f: R(1500 + h * 300, 0.1), ratio: 3.3, index: 1.2, dec: 0.05, vol: 0.03 * k }); tone({ t, out, f: R(120), to: 70, dec: 0.06, vol: 0.1 * k }); },
    break: (t, out, k) => {
      for (let i = 0; i < 6; i++) burst({ t: t + Math.random() * 0.18, out, d: 0.04 + Math.random() * 0.06, vol: (0.1 + Math.random() * 0.12) * k, f: 400 + Math.random() * 1400, q: 1.8 });
      tone({ t, out, f: 110, to: 50, dec: 0.2, vol: 0.24 * k }); burst({ t, out, d: 0.25, vol: 0.1 * k, ft: 'lowpass', f: 700, pink: true });
    },
    alarm: (t, out, k) => { for (let i = 0; i < 4; i++) tone({ t: t + i * 0.18, out, f: i % 2 ? 660 : 880, to: i % 2 ? 620 : 840, type: 'triangle', att: 0.01, dec: 0.16, vol: 0.09 * k, lp: 2200 }); },
    boss: (t, out, k) => {
      const sh = a.createWaveShaper(), curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 4); } sh.curve = curve;
      const lp = a.createBiquadFilter(), g = a.createGain(); lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.setValueAtTime(250, t); lp.frequency.exponentialRampToValueAtTime(1300, t + 0.35); lp.frequency.exponentialRampToValueAtTime(180, t + 1.4);
      env(g, t, 0.16 * k, 0.12, 1.3); sh.connect(lp).connect(g).connect(out);
      for (const f of [62, 93, 64.5]) { const s = a.createOscillator(); s.type = 'sawtooth'; s.frequency.setValueAtTime(f, t); s.frequency.exponentialRampToValueAtTime(f * 0.8, t + 1.4); s.connect(sh); s.start(t); s.stop(t + 1.5); }
      burst({ t, out, att: 0.1, d: 1.2, vol: 0.2 * k, ft: 'lowpass', f: 320, pink: true });
    },
    /* Basement 2.0: boss warnings and attacks */
    warn: (t, out, k) => { tone({ t, out, f: 880, to: 660, type: 'triangle', att: 0.005, dec: 0.12, vol: 0.035 * k, lp: 2600 }); },
    charge: (t, out, k) => { tone({ t, out, f: 220, to: 1400, glide: 0.6, type: 'sawtooth', att: 0.05, dec: 0.6, vol: 0.03 * k, lp: 900, lpTo: 3200, q: 3 }); },
    zap: (t, out, k) => { tone({ t, out, f: 1800, to: 300, type: 'sawtooth', att: 0.002, dec: 0.18, vol: 0.06 * k, lp: 5000 }); burst({ t, out, d: 0.12, vol: 0.12 * k, f: 3500, q: 1 }); },
    rumble: (t, out, k) => { tone({ t, out, f: 55, to: 35, dec: 0.9, vol: 0.25 * k }); burst({ t, out, att: 0.15, d: 0.8, vol: 0.12 * k, ft: 'lowpass', f: 260, pink: true }); },
    puDrop: (t, out, k) => { [0, 7, 12].forEach((s, i) => bell({ t: t + i * 0.05, out, f: N(880, s), ratio: 2, index: 1, dec: 0.28, vol: 0.045 * k })); },
    puGet: (t, out, k, o) => {
      const kd = o && o.kind;
      if (kd === 'nuke') { tone({ t, out, f: 90, to: 28, dec: 0.9, vol: 0.35 * k }); burst({ t, out, d: 0.7, vol: 0.26 * k, ft: 'lowpass', f: 900, pink: true }); [0, 4, 7, 12].forEach((s, i) => brass(t + 0.12 + i * 0.06, out, N(330, s), 0.45, 0.06 * k)); return; }
      const base = kd === 'instakill' ? 440 : kd === 'overdrive' ? 587 : 523;
      [0, 4, 7, 12].forEach((s, i) => { bell({ t: t + i * 0.045, out, f: N(base, s), ratio: 2.01, index: 1.1, dec: 0.32, vol: 0.06 * k }); tone({ t: t + i * 0.045, out, f: N(base / 2, s), type: 'triangle', dec: 0.22, vol: 0.05 * k }); });
    },
    pack: (t, out, k) => { [0, 4, 7, 11, 12, 16].forEach((s, i) => bell({ t: t + i * 0.045, out, f: N(523, s), ratio: 2.5, index: 1.4, dec: 0.45, vol: 0.055 * k })); tone({ t, out, f: 180, to: 720, glide: 0.25, type: 'sawtooth', dec: 0.3, vol: 0.06 * k, lp: 2800 }); },
    mystery: (t, out, k) => { [0, 3, 7, 10, 12, 15].forEach((s, i) => bell({ t: t + i * 0.055, out, f: N(440, s), ratio: 2, index: 0.9, dec: 0.24, vol: 0.05 * k })); },
    round: (t, out, k) => { tone({ t, out, f: 98, to: 65, dec: 0.6, vol: 0.22 * k }); [0, 7, 12].forEach((s, i) => brass(t + i * 0.09, out, N(220, s), 0.5, 0.06 * k)); },
    gunSwap: (t, out, k) => {
      burst({ t, out, att: 0.002, d: 0.04, vol: 0.07 * k, f: 1400, to: 900, q: 1.8 });
      burst({ t: t + 0.075, out, att: 0.001, d: 0.025, vol: 0.08 * k, f: 3400, q: 3.2 });
      tone({ t: t + 0.075, out, f: 220, to: 110, dec: 0.04, vol: 0.07 * k });
    },
    gunReload: (t, out, k) => {
      /* mag release -> mag seat thump -> crisp slide rack */
      burst({ t: t + 0.08, out, att: 0.001, d: 0.025, vol: 0.07 * k, f: 2800, q: 3 });
      burst({ t: t + 0.14, out, att: 0.002, d: 0.05, vol: 0.05 * k, f: 1100, to: 650, q: 1.5 });
      tone({ t: t + 0.44, out, f: 165, to: 72, dec: 0.06, vol: 0.14 * k });
      burst({ t: t + 0.44, out, att: 0.001, d: 0.035, vol: 0.09 * k, f: 1900, q: 2.2 });
      burst({ t: t + 0.68, out, att: 0.001, d: 0.032, vol: 0.09 * k, f: 3200, to: 4200, q: 2.8 });
      burst({ t: t + 0.76, out, att: 0.001, d: 0.038, vol: 0.11 * k, f: 4100, to: 2200, q: 2.4 });
      tone({ t: t + 0.76, out, f: 240, to: 95, dec: 0.045, vol: 0.09 * k });
    },
    gun: (t, out, k, o) => {
      const g = o.kind || 'pistol';
      if (g === 'rail') { tone({ t, out, f: 2600, to: 110, type: 'sawtooth', att: 0.001, dec: 0.36, vol: 0.10 * k, lp: 6500 }); tone({ t, out, f: 72, to: 28, dec: 0.42, vol: 0.36 * k }); burst({ t, out, d: 0.32, vol: 0.15 * k, ft: 'highpass', f: 2800 }); burst({ t: t + 0.34, out, d: 0.04, vol: 0.08 * k, f: 2600, q: 3 }); return; }
      if (g === 'minigun') { const sp = o.spin || 0; burst({ t, out, att: 0.001, d: 0.038, vol: 0.13 * k, f: R(2100 + sp * 800, 0.1), to: 520, q: 0.9 }); tone({ t, out, f: 96 + sp * 30, to: 42, dec: 0.055, vol: 0.14 * k }); tone({ t, out, f: 200 + sp * 500, type: 'sawtooth', att: 0.01, dec: 0.08, vol: (0.012 + sp * 0.022) * k, lp: 1900 }); return; }
      if (g === 'flamer') { burst({ t, out, att: 0.02, d: 0.16, vol: 0.10 * k, ft: 'lowpass', f: R(900, 0.2), pink: true }); burst({ t, out, d: 0.08, vol: 0.04 * k, ft: 'highpass', f: 4000 }); return; }
      if (g === 'frost') { burst({ t, out, att: 0.01, d: 0.12, vol: 0.07 * k, ft: 'highpass', f: R(5000, 0.1) }); bell({ t, out, f: R(2600, 0.05), ratio: 3.1, index: 0.7, dec: 0.1, vol: 0.03 * k }); return; }
      if (g === 'swarm') { for (let i = 0; i < 4; i++) burst({ t: t + i * 0.035, out, att: 0.01, d: 0.25, vol: 0.07 * k, f: 700, to: 2600, q: 0.8 }); tone({ t, out, f: 120, to: 46, dec: 0.22, vol: 0.24 * k }); return; }
      if (g === 'saw') { tone({ t, out, f: 700, to: 1550, glide: 0.3, type: 'sawtooth', att: 0.01, dec: 0.4, vol: 0.05 * k, lp: 3200 }); burst({ t, out, d: 0.06, vol: 0.11 * k, f: 2100, q: 2 }); return; }
      if (g === 'voidray') { tone({ t, out, f: R(140, 0.03), to: 120, type: 'sawtooth', att: 0.01, dec: 0.12, vol: 0.04 * k, lp: 1200 }); tone({ t, out, f: 560, type: 'sine', att: 0.01, dec: 0.1, vol: 0.025 * k }); return; }
      if (g === 'plasma') {   /* Storm Coil: sharp electric crack + heavy discharge thump */
        tone({ t, out, f: R(1450, 0.05), to: 160, type: 'sawtooth', att: 0.001, dec: 0.13, vol: 0.08 * k, lp: 4500 }); tone({ t, out, f: 110, to: 44, dec: 0.11, vol: 0.18 * k }); burst({ t, out, att: 0.001, d: 0.065, vol: 0.18 * k, f: 3800, q: 1.1 });
        for (let i = 1; i <= 4; i++) burst({ t: t + 0.03 * i + Math.random() * 0.02, out, d: 0.015, vol: 0.06 * k, f: 4500 + Math.random() * 2000, q: 3 }); return;
      }
      if (g === 'rifle') {   /* Thumper M32: deep 40mm thoomp + drum index click */
        tone({ t, out, f: R(98, 0.05), to: 34, dec: 0.34, vol: 0.44 * k }); burst({ t, out, att: 0.001, d: 0.24, vol: 0.22 * k, ft: 'lowpass', f: 950, to: 180, pink: true });
        burst({ t: t + 0.01, out, d: 0.05, vol: 0.08 * k, f: 2400, q: 1.4 }); burst({ t: t + 0.18, out, d: 0.03, vol: 0.07 * k, f: 3200, q: 4 }); burst({ t: t + 0.24, out, d: 0.03, vol: 0.06 * k, f: 2500, q: 4 }); return;
      }
      if (g === 'smg') {   /* Tactical SMG: crisp supersonic snap + tight sub punch + bolt clack */
        burst({ t, out, att: 0.001, d: 0.042, vol: 0.17 * k, f: R(2400, 0.1), to: 650, q: 0.85 });
        burst({ t, out, att: 0.001, d: 0.016, vol: 0.11 * k, ft: 'highpass', f: 3800 });
        tone({ t, out, f: R(130, 0.06), to: 48, dec: 0.065, vol: 0.16 * k });
        burst({ t: t + 0.02, out, d: 0.018, vol: 0.06 * k, f: 4600, q: 3.2 });
        return;
      }
      /* Tactical .45 Pistol & Trench Pump Shotgun: punchy Spawn Ops crack + deep chest thump + slide snap + brass tinkle */
      const heavy = g === 'shotgun' ? 1.65 : 1.38;
      burst({ t, out, att: 0.001, d: 0.045 + 0.055 * heavy, vol: 0.26 * heavy * k, f: R(2100, 0.08), to: 460, q: 0.8 });
      burst({ t, out, att: 0.001, d: 0.022, vol: 0.16 * heavy * k, ft: 'highpass', f: 3600 });   /* sharp muzzle crack */
      tone({ t, out, f: R(155 / heavy + 42, 0.05), to: 38, dec: 0.085 + 0.08 * heavy, vol: 0.28 * heavy * k });   /* chest punch */
      if (g === 'shotgun') {
        burst({ t: t + 0.025, out, d: 0.34, vol: 0.09 * k, ft: 'lowpass', f: 950, pink: true });
        burst({ t: t + 0.28, out, d: 0.045, vol: 0.10 * k, f: 1850, q: 2.8 });   /* chik- */
        burst({ t: t + 0.39, out, d: 0.055, vol: 0.11 * k, f: 1250, q: 2.6 });   /* -chak! */
      } else {
        burst({ t: t + 0.024, out, d: 0.022, vol: 0.08 * k, f: 4400, q: 3.2 });   /* crisp steel slide blowback */
        bell({ t: t + 0.18 + Math.random() * 0.06, out, f: R(5200, 0.08), ratio: 2.4, index: 0.4, dec: 0.04, vol: 0.014 * k });   /* brass casing bounce */
      }
      burst({ t, out, d: 0.14 + 0.1 * heavy, vol: 0.07 * heavy * k, ft: 'lowpass', f: 420, pink: true });   /* studio room tail */
    },
    stomp: (t, out, k) => {
      tone({ t, out, f: 70, to: 28, dec: 0.9, vol: 0.5 * k }); burst({ t, out, d: 0.9, vol: 0.35 * k, ft: 'lowpass', f: 600, to: 120, pink: true });
      for (let i = 0; i < 8; i++) burst({ t: t + 0.05 + Math.random() * 0.5, out, d: 0.05, vol: 0.06 * k, f: 500 + Math.random() * 1500, q: 2 });
    },
    elevator: (t, out, k) => { burst({ t, out, att: 0.2, d: 0.35, vol: 0.04 * k, f: 300, to: 1400, q: 0.8 }); bell({ t: t + 0.25, out, f: 1319, ratio: 3.5, index: 1, dec: 0.9, vol: 0.06 * k }); bell({ t: t + 0.42, out, f: 1047, ratio: 3.5, index: 1, dec: 1.1, vol: 0.06 * k }); },
    overdrive: (t, out, k) => {
      tone({ t, out, f: 90, to: 720, glide: 0.7, type: 'sawtooth', att: 0.05, dec: 0.7, vol: 0.07 * k, lp: 400, lpTo: 4000, q: 4 });
      tone({ t: t + 0.7, out, f: 85, to: 40, dec: 0.5, vol: 0.3 * k }); burst({ t: t + 0.7, out, d: 0.5, vol: 0.06 * k, ft: 'highpass', f: 5000 });
      for (const f of [262, 330, 392, 523]) brass(t + 0.7, out, f, 0.6, 0.05 * k);
    },
    /* J5: a floor is built: a quick rising arpeggio landing on a soft chord; every 10th floor adds brass, sparkle and a low hit */
    floorUp: (t, out, k) => { [0, 4, 7, 12].forEach((s, i) => { tone({ t: t + i * 0.06, out, f: N(392, s), type: 'triangle', att: 0.01, dec: 0.5 - i * 0.05, vol: 0.05 * k }); bell({ t: t + i * 0.06, out, f: N(784, s), ratio: 2, index: 0.7, dec: 0.4, vol: 0.02 * k }); }); burst({ t, out, att: 0.15, d: 0.2, vol: 0.03 * k, f: 400, to: 3000, q: 0.9 }); },
    floorTen: (t, out, k) => { D.floorUp(t, out, k); for (const f of [392, 494, 587, 784]) brass(t + 0.26, out, f / 2, 0.8, 0.055 * k); sparkle(t + 0.3, out, 1568, 7, 0.05, 0.03 * k, 0.5); tone({ t: t + 0.26, out, f: 65, dec: 0.5, vol: 0.18 * k }); },
    /* J4: something just became affordable: one soft, high two-note glint (the client plays it at most every 2.5 s) */
    ready: (t, out, k) => { bell({ t, out, f: 2637, ratio: 3.01, index: 0.6, dec: 0.18, vol: 0.02 * k }); bell({ t: t + 0.07, out, f: 3520, ratio: 3.01, index: 0.6, dec: 0.3, vol: 0.022 * k }); },
    // factory lines (played with { near: true } at the machine's position)
    drop: (t, out, k) => { tone({ t, out, f: R(185, 0.12), to: 105, dec: 0.07, vol: 0.09 * k }); burst({ t, out, d: 0.035, vol: 0.045 * k, f: R(1300, 0.2), q: 1.5 }); },
    /* o.tier 0..6 = the line's value tier (client lineTier): richer ore sells with a higher, longer ka-ching (R28) */
    dock: (t, out, k, o) => { const v = Math.min(6, (o && o.tier) | 0); burst({ t, out, d: 0.01, vol: 0.03 * k, ft: 'highpass', f: 5000 }); bell({ t, out, f: R(N(1397, PENTA[v]), 0.03), ratio: 2.76, index: 0.6 + 0.08 * v, dec: 0.12 + 0.03 * v, vol: 0.035 * k }); if (v >= 3) bell({ t: t + 0.045, out, f: R(N(1397, PENTA[v] + 7), 0.02), ratio: 2.76, index: 0.5, dec: 0.1 + 0.02 * v, vol: 0.018 * k }); },
    dockGild: (t, out, k, o) => { const v = Math.min(6, (o && o.tier) | 0) >> 1; bell({ t, out, f: R(N(2349, 2 * v), 0.02), ratio: 2.76, index: 0.8, dec: 0.18, vol: 0.04 * k }); bell({ t: t + 0.05, out, f: R(N(3136, 2 * v), 0.02), ratio: 2.76, index: 0.8, dec: 0.3, vol: 0.045 * k }); sparkle(t + 0.1, out, N(1760, 2 * v), 3 + v, 0.035, 0.016 * k, 0.25); },
    doorOpen: (t, out, k) => { burst({ t, out, att: 0.06, d: 0.4, vol: 0.045 * k, f: 420, to: 220, q: 0.7 }); tone({ t: t + 0.36, out, f: 120, to: 70, dec: 0.12, vol: 0.07 * k }); bell({ t: t + 0.12, out, f: 784, ratio: 2.4, index: 1.4, dec: 0.9, vol: 0.025 * k }); },   /* 🚪 a portal door swings open */
    portal: (t, out, k) => { tone({ t, out, f: 180, to: 900, glide: 0.45, type: 'sine', att: 0.03, dec: 0.6, vol: 0.06 * k }); burst({ t, out, att: 0.08, d: 0.55, vol: 0.05 * k, f: 2400, to: 350, q: 1.6 }); sparkle(t + 0.2, out, 784, 5, 0.05, 0.03 * k); },   /* 🌀 stepping through */
    flap: (t, out, k) => { for (let i = 0; i < 8; i++) burst({ t: t + i * 0.05 + Math.random() * 0.012, out, att: 0.004, d: 0.035, vol: 0.06 * k * (1 - i * 0.09), ft: 'lowpass', f: R(1000, 0.25) }); },   /* 🕊️ pigeons taking off */
    jump: (t, out, k) => burst({ t, out, att: 0.01, d: 0.1, vol: 0.04 * k, f: 900, to: 1800, q: 0.8 }),
    land: (t, out, k) => { tone({ t, out, f: 120, to: 60, dec: 0.08, vol: 0.12 * k }); burst({ t, out, d: 0.05, vol: 0.07 * k, ft: 'lowpass', f: 900 }); },
    step_grass: (t, out, k) => { burst({ t, out, att: 0.008, d: R(0.08), vol: 0.07 * k, ft: 'lowpass', f: R(1100, 0.2) }); burst({ t: t + 0.01, out, d: 0.05, vol: 0.03 * k, ft: 'highpass', f: R(5000, 0.2) }); },
    step_concrete: (t, out, k) => { burst({ t, out, d: 0.045, vol: 0.085 * k, f: R(1500, 0.15), q: 1.2 }); tone({ t, out, f: R(110, 0.1), to: 70, dec: 0.05, vol: 0.08 * k }); },
    step_metal: (t, out, k) => { burst({ t, out, d: 0.04, vol: 0.065 * k, f: R(2400, 0.15), q: 2 }); bell({ t, out, f: R(520, 0.1), ratio: 2.7, index: 1.5, dec: 0.09, vol: 0.02 * k }); tone({ t, out, f: 95, to: 60, dec: 0.05, vol: 0.07 * k }); },
    step_stone: (t, out, k) => { burst({ t, out, d: 0.05, vol: 0.085 * k, f: R(900, 0.15), q: 1 }); burst({ t, out, d: 0.06, vol: 0.025 * k, ft: 'highpass', f: R(3200, 0.2) }); tone({ t, out, f: 90, to: 60, dec: 0.05, vol: 0.07 * k }); },
    // ---------- dopamine & escalating feedback ----------
    combo: (t, out, k, o) => {   /* ascending pentatonic chime (C5..C7) climbing smoothly with opts.n (1..50) + harmonic sparkle overtone */
      const n = Math.max(1, Math.min(50, (o && Number.isFinite(o.n) ? o.n : 1) | 0));
      const semi = n <= PENTA.length ? PENTA[n - 1] : PENTA[PENTA.length - 1] + Math.min(7, (n - PENTA.length) * 0.18);
      const f = N(523.25, semi);
      bell({ t, out, f, ratio: 2.0, index: 0.85, att: 0.002, dec: 0.24, vol: 0.075 * k });
      tone({ t, out, f: f * 0.5, type: 'triangle', att: 0.003, dec: 0.16, vol: 0.04 * k, lp: 3200 });
      bell({ t: t + 0.022, out, f: Math.min(6272, f * 2), ratio: 3.01, index: 1.0, att: 0.002, dec: 0.3, vol: (0.028 + Math.min(0.02, n * 0.0005)) * k });
      if (n >= 5) burst({ t, out, d: 0.035, vol: 0.022 * k, ft: 'highpass', f: 6500 });
    },
    feverStart: (t, out, k) => {   /* rising 220->880 Hz synth sweep + warm 65 Hz sub-bass drop + major-9th shimmer chord */
      for (const det of [-9, 9]) tone({ t, out, f: 220, to: 880, glide: 0.34, type: 'sawtooth', det, att: 0.02, dec: 0.36, vol: 0.045 * k, lp: 550, lpTo: 5200, q: 2.2 });
      burst({ t, out, att: 0.24, d: 0.22, vol: 0.055 * k, f: 320, to: 6400, q: 1.1 });
      const drop = t + 0.32;
      tone({ t: drop, out, f: 65, to: 38, glide: 0.45, type: 'sine', att: 0.005, dec: 0.65, vol: 0.3 * k });
      [0, 4, 7, 11, 14].forEach((s, i) => {
        brass(drop, out, N(261.63, s), 0.95, (i === 0 ? 0.055 : 0.042) * k);
        bell({ t: drop + i * 0.032, out, f: N(523.25, s), ratio: 3.01, index: 1.0, att: 0.003, dec: 0.85, vol: 0.036 * k });
      });
      sparkle(drop + 0.06, out, 1046.5, 6, 0.045, 0.028 * k, 0.55);
      burst({ t: drop, out, att: 0.02, d: 0.7, vol: 0.04 * k, ft: 'highpass', f: 6000 });
    },
    wheelTick: (t, out, k) => {   /* crisp tactile roulette peg click (1800 Hz short bandpass impulse, 14 ms) */
      burst({ t, out, ft: 'bandpass', f: R(1800, 0.04), q: 4.5, att: 0.001, d: 0.014, vol: 0.24 * k });
      tone({ t, out, f: R(920, 0.05), to: 380, glide: 0.012, type: 'triangle', att: 0.001, dec: 0.014, vol: 0.09 * k });
    },
    wheelWin: (t, out, k) => {   /* bright ascending 4-note arpeggio + coin cascade */
      [0, 4, 7, 12].forEach((s, i) => {
        const at = t + i * 0.06;
        tone({ t: at, out, f: N(523.25, s), type: 'triangle', att: 0.004, dec: 0.28, vol: 0.065 * k });
        bell({ t: at, out, f: N(1046.5, s), ratio: 2.01, index: 0.9, dec: 0.36, vol: 0.04 * k });
      });
      const coinNotes = [1568, 1760, 2093, 2349, 2637, 3136];
      for (let i = 0; i < coinNotes.length; i++) coin(t + 0.22 + i * 0.052, out, k * (0.95 - i * 0.07), coinNotes[i]);
      burst({ t: t + 0.2, out, att: 0.04, d: 0.45, vol: 0.03 * k, ft: 'highpass', f: 6500 });
    },
    jackpot: (t, out, k) => {   /* full arcade jackpot fanfare: layered brass saw/triangle triad + 8-note coin shower + deep bass punch */
      tone({ t, out, f: 95, to: 38, dec: 0.45, vol: 0.3 * k });
      for (const f of [261.63, 329.63, 392.0]) { brass(t, out, f, 0.16, 0.065 * k); tone({ t, out, f: f * 2, type: 'triangle', att: 0.01, dec: 0.16, vol: 0.04 * k }); }
      const hit = t + 0.16;
      tone({ t: hit, out, f: 72, to: 34, dec: 0.78, vol: 0.34 * k });
      for (const f of [261.63, 329.63, 392.0, 523.25]) { brass(hit, out, f, 1.05, 0.065 * k); tone({ t: hit, out, f: f * 2, type: 'triangle', att: 0.015, dec: 0.85, vol: 0.042 * k }); }
      const shower = [1568, 1760, 2093, 2349, 2637, 3136, 3520, 4186];
      for (let i = 0; i < 8; i++) coin(hit + 0.04 + i * 0.055, out, k * (0.95 - i * 0.05), shower[i]);
      sparkle(hit + 0.08, out, 1568, 8, 0.05, 0.032 * k, 0.65);
      burst({ t: hit, out, att: 0.03, d: 0.9, vol: 0.045 * k, ft: 'highpass', f: 6000 });
    },
    orbPop: (t, out, k) => {   /* juicy bubbly pop + upward bell chime for Golden Mystery Orbs */
      tone({ t, out, f: R(220, 0.05), to: 760, glide: 0.055, type: 'sine', att: 0.002, dec: 0.075, vol: 0.16 * k });
      burst({ t, out, d: 0.018, vol: 0.09 * k, ft: 'bandpass', f: R(2600, 0.08), q: 2.5 });
      [0, 7, 12].forEach((s, i) => bell({ t: t + 0.035 + i * 0.048, out, f: N(1046.5, s), ratio: 3.01, index: 0.9, dec: 0.34 + i * 0.08, vol: 0.05 * k }));
    },
    levelUp: (t, out, k) => {   /* heroic 5-note rising Mastery Level-Up arpeggio (C5->E5->G5->B5->C6) with lush shimmer tail */
      const notes = [0, 4, 7, 11, 12];
      notes.forEach((s, i) => {
        const at = t + i * 0.075, lastNote = i === notes.length - 1;
        tone({ t: at, out, f: N(523.25, s), type: 'triangle', att: 0.006, dec: lastNote ? 0.85 : 0.32, vol: (lastNote ? 0.085 : 0.065) * k });
        bell({ t: at, out, f: N(1046.5, s), ratio: 2.01, index: 0.85, dec: lastNote ? 0.95 : 0.38, vol: (lastNote ? 0.055 : 0.038) * k });
      });
      const top = t + 4 * 0.075;
      tone({ t: top, out, f: 130.81, to: 65.41, dec: 0.6, vol: 0.2 * k });
      for (const s of [0, 4, 7, 11]) brass(top, out, N(261.63, s), 0.9, 0.04 * k);
      sparkle(top + 0.04, out, 1046.5, 7, 0.05, 0.032 * k, 0.65);
      burst({ t: top, out, att: 0.04, d: 0.85, vol: 0.038 * k, ft: 'highpass', f: 6200 });
    },
    padBuyJuicy: (t, out, k) => {   /* tactile low-end mechanical snap (110->55 Hz) + crisp metallic confirmation ping */
      tone({ t, out, f: R(110, 0.04), to: 55, glide: 0.065, type: 'sine', att: 0.002, dec: 0.09, vol: 0.24 * k });
      burst({ t, out, d: 0.015, vol: 0.11 * k, f: R(2400, 0.08), q: 1.8 });
      bell({ t: t + 0.012, out, f: R(1568, 0.025), ratio: 2.76, index: 1.0, dec: 0.22, vol: 0.065 * k });
      bell({ t: t + 0.032, out, f: R(2093, 0.02), ratio: 2.01, index: 0.7, dec: 0.28, vol: 0.045 * k });
    },
  };
  // ---------- recorded samples (public/sfx) ----------
  /* A name listed here plays one of its files (random pick, never the same one twice in a row, a little pitch change)
     instead of its synth version. g = loudness (the files peak near full scale). New names fall back to ALIAS's synth. */
  const SAMPLES = {
    click: { f: ['ui_click_1', 'ui_click_2', 'ui_click_3', 'ui_click_4'], g: 0.22 }, tab: { f: ['tab_switch'], g: 0.22 },
    open: { f: ['panel_open'], g: 0.4 }, close: { f: ['panel_close'], g: 0.35 }, notify: { f: ['notification_1', 'notification_2'], g: 0.45 }, error: { f: ['error'], g: 0.4 },
    cash: { f: ['coin_single_1', 'coin_single_2', 'coin_single_3'], g: 0.3, vary: 0.06 }, register: { f: ['cash_register'], g: 0.4 },
    collect: { f: ['coin_payout_medium'], g: 0.45 }, win: { f: ['coin_shower'], g: 0.45 },
    upgrade: { f: ['upgrade_tier_1', 'upgrade_tier_2', 'upgrade_tier_3', 'upgrade_tier_4'], g: 0.46 }, buy: { f: ['purchase_confirm'], g: 0.46, vary: 0.04 },
    level: { f: ['level_up_1', 'level_up_2', 'level_up_3'], g: 0.45 }, achievement: { f: ['achievement_1', 'achievement_2'], g: 0.45 },
    quest: { f: ['timer_complete'], g: 0.45 }, chest: { f: ['chest_open_1', 'chest_open_2'], g: 0.45 }, unlock: { f: ['unlock_new'], g: 0.48 },
    prestige: { f: ['prestige_1', 'prestige_2'], g: 0.5 }, overdrive: { f: ['boost_x5'], g: 0.4 },
    /* 🐱 Purr Tycoon */ puTap: { f: ['tap_1', 'tap_2', 'tap_3', 'tap_4', 'tap_5', 'tap_6'], g: 0.3, vary: 0.08 }, puCrit: { f: ['tap_critical_1', 'tap_critical_2'], g: 0.35 }, puAdopt: { f: ['pop_1', 'pop_2'], g: 0.4 },
    puSell: { f: ['coin_payout_small'], g: 0.4 }, puLucky: { f: ['coin_payout_large'], g: 0.5 }, puZoom: { f: ['boost_x2'], g: 0.45 }, puFrenzy: { f: ['boost_x10'], g: 0.5 }, puAway: { f: ['offline_earnings'], g: 0.45 }, puDot: { f: ['toggle_on'], g: 0.5 },
  };
  const ALIAS = { puTap: 'click', puCrit: 'click', puAdopt: 'buy', puSell: 'cash', puLucky: 'win', puZoom: 'overdrive', puFrenzy: 'overdrive', puAway: 'collect', puDot: 'notify', tab: 'click', register: 'cash', buy: 'upgrade', chest: 'lucky', unlock: 'quest', prestige: 'achievement', padBuy: 'padBuyJuicy' };
  const BUF = {}, LOOPS = ['loop_factory_machine', 'loop_money_trickle'];   /* tower ambience loops (startAmb / tick) */
  function loadSamples() {
    const base = new URL('./sfx/', import.meta.url);
    for (const f of new Set([...Object.values(SAMPLES).flatMap((x) => x.f), ...LOOPS])) fetch(new URL(f + '.ogg', base)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => a.decodeAudioData(b)).then((buf) => { BUF[f] = buf; }).catch(() => {});
  }
  function sample(name, t, out, k) {
    const X = SAMPLES[name]; if (!X) return false;
    const got = X.f.filter((f) => BUF[f]); if (!got.length) return false;
    let f = pmul !== 1 && BUF[X.last] ? X.last : got[Math.floor(Math.random() * got.length)]; if (pmul === 1 && got.length > 1 && f === X.last) f = got[(got.indexOf(f) + 1) % got.length]; X.last = f;   /* a ladder keeps one file so only the pitch climbs */
    const src = a.createBufferSource(), g = a.createGain(); src.buffer = BUF[f];
    src.playbackRate.value = pmul !== 1 ? pmul : 1 + (Math.random() * 2 - 1) * (X.vary ?? 0.025);
    g.gain.value = Math.min(1.2, X.g * k); src.connect(g).connect(out); src.start(t); return true;
  }

  const UI = new Set(['purr', 'meow', 'click', 'open', 'close', 'notify', 'error', 'reel', 'tab', 'buy', 'combo', 'feverStart', 'wheelTick', 'wheelWin', 'jackpot', 'levelUp', 'padBuyJuicy', 'padBuy']);
  const GAP = { puTap: 0.045, puCrit: 0.06, puAdopt: 0.05, purr: 0.07, meow: 0.5, ready: 2, drop: 0.09, dock: 0.12, dockGild: 0.2, cash: 0.06, notify: 0.15, collect: 0.4, error: 0.08, open: 0.06, close: 0.06, hit: 0.03, wheelTick: 0.012, combo: 0.03, padBuyJuicy: 0.035, padBuy: 0.035, orbPop: 0.04 };   // seconds before the same sound may play again
  // loudness trim so small frequent sounds (clicks, steps, digs) sit at a steady level under the big stingers
  const TRIM = { drop: 2, dock: 2.5, dockGild: 1.3, click: 3.5, open: 2, close: 3, reel: 1.5, dig: 2.6, hit: 2, jump: 4, land: 2, remove: 2, place: 1.6, cash: 1.5, notify: 1.2, step_grass: 2.6, step_concrete: 2.1, step_metal: 2.3, step_stone: 2.3 };
  const BIG = { puFrenzy: 1.3, puLucky: 1.2, floorTen: 1.3, level: 1.6, achievement: 2, win: 1.4, medal: 1.4, overdrive: 1.5, boss: 1.4, prestige: 3, chest: 1.4, unlock: 1.2, ascend: 4, feverStart: 1.5, wheelWin: 1.2, jackpot: 2.2, levelUp: 1.6 };   // stingers that duck the music
  /* voice cap: at most MAXV sounds ring at once and MAX_SAME copies of one sound; big stingers and UI sounds always play.
     When it gets crowded, faint far-away sounds are dropped first. LEN is roughly how long a sound rings (seconds). */
  const MAXV = 12, MAX_SAME = 3, LEN = { floorUp: 0.6, floorTen: 1.4, ascend: 3.4, level: 1.6, achievement: 1.8, win: 1.4, medal: 1.4, overdrive: 1.4, boss: 1.6, lucky: 0.9, collect: 0.8, feverStart: 1.6, wheelWin: 1.0, jackpot: 2.0, levelUp: 1.5, orbPop: 0.45, combo: 0.35, padBuyJuicy: 0.3, wheelTick: 0.05 }, voices = [];
  function admit(name, t, k) {
    for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end <= t) voices.splice(i, 1);
    if (!BIG[name] && !UI.has(name)) {
      if (voices.length >= MAXV || (voices.length >= MAXV / 2 && k < 0.08 * volume())) return false;
      let same = 0; for (const v of voices) if (v.name === name) same++; if (same >= MAX_SAME) return false;
    }
    voices.push({ name, end: t + (LEN[name] || 0.35) }); return true;
  }

  function play(name, o = {}) {
    const fn = D[name] || D[ALIAS[name]]; if (!fn || !(volume() > 0) || !ready(true)) return;
    let t = a.currentTime + 0.005; const gap = GAP[name] ?? 0.02;
    if (QUANT.has(name) && grid) { const g = grid(); if (g && g.step > 0.04) t = g.t0 + Math.ceil((t - g.t0) / g.step) * g.step + 0.002; }   /* T21: on the beat grid (at most one 16th late) */
    if (last[name] && t - last[name] < gap) return; last[name] = t;
    if (name === 'click' && last.tab && t - last.tab < 0.1) return;   /* a tab button already played its tab sound */
    let k = (o.vol ?? 1) * (TRIM[name] || 1) * volume(), pan = o.pan || 0;
    if (o.x !== undefined) {   // placed in the world: fade with distance, pan by direction
      const dx = o.x - L.x, dz = o.z - L.z, d = Math.hypot(dx, dz);
      if (o.near) { const f = nearGain(d); if (f <= 0.01) return; k *= f; }   // machines: full volume right next to them, silent ~9 m away
      else { if (d > 80) return; k *= 1 / (1 + d / 12); } pan = d > 0.5 ? ((dx * Math.cos(L.yaw) - dz * Math.sin(L.yaw)) / d) * 0.8 : 0;
    }
    if (!admit(name, t, k)) return;
    pmul = LADDER.has(name) ? Math.pow(2, ladderStep(ladder, t) / 12) : 1;   /* J3: held / quick repeat buys climb the scale (only admitted plays count) */
    const rr = VARY[name] && !LADDER.has(name) ? (RR[name] = ((RR[name] ?? Math.floor(Math.random() * 4)) + 1) % 4) : -1; if (rr >= 0 && !SAMPLES[name]) pmul = RR_P[rr];   /* T21 round-robin voicing (recorded samples already rotate files) */
    { const r = recent[name] && t - recent[name].t < 1.5 ? recent[name] : (recent[name] = { t, n: 0 }); r.t = t; r.n = Math.min(10, r.n + 1); if (r.n > 3 && !BIG[name]) k *= 1 / (1 + 0.07 * (r.n - 3)); }   /* the same sound over and over gets a little softer */
    let out = UI.has(name) ? uiIn : worldIn;
    if (!UI.has(name) && VARY[name]) { const tf = a.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = rr >= 0 ? RR_F[rr] * (0.8 + Math.random() * 0.4) : 3500 + Math.random() * 9000; tf.Q.value = 0.5 + Math.random() * 0.6; tf.connect(out); out = tf; k *= 0.88 + Math.random() * 0.24; }   /* a slightly different colour every time */
    if (pan) { const p = a.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); p.connect(out); out = p; }
    vmul = VARY[name] || 1; try { if (!sample(name, t, out, k / (TRIM[name] || 1))) fn(t, out, k, o); } catch {} vmul = 1; pmul = 1;
    if (BIG[name] && onBig) onBig(BIG[name]);
  }
  // how loud a machine is at distance d: 100% within 1 m, about half at 3.5 m, silent from 9 m (a tower floor is 24 m wide)
  function nearGain(d) { const f = Math.max(0, 1 - Math.max(0, d - 1) / 8); return f * f; }
  let stepSide = 1;
  function step(surface, sprint) { stepSide = -stepSide; play('step_' + surface, { pan: stepSide * 0.12, vol: sprint ? 1.15 : 0.9 }); }

  // ---------- ambience ----------
  function startAmb() {
    const gain = () => { const g = a.createGain(); g.gain.value = 0.0001; return g; };
    const loop = (buf) => { const s = a.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
    const out = a.createGain(); out.connect(bus); out.connect(sendRoom);
    amb = { out };
    // wind: pink noise through a moving low-pass
    amb.windF = a.createBiquadFilter(); amb.windF.type = 'lowpass'; amb.windF.frequency.value = 500; amb.windF.Q.value = 0.9; amb.wind = gain();
    loop(pinkBuf).connect(amb.windF).connect(amb.wind).connect(out);
    // tower: low machine hum + a conveyor rattle that pulses
    amb.hum = gain(); const hf = a.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 260; hf.connect(amb.hum).connect(out);
    for (const [f, ty, v] of [[55, 'sawtooth', 0.6], [110.4, 'sine', 0.5], [165.2, 'sine', 0.2]]) { const s = a.createOscillator(), g = a.createGain(); s.type = ty; s.frequency.value = f; g.gain.value = v; s.connect(g).connect(hf); s.start(); }
    amb.rattle = gain(); const rf = a.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 1700; rf.Q.value = 2.2; const trem = a.createGain(); trem.gain.value = 0.5;
    const lfo = a.createOscillator(), lg = a.createGain(); lfo.type = 'square'; lfo.frequency.value = 11; lg.gain.value = 0.45; lfo.connect(lg).connect(trem.gain); lfo.start();
    loop(noiseBuf).connect(rf).connect(trem).connect(amb.rattle).connect(out);
    // tower loops from public/sfx: they start in tick() once their files have loaded
    amb.machine = gain(); amb.machine.connect(out); amb.money = gain(); { const hp = a.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300; hp.connect(amb.money).connect(out); amb.moneyIn = hp; }
    // mine: two low beating sines and dark rumble
    amb.cave = gain(); amb.cave.connect(sendCave);
    for (const f of [46, 69.4]) { const s = a.createOscillator(), g = a.createGain(); s.frequency.value = f; g.gain.value = 0.5; s.connect(g).connect(amb.cave); s.start(); }
    const cf = a.createBiquadFilter(); cf.type = 'lowpass'; cf.frequency.value = 160; loop(pinkBuf).connect(cf).connect(amb.cave); amb.cave.connect(out);
  }
  const set = (p, v, tau = 0.8) => p.setTargetAtTime(v, a.currentTime, tau);

  // ---------- 10-theme procedural tower ambient beds ----------
  function stopThemeBed(bed, fadeSec = 0.35) {
    if (!bed || bed.stopped) return;
    bed.stopped = true;
    try {
      const t = a ? a.currentTime : 0;
      const g = bed.master.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(Math.max(0.0001, g.value), t);
      g.linearRampToValueAtTime(0.0001, t + fadeSec);
      const stopAt = t + fadeSec + 0.05;
      for (const n of bed.nodes) { try { n.stop(stopAt); } catch {} }
      setTimeout(() => { try { bed.master.disconnect(); } catch {} }, Math.ceil((fadeSec + 0.12) * 1000));
    } catch {}
  }

  function switchThemeBed(themeId) {
    if (!a || a.state !== 'running' || !amb) return;
    const id = (typeof themeId === 'string' && Object.prototype.hasOwnProperty.call(THEME_BEDS, themeId)) ? themeId : null;
    if (themeBed && themeBed.id === id) return;
    if (themeBed) { stopThemeBed(themeBed, 0.35); themeBed = null; }
    if (!id) return;
    try {
      const rec = THEME_BEDS[id], t = a.currentTime;
      const master = a.createGain();
      master.gain.setValueAtTime(0.0001, t);
      master.connect(amb.out);

      const lp = a.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(rec.lpBase, t);
      lp.Q.value = 0.9;
      lp.connect(master);

      // 4 oscillators max: sub (0%+), harm (50%+), shimmer (100%), lfo (15%+)
      const mkOsc = (cfg, startGain) => {
        const osc = a.createOscillator(), g = a.createGain();
        osc.type = cfg.type;
        osc.frequency.setValueAtTime(cfg.f, t);
        g.gain.setValueAtTime(startGain, t);
        osc.connect(g).connect(lp);
        osc.start(t);
        return { osc, g };
      };
      const sub = mkOsc(rec.sub, rec.sub.g);
      const harm = mkOsc(rec.harm, 0.0001);
      const shimmer = mkOsc(rec.shimmer, 0.0001);

      const lfo = a.createOscillator(), lfoGain = a.createGain();
      lfo.type = rec.lfo.type;
      lfo.frequency.setValueAtTime(rec.lfo.f, t);
      lfoGain.gain.setValueAtTime(0, t);
      lfo.connect(lfoGain).connect(lp.frequency);
      lfo.start(t);

      // 1 filtered noise node per active bed
      const noiseSrc = a.createBufferSource();
      noiseSrc.buffer = rec.noise.pink ? pinkBuf : noiseBuf;
      noiseSrc.loop = true;
      const nf = a.createBiquadFilter();
      nf.type = rec.noise.ft;
      nf.frequency.setValueAtTime(rec.noise.f, t);
      nf.Q.value = rec.noise.q;
      const noiseGain = a.createGain();
      noiseGain.gain.setValueAtTime(rec.noise.g * 0.35, t);
      noiseSrc.connect(nf).connect(noiseGain).connect(master);
      noiseSrc.start(t);

      themeBed = {
        id, rec, master, lp,
        harmGain: harm.g, shimmerGain: shimmer.g, lfoGain, noiseGain,
        nodes: [sub.osc, harm.osc, shimmer.osc, lfo, noiseSrc],
        stopped: false,
      };
      nextThemeAccent = t + 2.5 + Math.random() * 3.0;
    } catch {
      themeBed = null;
    }
  }

  function playThemeAccent(kind, base, completion) {
    if (!a || a.state !== 'running' || !worldIn || base <= 0) return;
    try {
      let t = a.currentTime + 0.03;
      if (grid) { const g = grid(); if (g && g.step > 0.04) t = g.t0 + Math.ceil((t - g.t0) / g.step) * g.step + 0.002; }
      const p = a.createStereoPanner();
      p.pan.value = Math.random() * 1.5 - 0.75;
      p.connect(worldIn);
      const k = base * (0.45 + 0.55 * Math.min(1, Math.max(0, (completion - 0.5) / 0.5)));
      if (kind === 'anvil') {
        bell({ t, out: p, f: R(620, 0.08), ratio: 2.76, index: 2.6, dec: 0.28, vol: 0.022 * k });
        burst({ t, out: p, d: 0.03, vol: 0.035 * k, f: 2800, q: 3 });
      } else if (kind === 'chime') {
        const s = PENTA[Math.floor(Math.random() * 6)];
        bell({ t, out: p, f: N(880, s), ratio: 3.01, index: 1.0, dec: 0.55, vol: 0.018 * k });
        bell({ t: t + 0.11, out: p, f: N(1320, s), ratio: 3.01, index: 0.8, dec: 0.65, vol: 0.014 * k });
      } else if (kind === 'arp') {
        const notes = [0, 4, 7, 12];
        for (let i = 0; i < 4; i++) tone({ t: t + i * 0.085, out: p, f: N(261.6, notes[i]), type: 'square', dec: 0.075, vol: 0.012 * k, lp: 1800 });
      } else if (kind === 'garden') {
        if (Math.random() < 0.5) {
          const f0 = 2400 + Math.random() * 1400;
          for (let i = 0; i < 2; i++) tone({ t: t + i * 0.1, out: p, f: f0, to: f0 * 1.28, glide: 0.06, dec: 0.07, vol: 0.014 * k });
        } else {
          tone({ t, out: p, f: 1100 + Math.random() * 500, to: 2100, glide: 0.04, dec: 0.07, vol: 0.022 * k });
        }
      } else if (kind === 'crackle') {
        for (let i = 0; i < 3; i++) burst({ t: t + i * 0.045, out: p, d: 0.014, vol: 0.03 * k, ft: 'highpass', f: 4200 + Math.random() * 2000 });
        bell({ t: t + 0.05, out: p, f: 2093 + Math.random() * 400, ratio: 3.2, index: 0.7, dec: 0.3, vol: 0.012 * k });
      } else if (kind === 'ion') {
        const f0 = 900 + Math.random() * 900;
        tone({ t, out: p, f: f0, to: f0 * (Math.random() < 0.5 ? 0.55 : 1.65), glide: 0.18, type: 'sine', dec: 0.25, vol: 0.018 * k });
      } else if (kind === 'bubble') {
        for (let i = 0; i < 2; i++) tone({ t: t + i * 0.13, out: p, f: 160 + Math.random() * 110, to: 520 + Math.random() * 180, glide: 0.07, type: 'sine', dec: 0.08, vol: 0.028 * k });
      } else if (kind === 'marimba') {
        const s = PENTA[Math.floor(Math.random() * 7)];
        bell({ t, out: p, f: N(277.2, s), ratio: 4.0, index: 0.55, dec: 0.24, vol: 0.024 * k });
      } else if (kind === 'ticktock') {
        burst({ t, out: p, d: 0.012, vol: 0.04 * k, f: 2600, q: 4 });
        burst({ t: t + 0.25, out: p, d: 0.012, vol: 0.032 * k, f: 1950, q: 4 });
      } else if (kind === 'telemetry') {
        for (let i = 0; i < 3; i++) tone({ t: t + i * 0.065, out: p, f: 1200 + (i % 2 ? 520 : 0) + Math.random() * 120, type: 'triangle', dec: 0.045, vol: 0.014 * k, lp: 3400 });
      }
    } catch {}
  }

  function tick(E) {   // E: { where: 'outdoor'|'tower'|'mine', night: 0..1, busy: 0..1, belt: 0..1, themeId?: string, completion?: 0..1 }
    if (!a || a.state !== 'running') return;
    const base = volume() * ambience(), now = a.currentTime, out = E.where === 'outdoor', tow = E.where === 'tower', mine = E.where === 'mine';
    if (!amb) { if (base <= 0) return; startAmb(); }
    set(sendRoom.gain, mine ? 0.04 : tow ? 0.32 : 0.1); set(sendCave.gain, mine ? 0.55 : 0);
    set(amb.wind.gain, Math.max(0.0001, base * (out ? 0.05 + 0.03 * E.night : tow ? 0.012 : 0)));
    for (const [k, node] of [['machineSrc', amb.machine], ['moneySrc', amb.moneyIn]]) if (!amb[k]) { const b = BUF[k === 'machineSrc' ? LOOPS[0] : LOOPS[1]]; if (b) { const src = a.createBufferSource(); src.buffer = b; src.loop = true; src.connect(node); src.start(); amb[k] = src; } }
    const loops = !!amb.machineSrc;   /* with the recorded machine loop the synth hum becomes a quiet low bed under it */
    const hasTheme = tow && typeof E.themeId === 'string' && Object.prototype.hasOwnProperty.call(THEME_BEDS, E.themeId);
    set(amb.hum.gain, Math.max(0.0001, base * (tow ? (0.025 + 0.035 * E.busy) * (loops ? 0.35 : 1) * (hasTheme ? 0.45 : 1) : 0)));
    set(amb.machine.gain, Math.max(0.0001, base * (tow ? 0.08 + 0.32 * E.busy : 0)), 1.2);
    if (amb.machineSrc) set(amb.machineSrc.playbackRate, 0.92 + 0.16 * E.busy, 2);   /* a busier floor runs a little faster */
    set(amb.money.gain, Math.max(0.0001, base * (tow ? 0.1 * E.busy : 0)), 1.5);
    set(amb.rattle.gain, Math.max(0.0001, base * (tow ? 0.03 * (E.belt || 0) : 0)), 0.25);
    set(amb.cave.gain, Math.max(0.0001, base * (mine ? 0.07 : 0)));
    if (now > nextGust) { nextGust = now + 1 + Math.random() * 2.5; set(amb.windF.frequency, (tow ? 250 : 320) + Math.random() * (tow ? 150 : 700), 1.2); }

    // 10-theme procedural tower bed with 0.35s crossfade & completion-driven wake-up curve
    if (hasTheme && base > 0) {
      switchThemeBed(E.themeId);
      if (themeBed && !themeBed.stopped) {
        const rec = themeBed.rec;
        const c = Math.max(0, Math.min(1, Number.isFinite(E.completion) ? E.completion : 0));
        const tLfo = Math.max(0, Math.min(1, (c - 0.15) / 0.35));      // 15-50%: rhythmic LFO + filter open
        const tHarm = Math.max(0, Math.min(1, (c - 0.50) / 0.45));     // 50-95%: harmonic layer
        const shimmerOn = c >= 0.995 ? 1 : 0;                          // 100%: setpiece +1 oct shimmer
        set(themeBed.master.gain, Math.max(0.0001, base * rec.vol * (0.6 + 0.4 * c)), 0.12);
        set(themeBed.lp.frequency, rec.lpBase + (rec.lpOpen - rec.lpBase) * tLfo, 0.35);
        set(themeBed.lfoGain.gain, rec.lfo.depth * tLfo, 0.35);
        set(themeBed.harmGain.gain, Math.max(0.0001, rec.harm.g * tHarm), 0.35);
        set(themeBed.shimmerGain.gain, Math.max(0.0001, rec.shimmer.g * shimmerOn), 0.45);
        set(themeBed.noiseGain.gain, Math.max(0.0001, rec.noise.g * (0.35 + 0.65 * c)), 0.35);
        if (c >= 0.50 && now >= nextThemeAccent) {
          nextThemeAccent = now + 2.5 + Math.random() * 3.0;
          playThemeAccent(rec.accent, base, c);
        }
      }
    } else if (themeBed) {
      switchThemeBed(null);
    }

    if (base <= 0 || now < nextAmbEvent) return;
    const k = base, ev = { t: now + 0.02, out: worldIn };
    if (out && E.night < 0.5) {   // a bird: 2-4 quick chirps somewhere to the side
      nextAmbEvent = now + 2 + Math.random() * 5; const p = a.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; p.connect(worldIn); const f0 = 2600 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) tone({ t: ev.t + i * 0.09, out: p, f: f0 * (1 + (i % 2) * 0.2), to: f0 * (i % 2 ? 0.9 : 1.35), glide: 0.06, dec: 0.06, vol: 0.018 * k * (1 - E.night) });
    } else if (out) {   // crickets
      nextAmbEvent = now + 0.8 + Math.random() * 2; const p = a.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; p.connect(worldIn);
      for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) tone({ t: ev.t + i * 0.055, out: p, f: 4400 + Math.random() * 200, dec: 0.025, vol: 0.012 * k * E.night });
    } else if (mine) {   // a water drip echoing in the cave
      nextAmbEvent = now + 2 + Math.random() * 5; tone({ t: ev.t, out: worldIn, f: 1300 + Math.random() * 600, to: 2600, glide: 0.04, dec: 0.06, vol: 0.05 * k });
    } else {   // tower: a machine clank now and then
      nextAmbEvent = now + 3 + Math.random() * 6; if (E.busy > 0) bell({ t: ev.t, out: worldIn, f: 300 + Math.random() * 200, ratio: 2.7, index: 2, dec: 0.15, vol: 0.02 * k * E.busy });
    }
  }
  return { play, step, tick, switchThemeBed, nearGain, listener(x, z, yaw) { L.x = x; L.z = z; L.yaw = yaw; } };
}
