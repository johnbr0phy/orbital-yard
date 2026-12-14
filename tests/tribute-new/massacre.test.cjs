const test=require('node:test'),assert=require('node:assert/strict');
const AI=require('../../armada-battle-ai-new.js');
const {loadBattle}=require('./headless-battle.cjs');
const definitions=loadBattle().run('RACE_DEFS');

test('station spreads use independent axes, not one diagonal line',()=>{
  const b=new AI.FleetMinds(definitions);let sxz=0,sxx=0,szz=0;
  for(let i=0;i<400;i++){const a=b.seedShip({id:i,side:0,race:5,seed:7000+i*97});sxz+=a.lane*a.depth;sxx+=a.lane*a.lane;szz+=a.depth*a.depth;}
  assert.ok(Math.abs(sxz/Math.sqrt(sxx*szz))<.15,'lane and depth are uncorrelated');
});

test('the Empire screen is not mustered inside the Executor, and does not flatten under her belly',()=>{
  const b=loadBattle();b.start(5,17,42,48);
  const inside=b.run(`ships.filter(c=>c.side===0&&c.hulls>=50).flatMap(c=>{const h=Math.max(c.exL||0,c.slen*.5),cy=Math.cos(c.yaw),sy=Math.sin(c.yaw);
    return ships.filter(s=>s.side===0&&s.slen<120&&!s.hulls).filter(s=>{const dx=s.x-c.x,dz=s.z-c.z,along=dx*cy+dz*sy;
      return along>0&&along<h&&Math.abs(-dx*sy+dz*cy)<c.exZ&&Math.abs(s.y-c.y)<c.exY;}).map(s=>s.id);}).length`);
  assert.equal(inside,0);
  // Wings intentionally start in different altitude bands. Measure each
  // pilot against its own station after carrier assignments, not the mean.
  b.step(1/30);
  b.run('const musterY=ships.map(s=>s.y)');
  b.step(299/30);
  const drift=b.run("ships.filter(s=>s.side===0&&!s.dead&&s.arr&&!s.hulls&&s.slen<120).map(s=>Math.abs(s.y-musterY[s.id]))");
  assert.ok(drift.length>0&&Math.max(...drift)<300,'largest departure from the screen: '+Math.max(...drift));
});

test('when the First Ones start unmaking a holding line, it breaks: pilots charge or run',()=>{
  const b=loadBattle();b.start(5,17,42,48);
  // Drives and formation changes can move the first strike. Observe the line
  // before the first casualty and check the response from that actual strike.
  let formed=false;
  for(let t=0;t<240&&!b.run('battleAI.story.sides[0].lossAt!=null');t++){
    formed ||= b.run("ships.some(s=>s.side===0&&s.arr&&!s.dead&&!s.hulls&&s.slen<120&&s.ai?.action==='HOLD')");
    b.step(.25);
  }
  assert.ok(formed,'the fixture holds a line before the first strike');
  // Over the next 4 s: who chose to charge or run (a later strike can kill those who chose first).
  let chose=0,r;
  for(let t=0;t<4;t++){b.step(1);r=b.run(`(()=>{const f=ships.filter(s=>s.side===0&&!s.dead&&s.arr&&s.ai&&!s.hulls&&s.slen<120);
    return {n:f.length,hold:f.filter(s=>s.ai.action==='HOLD'||s.ai.order?.kind==='GUARD').length,charge:f.filter(s=>s.ai.response==='CHARGE').length,
      flee:f.filter(s=>s.ai.response==='FLEE').length,lost:ships.filter(s=>s.side===0&&s.dead).length,released:battleAI.story.sides[0].lossAt!=null};})()`);chose=Math.max(chose,r.charge+r.flee);}
  r.chose=chose;
  assert.ok(r.lost>0,'the ancients struck');
  assert.ok(r.released,'the side registered it was under fire');
  assert.equal(r.hold,0,'nobody holds the parade line under fire: '+JSON.stringify(r));
  assert.ok(r.chose>0,'survivors choose to charge or flee: '+JSON.stringify(r));
});

test('a doctrine that forbids retreat answers a massacre by charging',()=>{
  const b=new AI.FleetMinds(definitions);
  b.story.ready=true;b.story.sides[0].race=19;b.story.sides[1].race=17;
  const s={id:1,side:0,race:19,seed:4242,x:0,y:0,z:0,yaw:0,hp:10,hpMax:10,slen:30,rad:15,spd:60,spdMax:85,turn:1,v:40,vy:0,hulls:0,arr:true,grace:false,dead:false,squad:-1,kills:0};
  const foe={id:2,side:1,race:17,seed:99,x:5000,y:0,z:0,yaw:Math.PI,hp:900,hpMax:900,slen:1600,rad:800,spd:20,v:10,vy:0,hulls:0,arr:true,grace:false,dead:false,squad:-1};
  b.equip(s);b.index([s,foe],1);
  s.ai.shock=4;s.ai.dread=2;s.ai.contacts.set(2,{...b.snapshot(foe,1,false),confidence:.8});
  b.think(s,1);
  assert.equal(s.ai.response,'CHARGE');assert.equal(s.ai.action,'ATTACK');assert.equal(s.ai.target,2);
});

