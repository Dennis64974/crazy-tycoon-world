// node scripts/test-deepworks.js
const assert = require('node:assert/strict');
const world = {}, sessions = new Map(), notices = [];
const MI = (x,y,z) => (y*12+z)*12+x;
const noop = () => {};
const prison = require('../prison-server')({
  G: require('../shared/game'), world, sessions, geo: () => ({ MI, MW:12, MD:12, H:32 }),
  toast: (s,msg) => notices.push(msg), send:noop, meState:noop, sfxTo:noop, bump:noop
});
const { P } = prison;
function miner(id) {
  const p = { mine: { rank: 7, shards: 987, prestige: 2 } };
  prison.ensure(p);
  const s = { p, inMine: true };
  sessions.set(id,s);
  return s;
}
const s = miner(1), friend = miner(2), d = s.p.mine.deep;
const act = (action,i) => prison.handlers.deepworks(s,{ action,i });
const b = new Uint8Array(12*12*32).fill(1);
s.moT = [5,31,5]; s.moAt = 1; s.p.stats = {};
const late = prison.momentum(s,b,5,31,5,Date.now());
assert(late.onTarget && !late.hit);
function swing(target = false, start = [5,31,5]) {
  const broken = [start];
  const art = prison.strike(s,b,broken,target,Date.now());
  assert.equal(new Set(broken.map(String)).size, broken.length);
  for (const [x,y,z] of broken) assert(x>=0 && x<12 && z>=0 && z<12 && y>=0 && y<32);
  return { art, broken };
}
act('pet',1); act('learn',0); act('art',-1); act('art','2');
assert.equal(d.pet + d.skills[0] + d.art,0);
for (let i=0;i<4;i++) assert.equal(swing(true).art,undefined);
assert.equal(P.points(d),1);
assert.equal(swing(true).broken.length,13);
assert.equal(d.swings,5);
act('learn',0); act('learn',1);
assert.deepEqual(d.skills,[1,0,0]);
act('reset',0); assert.equal(P.points(d),1);
act('art',1); d.charge=14; assert.equal(swing().broken.length,19);
d.charge=14; assert.equal(swing(false,[0,0,0]).broken.length,1);
act('art',2); d.charge=14; b[MI(5,30,5)]=2;
const vein = swing().broken; assert.equal(vein.length,13);
assert(vein.every(q=>b[MI(...q)]===1));
while (d.swings<25) swing();
act('pet',1); assert.equal(d.pet,1); assert(prison.xpMult(s.p)>1);
prison.ensure(s.p); assert.equal(s.p.mine.deep,d); assert.equal(s.p.mine.shards,987);
const old = world.geode.hits;
prison.strike(friend,b,[[1,31,1]],true,Date.now());
assert.equal(world.geode.hits,old+3);
while (!world.geode.until) swing(true);
assert.equal(notices.filter(t=>t.includes('geode')).length,2);
prison.blockGain(s.p,{tokens:1}); assert.equal(s.p.mine.tok,8);
world.geode.until=1; prison.blockGain(s.p,{tokens:1}); assert.equal(s.p.mine.tok,12);
d.xp=P.pickNeed(15);
for(let i=0;i<3;i++) for(let n=0;n<6;n++) act('learn',i);
assert.deepEqual(d.skills,[5,5,5]); assert.equal(P.points(d),0);
prison.blockGain(s.p,{tokens:1},true); assert.equal(s.p.mine.tok,21.2);
s.inMine=false; act('reset',0); assert.equal(P.points(d),0);
console.log('Deepworks progression, strikes, pets, co-op and validation passed');
