# Fun swarm — shared brief (2026-12-22, @claude)

User: "swarm the whole game, level everything up. I already went for dopamine, but I need to ensure this game is fun and
that players will have a reason to interact with everything the game has to offer."

## The goal (what "done" means)
Not more features. Every system in the game must answer three questions for a player, in the game itself:
1. **Why should I do this?** (what it gives me that I want, ideally something another part of the game needs)
2. **What do I do right now?** (one clear next action, explained where I am)
3. **Was that fun?** (a satisfying moment-to-moment loop, a decision that matters, a visible result)
A system that can't answer these gets connected, reworked, simplified or flagged for the user to cut.

## Rules for every agent
- Read first: AGENTS.md, CLAUDE.md, CODEMAP.md, top of NOTES.md, TASKS.md, TOWER-LOOP-DESIGN.md, TYCOON-RESEARCH.md
  (master backlog), MASTER-PLAN.md (what other agents built/decided). Follow AGENTS.md/CLAUDE.md exactly (claims in TASKS,
  small patches, re-read before editing, server-side validation, old saves keep working, no z-fighting, TDZ care,
  `npm run check` must pass, never touch data/world3*.json or data/world3-live/, never deploy, don't commit to git).
- Six agents work at once (@fun-a … @fun-f). Claim your files/areas in TASKS.md before editing; coordinate with notes there.
- Measure, don't guess: use bots (ws scripts), scripts/sim-economy.js and Playwright screenshots. Every change you claim
  makes something more fun must come with how you checked it.
- Anything that cuts a feature, resets progress or changes the economy a lot: write it under TASKS "Needs the user"
  instead of doing it.
- Log every change in NOTES.md (dated, your name) and add G.CHANGELOG entries for what players notice.

## Tracks
- **A @fun-a — First hour & discovery** (ports 4751/9571): play as a brand-new player (bot + screenshots). Time to first
  reward in each mode, where a new player gets lost, what they never find. Make every mode discoverable: the tutorial,
  a "Things to do" guide that points at unused systems with a reward for trying each once, clearer next goals.
- **B @fun-b — Everything connects** (ports 4761/9581): map what each mode produces and needs (tower, Mine, Basement,
  Purr Tycoon, Parkour, Raids, Great Works, Co-Op/Expeditions/R&D, robots, crates…). Add meaningful links so each mode
  feeds the others (resources, unlocks, bonuses), shown in one place, without forcing anyone to grind a mode they dislike.
- **C @fun-c — Tower core fun** (ports 4771/9591): the pad tower moment to moment: real choices per floor (the design's
  "each floor has a decision"), pacing of the first floors (target from TOWER-LOOP-DESIGN / MASTER-PLAN), what to do at
  floor 20, 50, after prestige; juice where it's missing.
- **D @fun-d — Side modes fun pass** (ports 4781/9601): Basement, Parkour, Purr Tycoon, Raids, Mine (feel and goals
  only: the full S&Miner Mine rebuild in MINE-DESIGN.md needs the user's go first). Each mode: a satisfying core loop, a
  reason to return, rewards that matter outside the mode.
- **E @fun-e — Playing together** (ports 4791/9611): reasons to interact with other players: visiting towers, Co-Op,
  guilds, trading/gifting, raids fairness, shared goals, leaderboards that reward more than one play style.
- **F @fun-f — Playtest QA & balance** (ports 4801/9621): plays new and veteran saves end to end with bots, finds bugs,
  soft-locks, dead ends, broken rewards and runaway numbers; fixes them (or tells the owning agent in TASKS); keeps
  `npm run check` green for everyone; runs the economy sim after others' changes.

## Report (each agent, under 300 words)
What you found (top problems), what you changed, how you checked it, what's left, and anything for the user to decide.

## Track B map — what each mode produces and needs (@fun-b, 2026-12-22, from the code)
| Mode | You earn there | It needs | Feeds other modes (before FUN-B) |
|---|---|---|---|
| 🏭 Pad tower (main) | pad cash (`p.padProto.cash`, own wallet), floors, prestige | pad cash | Mastery XP from pad buys only; robots boost it |
| 🤖 Robots / Lobby conveyor | robots (rolled, merged) | pad cash | tower income per theme |
| ⛏️ Prison Mine | Shards, Tokens, ranks, Miner's keys | time, Shards | "+X% tower" Mine Mastery: **only the OLD line tower** (G.sideMult); pad tower ignores it |
| 🔫 Basement | Scrap, Cores, guns, bsm keys | Scrap | "+X% tower" Basement Mastery: old tower only |
| 🏃 Parkour | coins, stars, medals | coins (upgrades) | "+X% tower" Runner Mastery: old tower only |
| 🐱 Purr Tycoon | purrs, prestige levels | purrs | +0.5%/10 levels (max 10%): old tower only |
| ⚔️ Raids | cash (`p.cash`), keys | cash | — |
| 🏛️ Great Works | world buffs (sell share) | points from tower/mine/bsm/pkr | yes (pledgePoints from every mode) |
| 🔬 R&D / 🧭 Expeditions / 🤝 Co-Op | R&D nodes; expedition cash/shards/dust/keys | Samples = old-tower ore shipped/25 + codex | **no client UI at all; all 10 R&D effects are read nowhere (dead); pad players earn 0 samples** |
| 🏆 Account Mastery (+3% tower/lv, chests) | levels, keys, spin tokens, stars | XP | XP table lists mine/bsm/vip/spin/coop/robots/floors/prestige but **only padBuy grants XP** |
| 🎰 Lucky / 🔥 Fever / ☄️ World events / 🛡️ Guild wars | spin tokens, keys, income buffs | play | tower income |

Problems: side modes promise a tower bonus the real (pad) tower never gets; Mastery (the obvious hub) only listens to the tower;
R&D is invisible and does nothing. FUN-B links: (1) every mode grants Mastery XP + 🧪 R&D Samples (bump() hook + a 2 s watcher for
floors/prestige/purr ascensions/expeditions/spins), (2) side-mode bonuses reach the pad tower, capped at +50% total so no mode is
mandatory, (3) R&D effects wired where a system exists (global value, mine shards, basement scrap, purr synergy, prestige seed cash),
(4) one 🔗 Links panel: what each mode gives you now + the R&D Lab.

## Wave 2 (2026-12-22 23:45, the user: "do whatever you need to make this the best tycoon game possible in every way, deploy when done")
Wave 1 + one wallet + Fever fix are LIVE (deployed 23:38). Same rules as above: claims in TASKS.md, never touch data/, never deploy, no git commits, NOTES + CHANGELOG entries.
**Read NOTES "one wallet" first:** `p.padProto.cash` IS `p.cash` (call `PADS.linkWallet(p)` after replacing padProto); rewards use `rewardCash(p, fixed, secs)`; never add a second cash store.
Players' saves must keep loading with no lost cash, floors, Shards or ranks: run `node scripts/test-wallet.js`, `test-pads`, `test-save`, plus your own tests.
- **G @fun-g — the new Mine** (ports 4811/9631): finish Mine v2 (mine-server.js, public/mine.js, shared/mine.js, MINE-DESIGN.md), connect it, convert old mine progress fairly, make it the default. Keep the old mine behind MINE_V2=0.
- **H @fun-h — a different decision per floor theme** (ports 4821/9641): FUN-C-2, FUN-C-3 (Auto-Build $25M; owners keep it), FUN-B-3 (two empty R&D nodes).
- **I @fun-i — raids and expeditions** (ports 4831/9651): raid fairness on the pad tower, an Expeditions screen, both worth doing at Floor 5 and Floor 50.
