const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const S=require('../../armada-total-war-sim.js');

function evolve(b,seconds,drain=true){for(let t=0;t<Math.round(seconds/S.STEP);t++){b.step();if(drain)b.drainEvents();}return b;}
test('every one of 23 fleets starts with 600 individual ships and three combat classes',()=>{
  const b=S.createBattle({seed:7});assert.equal(b.count,13800);
  for(let f=0;f<23;f++){
    const classes=[0,0,0];for(let i=f*600;i<(f+1)*600;i++){assert.equal(b.fleet[i],f);assert.equal(b.alive[i],1);classes[b.kind[i]]++;}
    assert.deepEqual(classes,[420,144,36]);assert.equal(b.counts[f],600);
  }
  assert.throws(()=>S.createBattle({fleets:[{},{}]}));assert.throws(()=>S.createBattle({perFleet:601}));
});
test('seeded combat is independent of how often a renderer drains visual events',()=>{
  const a=S.createBattle({seed:49,perFleet:24}),b=S.createBattle({seed:49,perFleet:24});
  for(let i=0;i<120;i++){a.step();a.drainEvents();b.step();}
  assert.deepEqual(a.snapshot(),b.snapshot());assert.deepEqual(a.kills,b.kills);assert.equal(a.stats.shotsTotal,b.stats.shotsTotal);
  assert.ok(a.stats.shotsTotal>0);assert.ok(b.drainEvents().length<=117);
});
test('all 23 factions participate and no camera is needed to keep every fleet fighting',()=>{
  const b=evolve(S.createBattle({seed:73013}),3);
  assert.ok([...b.shotsByFleet].every(x=>x>0));assert.ok(b.stats.shotsTotal>1000);
  for(let i=0;i<b.count;i++){
    assert.ok(Number.isFinite(b.x[i]+b.y[i]+b.z[i]+b.yaw[i]+b.pitch[i]));
    assert.ok(Math.hypot(b.x[i],b.z[i])<8500&&Math.abs(b.y[i])<2400);
  }
  assert.equal(b.stats.live,[...b.counts].reduce((a,b)=>a+b,0));
});
test('shot events reference an enemy and damage arrives after flight time, not at launch',()=>{
  const b=S.createBattle({seed:35,perFleet:24});let witnessed=false;
  for(let n=0;n<80&&!witnessed;n++){
    b.step();const events=b.drainEvents();
    for(const e of events)if(e.type==='shot'){
      assert.notEqual(b.fleet[e.source],b.fleet[e.target]);assert.ok(e.duration>=.04&&e.duration<=5);
      assert.ok([...e.from,...e.to].every(Number.isFinite));assert.equal(e.time,b.time);
      if(b.stats.hitsTotal===0){assert.ok(b.stats.queuedHits>0);witnessed=true;}
    }
  }
  assert.ok(witnessed);evolve(b,4);assert.ok(b.stats.hitsTotal>0);
});
test('dense formations retain bounded target, separation and visual work at full population',()=>{
  const b=S.createBattle({seed:81});
  for(let i=0;i<b.count;i++){b.x[i]=(i%31)*8;b.y[i]=(i%11)*7;b.z[i]=(i%43)*8;b.hp[i]=b.hpMax[i]=1e7;}
  for(let n=0;n<40;n++){
    b.step();assert.equal(b.stats.live,13800);
    assert.ok(b.stats.targetDecisions<=Math.ceil(b.count/8));
    assert.ok(b.stats.targetChecks<=b.stats.targetDecisions*S.TARGET_LIMIT);
    assert.ok(b.stats.factionChecks<=b.stats.targetDecisions*22);
    assert.ok(b.stats.collisionChecks<=Math.ceil(b.count/4)*S.COLLISION_LIMIT);
    assert.ok(b.stats.queuedHits<=S.HIT_CAPACITY);assert.ok(b.drainEvents().length<=117);
  }
  assert.equal(b.stats.queueBackpressure,0);assert.ok(b.stats.shotsTotal>0);
  const chosen=new Set();for(let i=0;i<b.count;i++)if(b.target[i]>=0)chosen.add(b.fleet[b.target[i]]);
  assert.equal(chosen.size,23,'bounded dense-cell scans must not always favor the last faction inserted');
});