test('a rapid fleet loss reaches remote survivors as a report, without granting a firing lock',()=>{
  const minds=new AI.FleetMinds(definitions),story=minds.story;
  const ships=Array.from({length:5},(_,id)=>({id,side:id===4?1:0,race:id===4?17:5,seed:700+id,x:id===3?6000:0,y:0,z:id===4?1000:0,yaw:0,hp:10,hpMax:10,slen:30,rad:15,spd:60,spdMax:90,turn:1,v:40,vy:0,hulls:0,squad:-1,arr:true,grace:false,dead:false}));
  for(const s of ships)minds.equip(s);minds.index(ships,1,[]);story.ready=true;story.sides[0].race=5;story.sides[0].alive0=20;
  const survivor=ships[3],killer=ships[4];survivor.ai.order={kind:'HOLD',until:20};
  for(let i=0;i<3;i++){ships[i].dead=true;story.onDeath(ships[i],killer,1+i*.2);if(i<2)assert.equal(survivor.ai.shock||0,0,'a single distant loss does not trigger fleet shock');}
  minds.think(survivor,1.5);
  assert.ok(['CHARGE','FLEE'].includes(survivor.ai.response));assert.notEqual(survivor.ai.action,'HOLD');
  assert.equal(survivor.ai.contacts.get(killer.id).direct,false);assert.equal(minds.fireable(survivor,killer,1.5),false);
});

function defensiveLine(plan='HOLD'){
  const minds=new AI.FleetMinds(definitions),story=minds.story;
  const ships=Array.from({length:5},(_,id)=>({
    id,side:id===4?1:0,race:0,seed:200+id,x:id===4?6000:0,y:0,z:0,yaw:0,
    hp:10,hpMax:10,slen:id===2?400:30,rad:15,spd:50,spdMax:80,
    hulls:id===2?10:0,arr:true,dead:false,squad:id<2?id:-1
  }));
  const squads=[{side:0,role:'screen',state:'steady',mem:[0,3]},{side:0,role:'main',state:'steady',mem:[1]}];
  for(const s of ships)minds.equip(s);
  minds.index(ships,5,squads);
  story.ready=true;story.start=1;story.now=5;story.objective={kind:'ANNIHILATE'};
  story.sides[0].plan={kind:plan,state:'forming',since:0,caps0:0};
  story.sides[0].center={x:0,y:0,z:0};
  story.sides[1].center={x:6000,y:0,z:0};
  story.setOrder(ships[3],'RESCUE',{anchor:2,until:70});
  return {minds,story,ships,squads};
}

test('a hostile hit releases the screen, line and capitals together and preserves the rescue',()=>{
  const {minds,story,ships,squads}=defensiveLine();
  story.planOrders(5,squads);
  assert.deepEqual(ships.slice(0,4).map(s=>s.ai.order?.kind),['GUARD','HOLD','HOLD','RESCUE']);
  minds.damage(ships[1],1,ships[0],5.5);
  story.planStep(6,squads);
  assert.equal(story.sides[0].plan.state,'forming','friendly damage does not break the line');
  minds.damage(ships[1],1,ships[4],6.5);
  story.planStep(7,squads);
  story.planOrders(7,squads);
  assert.equal(story.sides[0].plan.released,'under fire');
  assert.deepEqual(ships.slice(0,4).map(s=>s.ai.order?.kind),[undefined,undefined,undefined,'RESCUE']);
  assert.ok(squads.every(q=>q.role==='main'));
  assert.equal(story.events.filter(e=>e.type==='planSwitch').length,1);
});

test('an unopposed siege leaves its screen and takes up pursuit only in a stalled annihilation',()=>{
  const {minds,story,ships,squads}=defensiveLine('SIEGE');
  story.planOrders(5,squads);
  story.planStep(40,squads);
  assert.equal(story.sides[0].plan.state,'forming');
  story.planStep(41,squads);
  story.planOrders(41,squads);
  assert.equal(story.sides[0].plan.released,'waited');
  assert.equal(ships[0].ai.order,null);
  assert.equal(story.stalled,false);
  const cap=ships[2];
  Object.assign(cap.ai,{action:'ESCORT',nextThink:60,nextScan:60,friends:[ships[1]]});
  const before=minds.destination(cap,41,true);
  assert.equal(before.mode,'ESCORT');
  story.planStep(46,squads);
  assert.equal(story.stalled,true);
  const after=minds.destination(cap,46,true);
  assert.equal(after.mode,'SEARCH');
  assert.ok(after.goal[0]>5000,'the capital closes the occupied enemy sector');
  assert.equal(minds.fireable(cap,ships[4],46),false,'a search sector gives no firing lock');
  minds.damage(ships[0],1,ships[4],47);
  story.planStep(47,squads);
  assert.equal(story.stalled,false);
  story.objective={kind:'STATION'};
  story.planStep(100,squads);
  assert.equal(story.stalled,false);
});
