// The game's soundtrack: three songs composed in code (no audio files) and played by a small sequencer.
//   day   – laid-back lo-fi groove: swung drums, warm 7th chords, round bass, a catchy lead in the chorus
//   night – slower and mellow: electric-piano chords, soft brushes, a sparse melody
//   mine  – darker minor groove: deep bass, tom-ish drums, echoing plucks
// Songs are made of sections (intro, verse, chorus, breakdown) built from chord progressions and fixed rhythm motifs,
// so they repeat and develop like real music instead of wandering. Switching mood crossfades on a bar line.
//
//   const music = createMusic({ ctx: () => audioContext, volume: () => 0..1, mood: () => 'day' | 'night' | 'mine' });
//   music.start();
export function createMusic({ ctx, volume, mood }) {
  let a = null, master, comp, lowpass, revSend, reverb, delaySend, delay, feedback, noiseBuf;
  let duckUntil = 0, song = null, next = 'day', step = 0, nextTime = 0, bar = 0, fadeOut = 0, timer = null, songGain;
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

  // ---------- songs ----------
  // chords: midi notes (root first). melody: rhythm motif (step -> chord-tone index, or 's' for a scale step above)
  const SONGS = {
    day: {
      style: 'day', bpm: 92, swing: 0.14, lead: 'lead', keys: 'pad',
      parts: {
        A: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]],          // Fmaj7 Em7 Dm7 Cmaj7
        B: [[57, 60, 64, 67], [50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59]],          // Am7 Dm7 G7 Cmaj7
      },
      form: [['intro', 'A'], ['verse', 'A'], ['verse', 'B'], ['chorus', 'A'], ['chorus', 'B'], ['break', 'A'], ['verse', 'B'], ['chorus', 'A']],
      motif: [[0, 2], [3, 1], [6, 3], [8, 2], [11, 4], [14, 3]],                              // [step, chord tone index (+octave)]
      motif2: [[0, 3], [2, 2], [4, 1], [7, 2], [10, 0], [12, 1]],
      drums: { kick: [0, 7, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], ghost: [15] },
    },
    night: {
      style: 'night', bpm: 74, swing: 0.1, lead: 'bell', keys: 'epiano',
      parts: {
        A: [[57, 60, 64, 67, 71], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 66]],      // Am9 Fmaj7 Cmaj7 G(maj7)
        B: [[50, 53, 57, 60], [55, 59, 62, 65], [52, 55, 59, 62], [57, 60, 64, 67]],          // Dm7 G7 Em7 Am7
      },
      form: [['intro', 'A'], ['verse', 'A'], ['chorus', 'B'], ['verse', 'A'], ['break', 'B'], ['chorus', 'A']],
      motif: [[0, 4], [6, 3], [10, 2], [14, 1]],
      motif2: [[2, 2], [8, 3], [12, 1]],
      drums: { kick: [0, 10], snare: [8], hat: [4, 12], ghost: [] },
    },
    mine: {
      style: 'mine', bpm: 86, swing: 0.06, lead: 'pluck', keys: 'darkpad',
      parts: {
        A: [[50, 53, 57], [46, 50, 53], [43, 46, 50], [45, 49, 52]],                          // Dm Bb Gm A
        B: [[50, 53, 57], [48, 52, 55], [46, 50, 53], [45, 49, 52, 55]],                      // Dm C Bb A7
      },
      form: [['intro', 'A'], ['verse', 'A'], ['chorus', 'A'], ['verse', 'B'], ['break', 'A'], ['chorus', 'B']],
      motif: [[0, 2], [3, 1], [6, 2], [8, 0], [11, 1], [14, 2]],
      motif2: [[0, 0], [4, 1], [6, 2], [10, 1], [12, 0]],
      drums: { kick: [0, 6, 8], snare: [4, 12], hat: [2, 6, 10, 14], ghost: [7] },
    },
    // second songs: each mood alternates between two, so the soundtrack doesn't loop the same tune for hours
    day2: {
      style: 'day', bpm: 104, swing: 0.1, lead: 'pluck', keys: 'pad',
      parts: {
        A: [[55, 59, 62, 66], [59, 62, 66, 69], [52, 55, 59, 62], [48, 52, 55, 59]],          // Gmaj7 Bm7 Em7 Cmaj7
        B: [[57, 60, 64, 67], [50, 54, 57, 60], [55, 59, 62, 66], [52, 55, 59, 62]],          // Am7 D7 Gmaj7 Em7
      },
      form: [['intro', 'B'], ['verse', 'A'], ['chorus', 'B'], ['verse', 'A'], ['chorus', 'A'], ['break', 'B'], ['chorus', 'B']],
      motif: [[0, 3], [2, 2], [4, 3], [6, 4], [10, 2], [12, 1], [14, 2]],
      motif2: [[0, 1], [3, 2], [8, 3], [11, 2]],
      drums: { kick: [0, 3, 8, 11], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], ghost: [7, 15] },
    },
    night2: {
      style: 'night', bpm: 66, swing: 0.12, lead: 'bell', keys: 'epiano',
      parts: {
        A: [[51, 55, 58, 62], [48, 51, 55, 58], [56, 60, 63, 67], [58, 62, 65, 68]],          // Ebmaj7 Cm7 Abmaj7 Bb7
        B: [[53, 56, 60, 63], [58, 62, 65, 68], [51, 55, 58, 62], [55, 58, 62, 65]],          // Fm7 Bb7 Ebmaj7 Gm7
      },
      form: [['intro', 'A'], ['verse', 'B'], ['chorus', 'A'], ['break', 'B'], ['verse', 'A'], ['chorus', 'B']],
      motif: [[0, 3], [4, 2], [8, 4], [12, 1]],
      motif2: [[0, 1], [6, 2], [10, 3]],
      drums: { kick: [0, 7], snare: [8], hat: [2, 6, 10, 14], ghost: [15] },
    },
    mine2: {
      style: 'mine', bpm: 96, swing: 0.04, lead: 'pluck', keys: 'darkpad',
      parts: {
        A: [[52, 55, 59], [48, 52, 55], [50, 54, 57], [47, 51, 54]],                          // Em C D Bm
        B: [[45, 48, 52], [52, 55, 59], [47, 51, 54, 57], [52, 55, 59]],                      // Am Em B7 Em
      },
      form: [['intro', 'A'], ['verse', 'A'], ['verse', 'B'], ['chorus', 'A'], ['break', 'B'], ['chorus', 'B']],
      motif: [[0, 0], [2, 1], [4, 2], [7, 1], [8, 3], [12, 2], [14, 1]],
      motif2: [[0, 2], [6, 1], [8, 0], [14, 1]],
      drums: { kick: [0, 4, 8, 10], snare: [4, 12], hat: [0, 2, 6, 8, 10, 14], ghost: [11] },
    },
  };
  const BARS_PER_SECTION = 4;
  const TRANSPOSE = [0, 0, 2, -2, 3, -3, 5];   /* each new pass may move to another key */

  // ---------- audio graph ----------
  function init() {
    a = ctx(); if (!a) return false;
    master = a.createGain(); master.gain.value = 0;
    comp = a.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    lowpass = a.createBiquadFilter(); lowpass.type = 'lowpass'; lowpass.frequency.value = 7000; lowpass.Q.value = 0.3;   // lo-fi warmth
    master.connect(lowpass).connect(comp).connect(a.destination);
    // reverb: a generated room impulse
    reverb = a.createConvolver(); const len = Math.floor(a.sampleRate * 2.6), ir = a.createBuffer(2, len, a.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const k = 0.32 * (1 - 0.8 * i / len); lp += (Math.random() * 2 - 1 - lp) * k; d[i] = lp * 2.2 * Math.pow(1 - i / len, 2.6); } }   // smooth tail: filtered noise that darkens as it decays
    reverb.buffer = ir; revSend = a.createGain(); revSend.gain.value = 0.32; revSend.connect(reverb).connect(master);
    // echo for plucks and the lead
    delay = a.createDelay(1.5); feedback = a.createGain(); feedback.gain.value = 0.32; delaySend = a.createGain(); delaySend.gain.value = 0.22;
    const dlp = a.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2500;
    delaySend.connect(delay); delay.connect(dlp).connect(feedback).connect(delay); dlp.connect(master);
    // noise buffer for drums (the old vinyl-crackle bed was removed: it made the music sound grainy)
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    return true;
  }
  const out = () => songGain;
  function env(g, t, peak, att, dec, hold = 0) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + att); g.gain.setValueAtTime(peak, t + att + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + att + hold + dec); }
  function osc(type, f, t, stop, detune = 0) { const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune; o.start(t); o.stop(stop); return o; }

  // ---------- instruments ----------
  function kick(t, v) { const o = osc('sine', 150, t, t + 0.5), g = a.createGain(); o.frequency.exponentialRampToValueAtTime(42, t + 0.13); env(g, t, 0.9 * v, 0.003, 0.38); o.connect(g).connect(out()); }
  function snare(t, v, soft) {
    const n = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); n.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = soft ? 2400 : 1800; f.Q.value = 0.7;
    env(g, t, (soft ? 0.18 : 0.42) * v, 0.002, soft ? 0.25 : 0.17); n.connect(f).connect(g); g.connect(out()); g.connect(revSend); n.start(t); n.stop(t + 0.4);
    if (!soft) { const o = osc('triangle', 190, t, t + 0.15), g2 = a.createGain(); o.frequency.exponentialRampToValueAtTime(140, t + 0.1); env(g2, t, 0.25 * v, 0.002, 0.1); o.connect(g2).connect(out()); }
  }
  function hat(t, v, open) { const n = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); n.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = 7500; env(g, t, 0.13 * v, 0.001, open ? 0.16 : 0.035); n.connect(f).connect(g).connect(out()); n.start(t); n.stop(t + 0.3); }
  function tom(t, v, f0) { const o = osc('sine', f0, t, t + 0.4), g = a.createGain(); o.frequency.exponentialRampToValueAtTime(f0 * 0.6, t + 0.25); env(g, t, 0.35 * v, 0.003, 0.3); o.connect(g).connect(out()); g.connect(revSend); }
  function bass(t, n, dur, v, dark) {
    const f = midi(n), o = osc(dark ? 'sawtooth' : 'triangle', f, t, t + dur + 0.1), s = osc('sine', f / 2, t, t + dur + 0.1), lp = a.createBiquadFilter(), g = a.createGain();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(dark ? 520 : 900, t); lp.frequency.exponentialRampToValueAtTime(dark ? 180 : 350, t + dur);
    env(g, t, 0.34 * v, 0.008, dur * 0.9, dur * 0.1); o.connect(lp); s.connect(lp); lp.connect(g).connect(out());
  }
  function chord(t, notes, dur, v, kind) {
    for (const n of notes) {
      const f = midi(n), g = a.createGain(), lp = a.createBiquadFilter(); lp.type = 'lowpass';
      if (kind === 'epiano') {   // electric piano: sine + soft bell partial, fast-ish decay
        const o = osc('sine', f, t, t + dur + 1.2), o2 = osc('sine', f * 2, t, t + dur + 1.2, 4), g2 = a.createGain(); g2.gain.value = 0.25;
        lp.frequency.value = 3000; env(g, t, 0.075 * v, 0.006, dur + 0.9); o.connect(lp); o2.connect(g2).connect(lp);
      } else {                    // warm pad: two detuned saws through a lowpass that opens a little
        const o = osc('sawtooth', f, t, t + dur + 0.6, -7), o2 = osc('sawtooth', f, t, t + dur + 0.6, 7);
        lp.frequency.setValueAtTime(kind === 'darkpad' ? 500 : 900, t); lp.frequency.linearRampToValueAtTime(kind === 'darkpad' ? 900 : 1700, t + dur * 0.6);
        env(g, t, (kind === 'darkpad' ? 0.04 : 0.032) * v, dur * 0.25, 0.5, dur * 0.7); o.connect(lp); o2.connect(lp);
      }
      lp.connect(g); g.connect(out()); g.connect(revSend);
    }
  }
  function lead(t, n, dur, v, kind) {
    const f = midi(n), g = a.createGain(), lp = a.createBiquadFilter(); lp.type = 'lowpass';
    if (kind === 'pluck') { const o = osc('triangle', f, t, t + 0.7), o2 = osc('square', f, t, t + 0.7); const g2 = a.createGain(); g2.gain.value = 0.15; lp.frequency.setValueAtTime(2600, t); lp.frequency.exponentialRampToValueAtTime(400, t + 0.4); env(g, t, 0.16 * v, 0.003, 0.5); o.connect(lp); o2.connect(g2).connect(lp); }
    else if (kind === 'bell') { const o = osc('sine', f, t, t + 2), o2 = osc('sine', f * 3, t, t + 2); const g2 = a.createGain(); g2.gain.value = 0.18; lp.frequency.value = 5000; env(g, t, 0.11 * v, 0.004, 1.6); o.connect(lp); o2.connect(g2).connect(lp); }
    else {   // lo-fi lead: soft square with vibrato
      const o = osc('square', f, t, t + dur + 0.3), lfo = osc('sine', 5.2, t, t + dur + 0.3), lg = a.createGain(); lg.gain.value = 6; lfo.connect(lg).connect(o.detune);
      lp.frequency.value = 1900; env(g, t, 0.07 * v, 0.02, 0.25, Math.max(0, dur - 0.1)); o.connect(lp);
    }
    lp.connect(g); g.connect(out()); g.connect(revSend); g.connect(delaySend);
  }

  // ---------- sequencer ----------
  function pickSong(name) {
    const S = SONGS[name]; song = { name, S, sec: 0, tr: TRANSPOSE[Math.floor(Math.random() * TRANSPOSE.length)], gain: a.createGain() }; song.gain.gain.value = 1; song.gain.connect(master);
    songGain = song.gain; bar = 0; step = 0;
    delay.delayTime.setValueAtTime((60 / S.bpm) * (S.style === 'mine' ? 0.75 : 0.5), a.currentTime);
  }
  function schedule(t) {
    const S = song.S, [section, part] = S.form[song.sec % S.form.length], chords = S.parts[part], ch = chords[bar % chords.length].map((n) => n + song.tr);
    const spb = 60 / S.bpm / 4, st = step, accent = st % 4 === 0 ? 1 : 0.75, swingT = st % 2 === 1 ? spb * S.swing : 0, tt = t + swingT;
    const D = S.drums, drums = section !== 'intro' && !(section === 'break' && bar % BARS_PER_SECTION < 2);
    if (drums) {
      if (D.kick.includes(st)) kick(tt, accent);
      if (D.snare.includes(st)) snare(tt, 1);
      if (D.ghost.includes(st)) snare(tt, 0.6, true);
      if (D.hat.includes(st) && section !== 'break') hat(tt, (st % 4 === 0 ? 0.9 : 0.6) * (0.85 + Math.random() * 0.3), st === 14 && song.S.style === 'day');
      if (song.S.style === 'mine' && section === 'chorus' && st === 14) tom(tt, 0.8, 110);
    }
    // chords on the bar (and an off-beat stab in the day groove)
    if (st === 0) chord(t, ch, spb * 16, section === 'intro' ? 0.8 : 1, S.keys);
    if (song.S.style === 'day' && section !== 'intro' && (st === 6 || st === 14)) chord(tt, ch.slice(1), spb * 1.5, 0.45, 'epiano');
    // bass: root, a fifth/octave walk
    if (section !== 'intro') {
      const root = ch[0] - 12, line = song.S.style === 'night' ? [[0, root, 8], [8, root + 7, 6]] : song.S.style === 'mine' ? [[0, root, 3], [3, root, 2], [6, root + 12, 2], [8, root, 3], [11, root + 7, 2], [14, root + 10, 2]] : [[0, root, 5], [6, root + 7, 2], [8, root + 12, 3], [11, root + 7, 2], [14, root + 10, 2]];
      for (const [s0, n, len] of line) if (s0 === st) bass(tt, n, spb * len, 1, song.S.style === 'mine');
    }
    // melody: the chorus plays the main motif, the verse an answering one (every other bar), on the current chord's tones
    if (section === 'chorus' || (section === 'verse' && bar % 2 === 1)) {
      const motif = section === 'chorus' ? (bar % 2 ? S.motif2 : S.motif) : S.motif2;
      for (const [s0, deg0] of motif) if (s0 === st && Math.random() > 0.08) { const deg = Math.max(0, deg0 + (Math.random() < 0.15 ? (Math.random() < 0.5 ? -1 : 1) : 0)), tones = ch.length, n = ch[deg % tones] + 12 * (1 + Math.floor(deg / tones)); lead(tt, n, spb * 2.5, section === 'chorus' ? 1 : 0.7, S.lead); }
    }
    // advance
    step = (step + 1) % 16;
    if (step === 0) { bar++; if (bar % BARS_PER_SECTION === 0) song.sec++; }
    return spb;
  }
  function tick() {
    if (!a || a.state !== 'running') return;
    const vol = Math.max(0, Math.min(1, volume())); const ducked = a.currentTime < duckUntil; master.gain.setTargetAtTime(vol * 0.9 * (ducked ? 0.35 : 1), a.currentTime, ducked ? 0.06 : 0.5);   // dips under big sound effects
    const fam = mood(); if (!song) { pickSong(fam); nextTime = a.currentTime + 0.1; }
    /* same mood: stay on this song until its form ends, then switch to the mood's other song */
    const other = (n) => (n.endsWith('2') ? n.slice(0, -1) : n + '2'), want = SONGS[song.name].style !== fam ? fam : song.sec >= SONGS[song.name].form.length ? other(song.name) : song.name;
    // mood changed: fade the current song out over one bar, then start the new one on the following bar line
    if (want !== song.name && !fadeOut) { fadeOut = bar + 2; next = want; song.gain.gain.setTargetAtTime(0.0001, nextTime, (60 / song.S.bpm) * 0.8); }
    while (nextTime < a.currentTime + 0.15) {
      if (fadeOut && step === 0 && bar >= fadeOut) { const old = song.gain; setTimeout(() => old.disconnect(), 3000); pickSong(next); fadeOut = 0; }
      if (vol > 0) nextTime += schedule(nextTime);
      else { nextTime += 60 / song.S.bpm / 4; step = (step + 1) % 16; if (step === 0) { bar++; if (bar % BARS_PER_SECTION === 0) song.sec++; } }
    }
  }
  return {
    start() { if (timer) return; timer = setInterval(() => { if (!a && !init()) return; tick(); }, 50); },
    nowPlaying: () => (song ? song.name : null),
    duck(secs) { if (a) duckUntil = Math.max(duckUntil, a.currentTime + secs); },
  };
}
