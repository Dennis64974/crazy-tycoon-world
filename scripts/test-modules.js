// TEST_PORT=4532 node scripts/test-modules.js
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const WebSocket = require('ws'), G = require('../shared/game');
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
const port = process.env.TEST_PORT || '4532';
const temp = fs.mkdtempSync(path.join(os.tmpdir(),'ct-modules-'));
const child = spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),stdio:['ignore','ignore','inherit'],
  env:{...process.env,PORT:port,SAVE_FILE:path.join(temp,'world.json'),DEV_CASH:'20000'}});
let ws;
async function run() {
  await wait(2000);
  ws = new WebSocket('ws://localhost:'+port);
  const me = {}, messages = [];
  ws.on('message',buf=>{
    const m=JSON.parse(buf);
    if(m.t==='me') Object.assign(me,m);
    else messages.push(m);
  });
  await once(ws,'open');
  const send = m=>ws.send(JSON.stringify(m));
  async function request(m,t=m.t) {
    messages.length=0; send(m);
    for(let i=0;i<80;i++) {
      await wait(40); const r=messages.find(x=>x.t===t); if(r)return r;
    }
    throw Error('No '+t+' response');
  }
  send({t:'signup',user:'socket'+Date.now()%1000000,pass:'testpass123'});
  await wait(1800); send({t:'pickPlot',keep:true}); await wait(1000);
  const query={t:'modules',f:0};
  const view=await request(query), line=view.rows[0];
  assert(view.allowed); assert.equal(line.fee,0); assert.equal(line.current.id,null);
  const fit={...query,id:'speed',slot:line.slot,fee:0,asc:view.asc};
  const speed=(await request(fit)).rows[0];
  assert.equal(speed.current.id,'speed'); assert(speed.current.rate>line.current.rate);
  assert.equal(speed.fee,G.moduleFee(0,line.slot,'speed'));
  await wait(1300);
  assert(Math.abs(me.rates[G.oreOfFloor(0)]-speed.current.rate)<1e-6);
  send(fit); send({...fit,id:'luck'}); send({...fit,id:'constructor',fee:speed.fee});
  send({...fit,id:'value',fee:speed.fee,asc:1}); send({...fit,id:'luck',slot:-1});
  await wait(250);
  assert.equal((await request(query)).rows[0].current.id,'speed');
  const before=me.cash;
  const luck=(await request({...fit,id:'luck',fee:speed.fee})).rows[0];
  assert.equal(luck.current.id,'luck'); assert(luck.current.gild>=.18);
  assert(Math.abs(before-me.cash-speed.fee)<4);
  const value=(await request({...fit,id:'value',fee:speed.fee})).rows[0];
  assert.equal(value.current.id,'value');
  assert(Math.abs(value.current.ips/line.current.ips-1.22)<.001);
  send({t:'enterMine'}); await wait(450);
  assert.equal((await request(query)).allowed,false);
  send({...fit,fee:speed.fee}); await wait(250);
  assert.equal((await request(query)).rows[0].current.id,'value');
  console.log('Modules passed: prices, simulation, swaps, stale and invalid requests, remote access');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
  if(ws)ws.terminate();
  if(child.exitCode===null){child.kill();await once(child,'exit');}
  fs.rmSync(temp,{recursive:true,force:true});
});