function retainShips(b,ids){
  b.alive.fill(0);
  b.counts.fill(0);
  b.stats.live=ids.length;
  for(const i of ids){
    b.alive[i]=1;
    b.counts[b.fleet[i]]++;
    b.vx[i]=b.vy[i]=b.vz[i]=0;
    b.hp[i]=b.hpMax[i]=1e8;
  }
}

test('each of the 27 collision cell offsets is sampled exactly once when within reach',()=>{
  const b=S.createBattle({seed:23,perFleet:1});
  // Only ship 3 runs avoidance on ticks 1, 5, ... . Its sole neighbour
  // occupies one known cell, so the check counter measures visits to it.
  const ship=3,neighbour=2;
  retainShips(b,[ship,neighbour]);
  for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
    for(const [coord,delta] of [[b.x,dx],[b.y,dy],[b.z,dz]]){
      coord[ship]=delta<0?1:delta>0?511:256;
      coord[neighbour]=coord[ship]+2*delta;
    }
    for(let n=0;n<104;n++){
      b.step(.000001);
      if(n%4===0)assert.equal(b.stats.collisionChecks,1,`offset (${dx},${dy},${dz}), tick ${b.stats.steps}`);
    }
  }
});

test('a packed local cell leaves collision checks for a touching ship across its boundary',()=>{
  const b=S.createBattle({seed:29,perFleet:2}),ship=3,neighbour=2;
  for(let i=0;i<b.count;i++){
    b.x[i]=b.y[i]=b.z[i]=256;
    b.vx[i]=b.vy[i]=b.vz[i]=0;
  }
  b.x[ship]=.05;
  b.x[neighbour]=-.05;
  b.step();
  const engineTravel=(b.vx[ship]-b.vx[neighbour])*S.STEP;
  assert.ok(b.x[ship]-b.x[neighbour]-engineTravel>.2);
  assert.ok(b.stats.collisionChecks<=Math.ceil(b.count/4)*S.COLLISION_LIMIT);
});

test('contact yields more on the fighter while preserving the pair centre of mass',()=>{
  const b=S.createBattle({seed:37,perFleet:24}),fighter=3,capital=46;
  retainShips(b,[fighter,capital]);
  for(const i of [fighter,capital])b.x[i]=b.y[i]=b.z[i]=0;
  b.step();
  // Remove the ordinary engine integration to isolate the paired offsets.
  const offset=i=>[b.x[i]-b.vx[i]*S.STEP,b.y[i]-b.vy[i]*S.STEP,b.z[i]-b.vz[i]*S.STEP];
  const fighterOffset=offset(fighter),capitalOffset=offset(capital);
  assert.ok(Math.hypot(...fighterOffset)>.1);
  assert.ok(Math.hypot(...capitalOffset)<.01*Math.hypot(...fighterOffset));
  const fighterMass=b.length[fighter]**3,capitalMass=b.length[capital]**3;
  for(let axis=0;axis<3;axis++){
    const drift=(fighterMass*fighterOffset[axis]+capitalMass*capitalOffset[axis])/(fighterMass+capitalMass);
    assert.ok(Math.abs(drift)<1e-6);
  }
});

