// ⛓️ PRISON 3.0 (prison-design.md, user 2026-11-14): Momentum targets, Mana + Nuke, 🎟️ Tokens, Runes & the Infuser, polls.
// Shared by the server (prison-server.js) and the client (global PRISON). Shards stay the mine's cash (ranks, old enchants);
// 🎟️ Tokens are new: blocks drop them as you mine (BLOCKS[].tokens), and they buy the Token enchants and Protection Charms.
// ✳️ Infuser XP is earned with every bit of Mining XP but is SPENT (your Mining level never drops) on Mystery Tomes.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PRISON = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // ---------------- 🎟️ Token enchants ----------------
  const TOKEN_ENCH = {
    momentum: { name: 'Momentum',   icon: '🎯', max: 25, cost: (l) => Math.round(25 * Math.pow(1.45, l)),  desc: 'Each target hit adds more Momentum, the cap is higher and the streak waits longer for you' },
    nuke:     { name: 'Nuke',       icon: '☢️', max: 15, cost: (l) => Math.round(150 * Math.pow(1.7, l)),  desc: 'Press N in the mine to spend Mana and blow up a big sphere (radius +0.4 per level)' },
    well:     { name: 'Mana Well',  icon: '🔮', max: 20, cost: (l) => Math.round(60 * Math.pow(1.5, l)),   desc: '+10 max Mana and +10% Mana regen per level' },
    finder:   { name: 'Token Finder', icon: '🎟️', max: 30, cost: (l) => Math.round(40 * Math.pow(1.45, l)), desc: '+10% Tokens from every block per level' },
  };
  const tLv = (M, k) => (M && M.tench && M.tench[k]) || 0;
  const TOKEN_RATE = 4;   /* Tokens per block = BLOCKS[id].tokens x this (stone 0.2, gold 1.6, amethyst 24) */

  // ---------------- 🎯 Momentum: hit the highlighted block to build a streak ----------------
  // miss (mine a different block) or wait too long and the streak resets. Momentum multiplies block drops and swing speed.
  const MOMENTUM = { per: (l) => 0.02 + 0.003 * l, cap: (l) => 0.5 + 0.1 * l, wait: (l) => 8 + 0.4 * l, reach: 3 };
  const momentumMult = (n, M, runeMom = 0) => 1 + Math.min(MOMENTUM.cap(tLv(M, 'momentum')), (n || 0) * MOMENTUM.per(tLv(M, 'momentum')) * (1 + runeMom));
  const momentumSpeed = (mult) => 1 + (mult - 1) * 0.5;

  // ---------------- 🔮 Mana + ☢️ Nuke ----------------
  const NUKE_COST = 100;
  const manaCap = (M, rune = 0) => Math.round((100 + 10 * Math.min(20, (M && M.prestige) || 0) + 10 * tLv(M, 'well')) * (1 + rune * 0.5));
  const manaRegen = (M, rune = 0) => 2 * (1 + 0.1 * tLv(M, 'well')) * (1 + rune);   // per second
  const MANA_PER_HIT = 3;                                                            // + per target hit
  const manaNow = (M, now, rune = 0) => Math.min(manaCap(M, rune), (M.mana || 0) + Math.max(0, now - (M.manaAt || now)) / 1000 * manaRegen(M, rune));
  const nukeRadius = (M) => 3 + 0.4 * tLv(M, 'nuke');

  // ---------------- 📜 Runes ----------------
  // every rune is a mining perk with a level (I-V); socketed into your pickaxe, each level adds `per`
  const RUNES = {
    swift:    { name: 'Swift',      icon: '💨', per: 0.06, desc: (v) => `+${Math.round(v * 100)}% mining speed` },
    bounty:   { name: 'Bounty',     icon: '🍀', per: 0.08, desc: (v) => `+${Math.round(v * 100)}% block drops` },
    shardsoul:{ name: 'Shard Soul', icon: '💠', per: 0.08, desc: (v) => `+${Math.round(v * 100)}% Shards` },
    tokenizer:{ name: 'Tokenizer',  icon: '🎟️', per: 0.12, desc: (v) => `+${Math.round(v * 100)}% Tokens` },
    surge:    { name: 'Surge',      icon: '🎯', per: 0.12, desc: (v) => `+${Math.round(v * 100)}% Momentum per target` },
    wellspring:{ name: 'Wellspring', icon: '🔮', per: 0.15, desc: (v) => `+${Math.round(v * 100)}% Mana regen (+${Math.round(v * 50)}% max)` },
    scholar:  { name: 'Scholar',    icon: '📚', per: 0.08, desc: (v) => `+${Math.round(v * 100)}% Mining XP` },
    keyfinder:{ name: 'Keyfinder',  icon: '🗝️', per: 0.15, desc: (v) => `Keysmith procs +${Math.round(v * 100)}% more often` },
  };
  const RUNE_IDS = Object.keys(RUNES), ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
  // Mystery Tomes, bought with ✳️ Infuser XP at the Infuser: a random rune, levels in [lo, hi], and rolled odds
  const TOMES = [
    { id: 'tome1', name: 'Mystery Tome', icon: '📗', cost: 400,   lo: 1, hi: 2, succ: [35, 90] },
    { id: 'tome2', name: 'Arcane Tome',  icon: '📘', cost: 4000,  lo: 2, hi: 4, succ: [30, 80] },
    { id: 'tome3', name: 'Ancient Tome', icon: '📕', cost: 40000, lo: 4, hi: 5, succ: [25, 70] },
  ];
  const tomeById = (id) => TOMES.find((t) => t.id === id) || null;
  // roll a rune out of a tome: s = success %, cf = critical fail % (fail % is what's left)
  function rollRune(tome, rnd) {
    const id = RUNE_IDS[Math.floor(rnd() * RUNE_IDS.length)], lv = tome.lo + Math.floor(rnd() * (tome.hi - tome.lo + 1));
    const s = Math.round(tome.succ[0] + rnd() * (tome.succ[1] - tome.succ[0])), cf = Math.round(rnd() * Math.min(30, (100 - s) * 0.6));
    return { id, lv, s, cf };
  }
  const RUNE_BAG = 24;                                           // unopened-and-unapplied runes you can hold
  const sockets = (M) => { const p = (M && M.prestige) || 0; return 1 + (p >= 1 ? 1 : 0) + (p >= 5 ? 1 : 0) + (p >= 15 ? 1 : 0); };
  const runeBonus = (M, id) => { let v = 0; for (const r of (M && M.rs) || []) if (r && r.id === id) v += r.lv * RUNES[id].per; return v; };
  // 🛡️ Protection Charm: a critical fail with one in your bag only counts as a normal fail (the charm is used up)
  const CHARM_COST = 150, CHARM_MAX = 5;
  // what a critical fail costs you: decided by the players' poll (W.runeRule), soft until it closes
  const RULES = {
    soft: { name: 'Soft', desc: 'Critical fail: the rune breaks and one random rune already in your pickaxe loses a level' },
    hard: { name: 'Hard', desc: 'Critical fail: the rune breaks and EVERY rune in your pickaxe is destroyed' },
  };
  // apply rune `r` into socket `slot` (an index; replaces what is there). rnd() in [0,1). Returns { out, lost } with
  // out = 'success' | 'fail' | 'crit' | 'saved' (a charm turned a crit into a fail)
  function applyRune(M, r, slot, rule, rnd) {
    const roll = rnd() * 100;
    if (roll < r.s) { M.rs[slot] = { id: r.id, lv: r.lv }; return { out: 'success' }; }
    if (roll < r.s + r.cf) {
      if ((M.charms || 0) > 0) { M.charms--; return { out: 'saved' }; }
      const lost = [];
      if (rule === 'hard') { for (let i = 0; i < M.rs.length; i++) if (M.rs[i]) { lost.push(M.rs[i]); M.rs[i] = null; } }
      else { const have = M.rs.map((x, i) => (x ? i : -1)).filter((i) => i >= 0); if (have.length) { const i = have[Math.floor(rnd() * have.length)], x = M.rs[i]; lost.push({ ...x }); x.lv--; if (x.lv <= 0) M.rs[i] = null; } }
      return { out: 'crit', lost };
    }
    return { out: 'fail' };
  }

  // ===== Deepworks. Only direct swings build charge, companion bonds and pick levels.
  const ARTS = [
    { name: 'Fault line', icon: '✛', desc: 'Cut a cross through the current layer, three blocks in each direction.' },
    { name: 'Core drill', icon: '▼', desc: 'Bore down six layers, cutting a cross on every other layer.' },
    { name: 'Prospector', icon: '◆', desc: 'Collect up to 12 matching blocks within three blocks of your strike.' }
  ];
  const PETS = [
    { name: 'Pip', kind: 'Cave bat', stat: 'Tokens', color: '#62e7db', unlock: 0 },
    { name: 'Lux', kind: 'Lantern moth', stat: 'Mining XP', color: '#ffbc56', unlock: 25 },
    { name: 'Nova', kind: 'Crystal owl', stat: 'Block drops', color: '#c4a1ff', unlock: 100 }
  ];
  const PATHS = [
    { name: 'Resonance', perk: '−1 charge required', cap: 'Charged strikes also refill 10 Mana' },
    { name: 'Appraisal', perk: '+3% Tokens', cap: 'Double Tokens on charged strikes' },
    { name: 'Attunement', perk: '+4% Mining XP', cap: 'Double companion bonus' }
  ];
  const pickNeed = level => 5 * level * (level + 1);
  const pickLevel = d => Math.min(15, Math.floor((Math.sqrt(1 + 0.8 * d.xp) - 1) / 2));
  const points = d => pickLevel(d) - d.skills.reduce((n, x) => n + x, 0);
  const bond = n => Math.min(10, 1 + Math.floor(Math.sqrt(n / 20)));
  const petPct = d => (4 + bond(d.bonds[d.pet])) * (d.skills[2] === 5 ? 2 : 1);
  const chargeMax = d => 15 - d.skills[0];
  const GEODE = 180;
  return { ARTS, PETS, PATHS, pickNeed, pickLevel, points, bond, petPct, chargeMax, GEODE,
    TOKEN_ENCH, tLv, TOKEN_RATE, MOMENTUM, momentumMult, momentumSpeed, NUKE_COST, manaCap, manaRegen, MANA_PER_HIT, manaNow, nukeRadius,
    RUNES, RUNE_IDS, ROMAN, TOMES, tomeById, rollRune, RUNE_BAG, sockets, runeBonus, CHARM_COST, CHARM_MAX, RULES, applyRune };
});
