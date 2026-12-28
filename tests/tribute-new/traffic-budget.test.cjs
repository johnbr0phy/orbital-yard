const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');

function scene(count) {
  const b = loadBattle();
  b.run(`
    function testPilot(id, x=100000+id*2000, y=0, v=0, crown=false){
      return {id, x, y, z:0, yaw:v<0?Math.PI:0, roll:0, pitch:0,
        vx:v, vy:0, vz:0, v:Math.abs(v), spd:60, vao:true, arr:true,
        side:id%2, race:5, hulls:crown?5:0, slen:crown?400:20,
        exL:crown?200:10, exY:crown?20:5, exZ:crown?70:5,
        hp:100, hpMax:100, squad:-1};
    }
    ships = Array.from({length:${count}},(_,id)=>testPilot(id,undefined,0,0,id%30===0));
    wrecks = [];
    const sweep = sweptCandidates;
    let pilot, long, scans;
    sweptCandidates = (horizon,...args) => {
      scans.push(pilot.id);
      if(horizon===(fightsAsCrown(pilot)?16:5))long.push(pilot.id);
      return sweep(horizon,...args);
    };
    function tick(frame){
      const now=10+frame/30;
      simFrame=frame+1;
      long=[];scans=[];
      prepareTraffic(now);
      for(pilot of ships)if(!pilot.dead&&!pilot.grace)trafficPilot(pilot,now);
      return {long,scans};
    }
  `);
  return b;
}

test('1,200 ships share a deterministic long-scan budget without missing safety scans', () => {
  const b = scene(1200);
  const result = b.run(`(()=>{
    function run(){
      const seen=new Set(), first=[], last=[], turns=[];
      let maxLong=0, longestGap=0;
      for(let i=0;i<36;i++){
        const tickData=tick(i);
        if(!i)first.push(...tickData.scans);
        turns.push(tickData.long);
        for(const id of tickData.scans){
          longestGap=Math.max(longestGap,i-(last[id]??0));
          last[id]=i;
        }
        if(i<18)for(const id of tickData.long)seen.add(id);
        maxLong=Math.max(maxLong,tickData.long.length);
      }
      return {maxLong, longestGap, first:first.length, unique:seen.size, turns};
    }
    const a=run();
    for(const s of ships)s.trafficScan=null;
    const again=run();
    return {...a, repeat:JSON.stringify(a.turns)===JSON.stringify(again.turns)};
  })()`);
  assert.equal(result.first,1200);
  assert.equal(result.unique,1200);
  assert.ok(result.maxLong<=72);
  assert.ok(result.longestGap<=6);
  assert.equal(result.repeat,true);
});

test('losses, delayed arrivals and reinforcements do not starve higher IDs', () => {
  const b = scene(900);
  const result=b.run(`(()=>{
    for(let i=0;i<4;i++)tick(i);
    for(const s of ships){s.dead=s.id%5===0;s.grace=s.id%13===0;}
    for(let i=900;i<1100;i++)ships.push(testPilot(i));
    const served=new Set();
    let peak=0;
    for(let i=4;i<22;i++){
      const ids=tick(i).long;
      peak=Math.max(peak,ids.length);
      for(const id of ids)served.add(id);
    }
    const missed=ships.filter(s=>!s.dead&&!s.grace&&!served.has(s.id));
    return {missed:missed.length, peak};
  })()`);
  assert.equal(result.missed,0);
  assert.ok(result.peak<=72);
});

test('pilots outside the long-scan budget still brake for imminent crossings and debris', () => {
  const b = scene(600);
  const r=b.run(`(()=>{
    ships[570]=testPilot(570,0,0,60);
    ships[571]=testPilot(571,120,0,-60);
    ships[572]=testPilot(572,0,1000,60,true);
    ships[573]=testPilot(573,620,1000,-60,true);
    ships[574]=testPilot(574,0,2000,60);
    wrecks=[{uid:7,x:60,y:2000,z:150,yaw:0,extents:[10,10,10],rad:18,
      vx:0,vy:0,vz:-150,t0:0,bax:[0,1,0],bang:0,ax:[0,1,0],ang:0}];
    const turn=tick(0);
    const [a,b,c,d,e]=ships.slice(570,575);
    return {deferred:turn.long.every(i=>i<570), brakes:[a,b,c,d].map(s=>s.trafficBrake),
      eta:a.trafficHitAt, opposite:a.trafficHand!==b.trafficHand&&c.trafficHand!==d.trafficHand,
      wreck:e.debrisTarget, clearing:!!e.trafficGoal};
  })()`);
  assert.equal(r.deferred,true);
  assert.deepEqual(Array.from(r.brakes),[.4,.4,.4,.4]);
  assert.ok(Math.abs(r.eta-(10+80/120))<1e-7);
  assert.equal(r.opposite,true);
  assert.equal(r.wreck,7);
  assert.equal(r.clearing,true);
});