test('overlapping ships in dense seeded combat separate without repeated rebounds',()=>{
  for(const seed of [81,123]){
    const b=S.createBattle({seed,perFleet:24});
    const ids=Array.from({length:b.fleetCount},(_,f)=>f*b.perFleet+[1,18,23][f%3]);
    retainShips(b,ids);
    for(const [index,i] of ids.entries()){
      // Place three hull classes on both sides of a grid corner. Six ships
      // begin at exactly the same point, with the others within 14 units.
      const initialX=b.x[i],initialY=b.y[i],initialZ=b.z[i];
      b.x[i]=index%4?Math.sin(initialY)*8:0;
      b.y[i]=index%4?Math.sin(initialZ)*8:0;
      b.z[i]=index%4?Math.sin(initialX)*8:0;
    }
    const pairs=ids.flatMap((i,index)=>ids.slice(0,index).map(j=>({
      i,j,radius:.17*(b.length[i]+b.length[j]),overlapTime:0,clear:false,everClear:false,reentries:0,
    })));
    let initialOverlaps=0;
    for(let frame=0;frame<=400;frame++){
      for(const p of pairs){
        const {i,j}=p;
        const distance=Math.hypot(b.x[i]-b.x[j],b.y[i]-b.y[j],b.z[i]-b.z[j]);
        // Any hull intersection starts the clock. Require clear space before
        // a return to contact can count as a separate encounter.
        if(distance<p.radius){
          if(frame===0)initialOverlaps++;
          p.overlapTime+=S.STEP;
          if(p.clear){p.reentries++;p.clear=false;}
          assert.ok(p.overlapTime<=3.5,`ships ${i},${j} stuck for ${p.overlapTime}s (seed ${seed})`);
        }else{
          p.overlapTime=0;
          if(distance>1.2*p.radius){p.everClear=true;p.clear=true;}
        }
      }
      b.step();
      b.drainEvents();
    }
    assert.ok(initialOverlaps>200);
    assert.ok(b.stats.shotsTotal>0);
    assert.ok(pairs.every(p=>p.everClear),'every pair should reach full separation');
    assert.ok(pairs.every(p=>p.reentries<=1),'a close pass should not trigger repeated collision rebounds');
  }
});
test('sparse formations use bounded faction fallback and still select individual enemies',()=>{
  const b=S.createBattle({seed:81,perFleet:1});let fallbackChecks=0;
  for(let i=0;i<b.count;i++){b.x[i]=-6600+(i%6)*2400;b.y[i]=0;b.z[i]=-6000+Math.floor(i/6)*2400;}
  for(let n=0;n<16;n++){
    b.step();fallbackChecks+=b.stats.factionChecks;
    assert.ok(b.stats.targetChecks<=b.stats.targetDecisions*S.TARGET_LIMIT);
    assert.ok(b.stats.factionChecks<=b.stats.targetDecisions*22);
    assert.ok(b.stats.collisionChecks<=Math.ceil(b.count/4)*S.COLLISION_LIMIT);
  }
  assert.ok(fallbackChecks>0);
  for(let i=0;i<b.count;i++)assert.ok(b.target[i]>=0&&b.fleet[b.target[i]]!==b.fleet[i]);
});
test('linear acceleration remains finite and turning does not replace velocity',()=>{
  const b=S.createBattle({seed:13,perFleet:24}),before=new Float32Array(b.count*3);
  for(let i=0;i<b.count;i++){before[i*3]=b.vx[i];before[i*3+1]=b.vy[i];before[i*3+2]=b.vz[i];}
  b.step();for(let i=0;i<b.count;i++){
    const delta=Math.hypot(b.vx[i]-before[i*3],b.vy[i]-before[i*3+1],b.vz[i]-before[i*3+2]);
    assert.ok(delta<=[92,25,6.5][b.kind[i]]*.05+.0001);
    assert.ok(Math.abs(b.roll[i])<.08);
  }
});
test('main thrust spools up and side jets cannot redirect a sideways hull at full engine power',()=>{
  const b=S.createBattle({seed:13,perFleet:24});
  for(const i of [0,16,22]){
    b.x[i]=4300;b.y[i]=0;b.z[i]=0;b.vx[i]=b.vy[i]=b.vz[i]=0;b.yaw[i]=Math.PI/2;b.pitch[i]=0;b.target[i]=-1;
  }
  b.step();
  for(const i of [0,16,22]){
    const cp=Math.cos(b.pitch[i]),fx=Math.cos(b.yaw[i])*cp,fy=Math.sin(b.pitch[i]),fz=Math.sin(b.yaw[i])*cp;
    const forward=b.vx[i]*fx+b.vy[i]*fy+b.vz[i]*fz;
    const lateral=Math.hypot(b.vx[i]-fx*forward,b.vy[i]-fy*forward,b.vz[i]-fz*forward);
    assert.ok(lateral<=[92,25,6.5][b.kind[i]]*[.32,.24,.18][b.kind[i]]*.05+.0001);
    assert.ok(Math.abs(b.yaw[i]-Math.PI/2)<.02);
  }
  const a=S.createBattle({seed:13,perFleet:24});
  a.vx[0]=a.vy[0]=a.vz[0]=0;a.x[0]=4300;a.y[0]=a.z[0]=0;a.yaw[0]=Math.PI;a.target[0]=-1;
  a.step();const firstSpeed=Math.hypot(a.vx[0],a.vy[0],a.vz[0]);
  assert.ok(a.throttle[0]>0&&a.throttle[0]<.25);assert.ok(firstSpeed<92*.05*.4);
  a.step();const nextSpeed=Math.hypot(a.vx[0],a.vy[0],a.vz[0]);
  assert.ok(nextSpeed-firstSpeed>firstSpeed,'main engine acceleration must rise as throttle spools');
});
test('snapshot is a fixed-size reusable representation of all ships and rejects wrong buffers',()=>{
  const b=S.createBattle(),out=new Float32Array(13800*16);assert.equal(b.writeSnapshot(out),out);
  assert.equal(out.byteLength,883200);assert.equal(out[8],0);assert.equal(out[600*16+8],1);assert.equal(out[10],1);
  assert.throws(()=>b.writeSnapshot(new Float32Array(2)));assert.throws(()=>b.step(0));assert.throws(()=>b.step(.2));
});

