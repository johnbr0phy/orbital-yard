const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function breakup(){
  const b=loadBattle({modules:true,width:390,height:844});
  b.run(`
    var vessel=buildImperialMega(42,10),mesh=shipMeshQ(vessel,.32),ports=enginePorts(vessel,5);
    var source=[{v:mesh.t,i:Uint32Array.from({length:mesh.t.length/3},(_,i)=>i),ox:0,oy:0,oz:0}];
    var parts=fractureMesh(source,32,ports);
    lineBreaks(parts);
    var cap={id:15,seed:73,race:5,slen:vessel.meta.length,x:75,y:65,z:500,yaw:.64,dax:[1,0,0],dang:.4,
      dvx:21,dvy:3,dvz:-17,fragReady:true,fragData:parts,destruction:'catastrophic'};
    bc.ring={};debrisQueue=[];wrecks=[];battleTime=10;warT0=0;
    spawnBreakup(cap,10);
    var engines=debrisQueue.filter(w=>w.collapse.port),roots=debrisQueue.filter(w=>w.collapse.major);
    function advance(w,t){const dt=t-(w.integratedAt??w.t0);integrateDebris(w,dt);w.integratedAt=t;}
  `);
  return b;
}

test('the worker cuts real engine rooms from the stern within the current mesh and upload budgets',()=>{
  const b=breakup();
  assert.ok(b.run('roots.length===4&&engines.length>0&&engines.length<=2&&debrisQueue.length===32'));
  assert.ok(b.run('parts.reduce((n,f)=>n+f.i.length/3,0)<=8192'));
  assert.ok(b.run(`engines.every(w=>w.i.length>=9&&ports.some(p=>
    V.len(V.sub(p,V.add(w.paintOffset,w.collapse.port)))<1e-5&&p[3]===w.collapse.port[3]))`));
  assert.ok(b.run('!fractureMesh(source,32,[]).some(f=>f.port)'));
  assert.ok(b.run('roots.some(w=>V.len(V.sub(w.deck,w.breach))>cap.slen*.1)'));
  b.run('uploadDebris(10.1)');
  assert.equal(b.run('wrecks.length'),4);
});

test('opposed folds, staggered releases and powered drift agree for queued and continuously integrated wrecks',()=>{
  const b=breakup();
  const result=b.run(`(()=>{
    const incoming=debrisQueue.map(w=>({...w}));
    for(const w of incoming)advance(w,10.4);
    const angles=incoming.filter(w=>w.collapse.major).map(w=>w.ang);
    let error=0;
    for(let j=0;j<incoming.length;j++){
      const w=incoming[j],late={...debrisQueue[j]};
      for(let i=13;i<=120;i++)advance(w,10+i/30);
      advance(late,14);
      for(const k of ['x','y','z','vx','vy','vz','ang','spin'])error=Math.max(error,Math.abs(w[k]-late[k]));
    }
    const engine=engines[0],q=engine.collapse;
    return {error,fold:Math.min(...angles)<-.05&&Math.max(...angles)>.05,
      releases:new Set(roots.map(w=>w.collapse.release)).size,
      on:looseDrive(engine,q.release+1),off:looseDrive(engine,q.cutoff)};
  })()`);
  assert.ok(result.fold&&result.releases===4&&result.on>.2&&result.off===0);
  assert.ok(result.error<1e-8,`queued pose error ${result.error}`);
});

test('the replay samples the rotating nozzle during the burn and the deck front reaches its torn lip',()=>{
  const b=breakup();
  b.run(`for(let i=1;i<=33;i++)stepBattleWrecks(10+i/30,1/30);
    var engine=engines[0],mouth=gunWorld({...engine,debris:engine},engine.collapse.port,11.1,true);
    for(let i=34;i<=125;i++)stepBattleWrecks(10+i/30,1/30);
    var replay={...engine};replayEntry(replay,entryHistory.get(engine),11.1);
    var sampled=gunWorld({...replay,debris:replay},replay.collapse.port,11.1,true);`);
  assert.ok(b.run('V.len(V.sub(mouth,sampled))<.001'));
  assert.ok(b.run('roots.every(w=>V.len(V.sub(deckFront(w,w.collapse.blast),w.breach))<1e-7)'));
  assert.ok(b.run('debrisQueue.length===0&&wrecks.length===32&&wrecks.every(w=>!w.rupture)'));
});