test('a clear short scan retains a more distant threat until the next full forecast', () => {
  const b = scene(600);
  const r=b.run(`(()=>{
    ships[598]=testPilot(598,0,0,60);
    ships[599]=testPilot(599,480,0,-60);
    tick(0);
    const initial=ships[599].trafficHitAt;
    for(let i=1;i<12;i++)tick(i);
    const distant=ships[599].trafficHitAt;
    for(let i=12;i<=17;i++)tick(i);
    return {initial,distant,retained:ships[599].trafficHitAt,short:scans.includes(599)&&!long.includes(599)};
  })()`);
  assert.equal(r.initial,null);
  assert.ok(r.distant>13);
  assert.equal(r.short,true);
  assert.equal(r.retained,r.distant);
});

test('small battles get the original full first scan and staggered second scan', () => {
  const b = scene(12);
  const r=b.run(`(()=>{
    ships[10]=testPilot(10,0,0,60,true);
    ships[11]=testPilot(11,1600,0,-60,true);
    const {long}=tick(0);
    return {full:long.length,hit:ships[11].trafficHitAt,next:ships[11].trafficScan};
  })()`);
  assert.equal(r.full,12);
  assert.ok(r.hit>19);
  assert.equal(r.next,10+.2+5/30);
});

test('the physical sweep still stops a between-tick crossing outside the forecast budget', () => {
  const b=scene(600);
  const result=b.run(`(()=>{
    const a=ships[598]=testPilot(598,-600,0,100);
    const hull=ships[599]=testPilot(599,0,0,0,true);
    const deferred=tick(0).long.every(id=>id<598);
    a.x=600;
    collide(10);
    return {deferred,stopped:a.x<hull.x,
      clear:!trafficContact(trafficBox(a,10),trafficBox(hull,10))};
  })()`);
  assert.equal(result.deferred,true);
  assert.equal(result.stopped,true);
  assert.equal(result.clear,true);
});

test('stacked corrections still propagate without resweeping unrelated pairs', () => {
  const b = scene(0);
  const result = b.run(`(()=>{
    // 0 and 1 are initially separate. 2 pushes 1 into 0 on the first pass.
    // The distant pair's padded bounds intersect but the hulls stay clear.
    ships=[0,20.6,34,500,521].map((x,id)=>testPilot(id,x));
    let cleanChecks=0;
    const solver=resolveTraffic;
    resolveTraffic=(a,b,now)=>{
      if(a.o.id===3&&b.o.id===4)cleanChecks++;
      return solver(a,b,now);
    };
    prepareTraffic(1);
    collide(1);
    return {pushed:ships[0].x<0,cleanChecks,untouched:ships[3].x===500&&ships[4].x===521};
  })()`);
  assert.equal(result.pushed,true);
  assert.equal(result.cleanChecks,1);
  assert.equal(result.untouched,true);
});

test('dense Auto lighting reacts to sustained misses and restores without thinning fleets',()=>{
  for(const coarse of [false,true]){
    const b=loadBattle({modules:true,coarse});
    const sample=fps=>b.run(`fpsA=${fps};adjustRenderScale(++testWall);depthLightResting`);
    b.run(`
      let testWall=0;
      qualityTier='medium';quality=PX.TIERS.medium;image={settings:{}};
      ships.length=1200;warT0=0;renderScale=1;automaticQuality=true;
    `);
    const target=coarse?30:60;
    assert.equal(sample(target/2),false);
    assert.equal(sample(target),false);
    assert.equal(sample(target/2),false);
    assert.equal(sample(target/2),true);
    assert.ok(b.run('renderScale>quality.minScale'));
    for(let i=0;i<30;i++)sample(60);
    assert.equal(b.run('depthLightResting'),false);
    assert.equal(b.run('ships.length'),1200);
    b.run('automaticQuality=false');
    assert.equal(sample(target/2),false);
    assert.equal(sample(target/2),false);
  }
});