function workerHarness(){
  const sent=[];let interval;
  const context=vm.createContext({ArmadaTotalWarSim:S,ArrayBuffer,Float32Array,console,performance:{now:()=>0},importScripts(){},setInterval(fn){interval=fn;},postMessage(data){sent.push(data);}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../../armada-total-war-worker.js'),'utf8'),context);
  return {sent,send:data=>context.onmessage({data}),tick:()=>interval()};
}
test('worker bounds transferable snapshots, stops during pause and has no hidden-time catch-up',()=>{
  const w=workerHarness();w.send({type:'init',seed:7,perFleet:24});
  assert.equal(w.sent.filter(x=>x.type==='snapshot').length,1);
  for(let i=0;i<20;i++)w.tick();assert.equal(w.sent.filter(x=>x.type==='snapshot').length,1);
  let first=w.sent.find(x=>x.type==='snapshot');w.send({type:'pause'});w.send({type:'recycle',generation:first.generation,buffer:first.buffer});
  for(let i=0;i<100;i++)w.tick();assert.equal(w.sent.filter(x=>x.type==='snapshot').length,1,'paused recycle must not start a snapshot ping-pong');
  w.send({type:'resume'});w.tick();const second=w.sent.at(-1);assert.equal(second.type,'snapshot');assert.ok(Math.abs(second.time-1.05)<1e-9);
});
test('reset waits for the outstanding lease and stale recycled messages cannot unlock another snapshot',()=>{
  const w=workerHarness();w.send({type:'init',seed:7,perFleet:24});const old=w.sent.at(-1);
  w.send({type:'reset',seed:8,perFleet:24,paused:true});assert.equal(w.sent.at(-1).type,'ready');
  w.send({type:'recycle',generation:old.generation,buffer:old.buffer});const fresh=w.sent.at(-1);assert.equal(fresh.type,'snapshot');assert.equal(fresh.generation,old.generation+1);assert.equal(fresh.time,0);
  const n=w.sent.length;w.send({type:'recycle',generation:old.generation,buffer:old.buffer});w.tick();assert.equal(w.sent.length,n);
  w.send({type:'recycle',generation:fresh.generation,buffer:fresh.buffer});assert.equal(w.sent.length,n);
});
