const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {loadBattle} = require('./headless-battle.cjs');
const {loadForge} = require('../../scripts/variety-lib.cjs');

function battle() {
  const b = loadBattle({modules:true});
  b.start(6,9,7,48);
  b.step(1/30);
  assert.equal(b.run('flightDecks.length'),2);
  return b;
}

test('a small carrier and unconverted capitals leave their whole fleet on the normal arrival schedule',()=>{
  const b=loadBattle();
  b.start(5,6,1101,48);
  const result=b.run(`(()=>{
    const delays=ships.map(s=>s.delay);
    fitFlightDecks();
    return {classes:ships.map(s=>s.meta.klass),decks:flightDecks.length,
      unchanged:ships.every((s,i)=>s.delay===delays[i]&&s.embarked==null&&!s.hangar)};
  })()`);
  assert.ok(result.classes.includes('QUASAR FIRE-CLASS CARRIER'));
  assert.ok(result.classes.includes('MC75 ORDNANCE-CLASS STAR CRUISER'));
  assert.equal(result.decks,0);
  assert.ok(result.unchanged);
});

test('the full casing is supported by real hull triangles, with room for the longest pilot',()=>{
  // headless-battle normally replaces meshes with boxes. Use the actual
  // forge here and independently cast rays with the gun obstruction tree.
  const forge=loadForge(path.join(__dirname,'../..')),b=forge.page;
  const cases=[
    {f:9,seed:1733802564,band:2},  // Poseidon
    {f:6,seed:3334971063,hulls:50}, // MC75 carrier conversion
    {f:7,seed:4063115260,band:2}   // Morshin with a thin, far outboard sail
  ];
  b.context.hosts=cases.map(job=>{
    const {mesh,meta,fireHull}=forge.forge({id:0,...job}).out;
    return {meta,race:job.f,hullMesh:mesh,fireHull,slen:meta.length,
      exL:meta.length/2,exY:meta.height/2,exZ:meta.beam/2,x:0,y:0,z:0,yaw:0};
  });
  const results=b.run(`hosts.map(c=>{
    const pilot={exL:13,exY:12,exZ:18};
    const bay=carrierBay(c,[pilot]);
    if(!bay)return null;
    const {width:w,mouth:[x,y,z]}=bay;
    let gaps=0;
    for(const dx of [-1,-.6,0,.6,1])for(const dy of [-.34,0,.34]){
      const point=[x+dx*w,y+dy*w,z];
      if(ownHullClear(c,point,[point[0],point[1],z-1.215*w],0))gaps++;
    }
    return {gaps,clearance:z-.435*w-c.exZ-2*pilot.exL,
      fits:w>=Math.max(pilot.exY*5,pilot.exZ*3,pilot.exL*2.8)&&2*w<=c.slen*.18};
  })`);
  for(const r of results.slice(0,2)){
    assert.ok(r?.fits&&r.clearance>0,JSON.stringify(r));
    assert.equal(r.gaps,0);
  }
  assert.equal(results[2],null);
});

test('a forged wing launches from a moving carrier and holds its second wave in reserve',()=>{
  const b=battle();
  const r=b.run(`(()=>{
    const c=flightDecks[0],h=c.hangar,wing=h.queue.map(q=>q.s),first=wing[0];
    const count=ships.length,initial=counts.slice();
    let opening=false,blocked=false,overlaps=0,poses=0,maxStep=0;
    for(let i=0;i<13*30;i++){
      capturePrevious();
      battleTime+=1/30;simStep(battleTime,1/30);
      if(h.door>0&&h.door<1&&!first.arr)opening=true;
      if(first.arr&&h.door<1&&first.deckRun)blocked=true;
      for(const s of wing)if(s.deckRun?.mode==='launch'){
        const box=trafficBox(s,battleTime);
        for(const o of ships)if(o!==s&&o.arr&&!o.dead&&trafficContact(box,trafficBox(o,battleTime)))overlaps++;
        maxStep=Math.max(maxStep,Math.hypot(s.x-s.px,s.y-s.py,s.z-s.pz));poses++;
      }
    }
    return {opening,blocked,overlaps,poses,maxStep,departures:h.sorties,reserves:h.queue.length,
      sameBudget:ships.length===count&&initial.every((n,i)=>spawned[i]===n),
      active:first.arr&&!first.grace&&first.embarked==null&&first.ai.equipped,
      reserve:h.queue.every(q=>q.wave===2&&!q.s.arr&&q.s.grace&&q.s.embarked===c.id&&q.s.delay===Infinity)};
  })()`);
  assert.ok(r.opening&&!r.blocked&&r.sameBudget&&r.active&&r.reserve,JSON.stringify(r));
  assert.equal(r.departures,4);assert.equal(r.reserves,4);
  assert.ok(r.poses>100&&r.maxStep<20&&r.overlaps===0,JSON.stringify(r));
});

test('emergency approaches leave player control alone, recover and relaunch the same pilot, and account for a lost deck',()=>{
  const b=battle();
  const r=b.run(`(()=>{
    const c=flightDecks[0],h=c.hangar;
    // Isolate the deck and a wounded pilot to keep hostile fire out of
    // the approach. All hulls and flight controls are from the actual deal.
    const s=ships.find(t=>t.side===0&&t.band===0&&!t.hero&&t.embarked==null&&Math.max(t.exL*2.8,t.exZ*3,t.exY*5)<h.width);
    const foe=ships.find(t=>t.side===1&&t.band===0&&!t.hero);
    c.arr=s.arr=true;c.grace=s.grace=false;c.vx=c.vy=c.vz=0;
    h.queue.forEach(q=>q.ready+=35);
    [s.x,s.y,s.z]=deckPoint(c,0,200);s.hp=s.hpMax*.45;s.vx=s.vy=s.vz=0;
    pilotId=s.id;stepFlightDecks(2,1/30);const untouched=!s.deckRun;pilotId=null;
    let aboard=false;
    for(let i=61;i<551;i++){
      battleTime=i/30;stepFlightDecks(battleTime,1/30);
      if(s.embarked===c.id&&!s.arr&&s.grace)aboard=true;
    }
    const repaired=s.hp/s.hpMax,active=s.arr&&!s.grace,slot=h.queue[0].s;
    foe.arr=true;foe.grace=false;[foe.x,foe.y,foe.z]=deckPoint(c,battleTime,70);foe.vx=foe.vy=foe.vz=0;
    const blocked=!deckClear(c,slot,battleTime),before=counts[0],queued=h.queue.length;
    kill(c,battleTime);
    const accounted=counts[0]===ships.filter(t=>!t.dead&&t.side===0).length&&h.queue.every(q=>q.s.dead);
    const lost=before-counts[0];
    for(const t of ships)if(t.side===0&&!t.dead)kill(t,battleTime);
    return {attempts:h.attempts,landings:h.landings,sorties:h.sorties,repaired,active,aboard,untouched,blocked,lost,queued,accounted,winner};
  })()`);
  assert.ok(r.untouched&&r.blocked&&r.aboard&&r.repaired>=.78&&r.active,JSON.stringify(r));
  assert.equal(r.attempts,1);assert.equal(r.landings,1);assert.equal(r.sorties,1);
  assert.ok(r.accounted&&r.lost===r.queued+1,JSON.stringify(r));assert.equal(r.winner,1);
});
