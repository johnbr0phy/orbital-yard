const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function scene(){
  const b=loadBattle({modules:true});b.start(5,6,42,24);
  b.run(`endIntro();warT0=0;battleTime=7;
    for(const s of ships)Object.assign(s,{arr:true,grace:false,delay:0,x:40000+3000*s.id,y:0,z:0});
    var cap=ships.find(s=>s.slen>400&&((s.seed^warSeed)>>>0)%5===0),gun=ships.find(s=>s.side!==cap.side);
    Object.assign(cap,{x:0,y:0,z:0,vx:21,vy:8,vz:-31,hp:1,yaw:.23,bodyQ:null});
    var calls=[],cinemaEvent=(s,t,k,d)=>calls.push([s.id,t,k,d]);
    surfaceBattery=null;worldBodies=[{kind:5,role:'sun',center:[0,-10000,0],radius:7600},
      {role:'home',sys:starSystem.site,center:[180000,30000,-50000],radius:75000}];
    var snap=0,advance=t=>{while(battleTime<t-1e-7){
      const w=wrecks.find(w=>w.reentry),p=w&&[w.x,w.y,w.z],dt=Math.min(1/30,t-battleTime);
      battleTime+=dt;stepBattleWrecks(battleTime,dt);
      if(w&&!w.gone)snap=Math.max(snap,Math.hypot(w.x-p[0]-dt*w.vx,w.y-p[1]-dt*w.vy,w.z-p[2]-dt*w.vz));
    }};
  `);
  return b;
}

test('a crippled capital falls only after a tow is lost, then heats and fans out toward the local world',()=>{
  const b=scene();
  b.run(`wound(cap,20,gun,7);var w=wrecks.find(w=>w.src===cap.id);
    tows=[{wreck:w.uid,done:false}];advance(13);`);
  assert.ok(b.run('cap.disabled&&!w.reentry&&w.vao&&!w.shatter'));
  b.run('tows[0].done=true;advance(13.1);var q=w.reentry;');
  assert.ok(b.run('q&&V.dot(q.down,V.norm(V.sub(worldBodies[1].center,q.origin)))>.999999'));
  assert.ok(b.run('calls.length===1&&calls[0][0]===cap.id&&calls[0][2]==="reentry"'));
  assert.ok(b.run('reentryHeat(0)===0&&reentryHeat(2)<reentryHeat(4)&&q.shards.length<=96'));
  b.run('advance(q.start+3);var pose=reentryView(cap,battleTime);[cam.ex,cam.ey,cam.ez]=pose.eye;');
  assert.ok(b.run('V.dot(q.down,V.sub([w.x,w.y,w.z],q.origin))>500&&pose.eye.every(Number.isFinite)'));
  assert.ok(b.run('debrisHit(q.origin,fallPoint(q,5),w,battleTime)===null'));
  assert.ok(b.run(`(()=>{
    const out=new Float32Array(96),a=q.shards[1],old=q.shards;
    q.shards=Array(96).fill({...a,t:10});meteorTrails(w,battleTime,out,0,Array(6).fill([0,0,0,1]),.001);
    q.shards=old;
    const head=[0,1,2].map(i=>(out[16+i]+out[24+i])*.5);
    return V.len(V.sub(head,gunWorld({...w,debris:w},a.local,battleTime,true)))<.001;
  })()`));
  b.run('advance(q.start+5.6);var drawCount=meteorTrails(w,battleTime,trailVertices,0,Array(6).fill([0,0,0,1]),.001);');
  assert.ok(b.run('q.broken&&drawCount>1000&&drawCount<=96*96&&trailVertices.subarray(0,drawCount).every(Number.isFinite)'));
  assert.ok(b.run('meteorTrails(w,q.start+9,trailVertices,0,Array(6).fill([0,0,0,1]),.001)===0'));
  b.run('bc.reel.offer({ids:[cap.id],meta:{score:99}});advance(q.start+26);retireMeshes(battleTime,false);');
  assert.ok(b.run('w.gone&&!wrecks.includes(w)&&cap.replayMesh?.vao===w.vao&&cap.replayMesh.pins===1'));
  b.run('cap.replayMesh.pins=0;retireMeshes(battleTime,false)');
  assert.ok(b.run('!cap.replayMesh'));
});

test('severe overkill keeps the initial rupture and replay reconstructs a falling section without changing live motion',()=>{
  const b=scene();
  b.run(`wound(cap,cap.hpMax*100,gun,7);advance(19);
    var w=wrecks.find(w=>w.reentry),q=w.reentry;
    var state=()=>JSON.stringify([w.x,w.y,w.z,w.vx,w.vy,w.vz,w.ang,w.gone]),before=state();
    replayState={t:q.start+2};replayApply();`);
  assert.ok(b.run('cap.destruction==="catastrophic"&&w.breach&&q.broken&&!w.gone'));
  assert.ok(b.run('V.len(V.sub([w.x,w.y,w.z],fallPoint(q,2)))<.001'));
  b.run('replayRestore();replayState=null;');
  assert.ok(b.run('state()===before&&snap<1e-6'));
  b.run('disposeShips();');
  assert.ok(b.run('!wrecks.length&&!nextFall&&!nextFallShot'));
});
