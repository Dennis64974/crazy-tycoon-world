// @agent3 2026-12-15. Offline research fixture. No accounts, server or save files.
// Run node scripts/research-pads.cjs [--paths] [--floors 250] [--prestige 4] [--robots] from the project root.
const P = require('../shared/pads.js');
const assert = require('node:assert/strict');
const round = x => +x.toFixed(2);
const argv = process.argv.slice(2);
const pathOutput = argv.includes('--paths');
const useRobots = argv.includes('--robots');
function argInt(flag, def) {
  const idx = argv.indexOf(flag);
  if (idx < 0 || idx + 1 >= argv.length) return def;
  const n = Math.floor(Number(argv[idx + 1]));
  return Number.isFinite(n) && n >= 0 ? n : def;
}
const maxFloors = Math.max(1, argInt('--floors', 50));
const prestige = argInt('--prestige', 0);

// Normalize every theme to floor index 0 with the starter chain funded, no other
// income or movement time. All gains are nonnegative, so buying as soon as
// affordable is optimal for any fixed order. Each post-starter state has $0 left.
// Memoization thus needs only the owned subset. Stop on the first set piece.
function solve(theme) {
  const pads = P.THEMES[theme].pads;
  const starter = pads.slice(0,3).map(p=>p.id);
  assert.equal(pads.slice(0,3).reduce((s,p)=>s+p.cost,0),P.START_CASH);
  for(let i=0;i<3;i++) assert(P.reqsMet(pads[i],starter.slice(0,i)));
  assert(P.income(starter,theme,0)>0);
  const memo = new Map();
  function best(owned) {
    const key = [...owned].sort().join('|');
    if(memo.has(key)) return memo.get(key);
    const rate = P.income(owned,theme,0);
    const moves = P.availablePads(owned,theme).map(p=>{
      const rest = p.kind==='setpiece' ? {time:0,path:[]} : best([...owned,p.id]);
      return {time:p.cost/rate+rest.time,path:[p.id,...rest.path]};
    }).sort((a,b)=>a.time-b.time);
    assert(moves.length);
    memo.set(key,moves[0]);
    if(owned.length===3) console.log(theme,'first options (seconds to finish with optimal follow-up)',moves.map(x=>x.path[0]+' '+round(x.time)).join(', '));
    return moves[0];
  }
  const opt=best(starter);
  let time=0, owned=starter.slice();
  while(!owned.includes(P.setpieceId(theme))){
    const [p]=P.availablePads(owned,theme).sort((a,b)=>a.cost-b.cost);
    time+=p.cost/P.income(owned,theme,0);
    owned.push(p.id);
  }
  assert(opt.time<=time+1e-8);
  const steps=opt.path.map(id=>pads.findIndex(p=>p.id===id)+1);
  console.log('best / cheapest / pads bought / states',round(opt.time),round(time),opt.path.length+3,memo.size);
  if(pathOutput) console.log('best after starter',steps.join(' '),opt.path.join(' '));
}

// Follow the authored list, buying every pad on each floor. Include all earlier
// income, prestige multiplier, optional active robot scaling (--robots), floor traits,
// and theme pair synergies. The constant gap is a sensitivity parameter, not measured walking time.
function climb(gap) {
  let cash=P.START_CASH, time=0, count=0, auto=null;
  const pr={ floors:{}, prestige, traitSeed:prestige };
  const milestones=[];
  const marks=new Set([1,2,6,10,25,50,100,150,200,250,maxFloors]);
  const getMult=useRobots ? (_tid, fi) => 1 + 0.12 * fi : null;
  let rate=0;
  for(let fi=0;fi<maxFloors;fi++){
    const theme=P.floorMeta(fi).themeId, owned=[];
    const trait=P.floorTrait(fi, prestige);
    pr.floors[fi]={ owned };
    for(const p of P.THEMES[theme].pads){
      assert(P.reqsMet(p,owned));
      const cost=P.padCost(p,fi,trait);
      const dt=Math.max(gap,cash>=cost?0:(cost-cash)/rate);
      assert(Number.isFinite(dt));
      cash+=dt*rate;
      time+=dt;
      if(!auto && cash>=P.AUTOBUILD_COST) auto={floor:fi+1,seconds:round(time),priorBuys:count};
      cash=Math.max(0,cash-cost);
      owned.push(p.id);
      count++;
      rate=P.totalIncome(pr, getMult);
    }
    if(marks.has(fi+1))milestones.push([fi+1,round(time),count]);
  }
  console.log('gap',gap,'floors',maxFloors,'prestige',prestige,'robots',useRobots,'auto',auto,'[floor, seconds, purchases]',JSON.stringify(milestones));
}

for(const theme of P.THEME_ORDER) solve(theme);
for(const gap of [0,2,5,10]) climb(gap);
for(const n of [50,100,250]){
  const buys=Array.from({length:n},(_,i)=>P.THEMES[P.floorMeta(i).themeId].pads.length).reduce((a,b)=>a+b,0);
  console.log(n,'floors',buys,'pads, seconds at 220ms/step',round(buys*.22));
}
for(const count of [1,2,3]){
  const ids=['dropper1','belt1','collector','dropper2','dropper3'].slice(0,2+count);
  console.log(count,'droppers: legal choices with payback in seconds',P.availablePads(ids,'foundry').map(p=>p.id+' '+P.padDelta(ids,p.id,'foundry',0).payback).join(', '));
}
