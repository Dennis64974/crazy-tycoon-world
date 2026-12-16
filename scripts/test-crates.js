// node scripts/test-crates.js
const assert = require('node:assert/strict');
const G = require('../shared/game');
const player = () => ({mine:{prestige:0}, bsm:{best:0}, asc:0, cos:{own:[]}, tcos:{own:[]}});
const p = player(), late = player();
late.mine.prestige=1; late.bsm.best=10; late.asc=1;
for (const kind of Object.keys(G.CRATES)) {
  for (const state of [p,late]) {
    const odds = G.poolOdds(kind,state);
    let cursor=0;
    for (const row of odds) {
      const middle = (cursor+row.pct/2)/100;
      assert.equal(G.rollPool(kind,()=>middle,state).id,row.id);
      if (state===p) assert(!['star','star3','ptok','ptok3','core','core3'].includes(row.id));
      cursor+=row.pct;
    }
    assert(Math.abs(cursor-100)<1e-8);
    if (state===late) assert.deepEqual(odds,G.poolOdds(kind));
  }
  if (G.poolOdds(kind).some(x=>x.id==='cos')) {
    let cursor=0;
    G.COS_ODDS[kind].forEach((weight,i)=>{
      if (weight) {
        const c=G.crateCosmetic(p,kind,()=>(cursor+weight/2)/100);
        assert.equal(c.rarity,G.RARITY_ORDER[i]);
        assert(c.id);
      }
      cursor+=weight;
    });
    assert(Math.abs(cursor-100)<1e-8);
  }
}
assert.equal(G.keyChance(29),0);
assert.equal(G.keyChance(30),.02);
assert.equal(G.keyChance(39),1);
for (let i=0;i<39;i++) assert(!G.crateProgress(p,'builder','rare',()=>.999));
assert(!G.crateProgress(p,'daily','rare',()=>.999));
const resumed=JSON.parse(JSON.stringify(p));
assert(G.crateProgress(resumed,'builder','rare',()=>.999));
assert.equal(resumed.pity.builder,0);
assert.equal(resumed.pity.daily,1);
assert.equal(resumed.dust,41);
assert(!G.crateProgress(p,'builder','legendary',()=>0));
assert.equal(p.pity.builder,0);
p.pity.builder=30;
assert(G.crateProgress(p,'builder','common',()=>.01));
const item=G.DUST_ITEMS.find(x=>x.rarity==='common');
p.dust=19;
assert(!G.craftStyle(p,item.id));
p.dust=1000;
for(const id of [null,'constructor','__proto__',G.CRATE_POOL.find(x=>x.rarity==='mythic').id]) assert(!G.craftStyle(p,id));
assert.equal(G.craftStyle(p,item.id).id,item.id);
assert(!G.craftStyle(p,item.id));
assert.equal(p.dust,980);
assert(p.cos.own.includes(item.id));
p.cos.own=G.CRATE_POOL.map(c=>c.id);
assert.deepEqual(G.crateCosmetic(p,'common',()=>0),{dust:5,rarity:'common'});
assert.deepEqual(G.crateCosmetic(p,'mythic',()=>.999),{dust:150,rarity:'mythic'});
console.log('Crate eligibility, all weighted intervals, guarantees, Dust and ownership passed');
