const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {loadBattle}=require('./headless-battle.cjs');
const html=fs.readFileSync(path.join(__dirname,'../../armada-war-tribute-new.html'),'utf8');
function destroyer(){
  const b=loadBattle({modules:true,width:390,height:844});
  b.start(5,6,42,14);
  // Use the actual worker mesh and fire-control tree, not the harness boxes.
  const prefix=html.slice(html.indexOf('\n<script>\n')+10,html.indexOf('//__ARMADA_WORKER_CUT__'));
  const worker=vm.createContext({console,postMessage:d=>{b.context.record=d.out[0];}});
  vm.runInContext(prefix+b.run('fractureMesh.toString()+WORKER_MAIN'),worker);
  vm.runInContext("onmessage({data:{kind:'batch',genId:1,jobs:[{id:1,f:5,seed:42,hulls:10}]}})",worker);
  b.run(`
    endIntro();warT0=0;battleTime=10;
    var cap=ships[1],attacker=ships.find(s=>s.side!==cap.side),beats=[];
    function warBeat(...args){beats.push(args);}
    fitForgedHull(cap,record);
    Object.assign(cap,{arr:true,grace:false,delay:0,x:100,y:-70,z:0,yaw:.76,pitch:.25,roll:-.4,bodyQ:null,vx:8,vy:4,vz:-7});
    var L=cap.slen,oldVAO=cap.vao,oldGun=shipBarrels(cap),oldSpeed=cap.spd,local=p=>gunWorld(cap,p,10,true);
    function strike(sign){
      cap.hp=.50*cap.hpMax;
      cap.lastImpact={at:10,local:[sign*L*.46,0,0]};
      wound(cap,.05,attacker,10);
    }
  `);
  return b;
}
test('a real bow departs in the banked hull frame, with no ghost collider or duplicate death pieces',()=>{
  const b=destroyer();
  b.run(`
    var p=[.4*L,0,0],a=local([p[0],-L,0]),b=local([p[0],L,0]);
    var probe={o:{},axes:hullAxes(cap,xPose(cap,10)),e:[2,2,2]};
    [probe.o.x,probe.o.y,probe.o.z]=local(p);
    var before=weaponSegmentHit(a,b,cap,10)!=null&&!!trafficContact(trafficBox(cap,10),probe);
    strike(1);var w=debrisQueue.find(w=>w.severed),q=cap.sever;
  `);
  assert.ok(b.run("before&&q.end==='bow'&&!cap.dead&&cap.vao!==oldVAO&&w.e.includes(3)"));
  assert.ok(b.run('!trafficContact(trafficBox(cap,10),probe)&&weaponSegmentHit(a,b,cap,10)===null'));
  assert.ok(b.run('Math.abs(weaponSegmentHit(local([L,0,0]),local([0,0,0]),cap,10)-(1-q.x/L))<.00001'));
  assert.ok(b.run('cap.hullMesh.v.every((x,j)=>j%3||x<=q.x+.001)&&w.v.every((x,j)=>j%3||x+w.paintOffset[0]>=q.x-.001)'));
  assert.ok(b.run('V.len(V.sub(local(q.lip),gunWorld({...w,debris:w},w.breach,10,true)))<.001'));
  assert.ok(b.run("beats.length===1&&beats[0][0]==='sever'&&beats[0][2]===attacker&&V.len(V.sub(beats[0][4],local(q.center)))<.001"));
  b.run('wound(cap,.05,attacker,10.1);stepBattleWrecks(11.5,1.5);cap.destroyMode="catastrophic";kill(cap,11.6,attacker)');
  assert.ok(b.run('w.ang!==0&&beats.length===1&&debrisQueue.some(f=>f.rupture)&&debrisQueue.every(f=>f.v.every((x,j)=>j%3||x+f.paintOffset[0]<=q.x+.001))'));
});
test('a cut retires exposed bow stations while the same stern stations still intercept rounds',()=>{
  const b=destroyer();
  b.run(`
    // Keep the references a flight would hold through the cut. Sweep in
    // from outside the hull so a hit must be on the protruding station.
    var sites=cap.stations.slice(),bow=sites.find(q=>q.m[0]>.4*L),stern=sites.find(q=>q.m[0]<-.4*L);
    function sweep(site){
      const start=V.add(site.m,V.mul(V.norm(site.m),3*site.radius));
      return weaponSegmentHit(local(start),local(site.m),cap,10);
    }
    var bowHit=sweep(bow),sternHit=sweep(stern),sternHP=stern.hp;
    strike(1);
    var removed=sites.filter(q=>q.m[0]>cap.sever.x),kept=sites.filter(q=>q.m[0]<=cap.sever.x);
  `);
  assert.ok(b.run('Math.abs(bowHit-2/3)<1e-6&&Math.abs(sternHit-2/3)<1e-6'));
  assert.ok(b.run('removed.includes(bow)&&removed.every(q=>q.detached&&q.hp===0&&!cap.stations.includes(q))'));
  assert.equal(b.run('sweep(bow)'),null);
  assert.ok(b.run('kept.includes(stern)&&kept.length===cap.stations.length&&kept.every(q=>cap.stations.includes(q)&&q.hp>0&&!q.detached)'));
  assert.ok(b.run('Math.abs(sweep(stern)-sternHit)<1e-6&&stern.hp===sternHP'));
  b.run('damageStation(cap,local(stern.m),sternHP,10.1)');
  assert.ok(b.run('cap.lostMounts.has(stern.key)&&sweep(stern)===null'));
});
test('surviving batteries fire, separated mounts stop and previously fired rounds continue',()=>{
  const b=destroyer();
  b.run(`
    var lost=[.4*L,0,0],pending={from:cap.id,muz:lost,pending:true},sent={from:cap.id,muz:lost};
    tracers=[pending,sent];cap.guns.push(lost);cap.turrets.push({lx:lost[0],ly:0,lz:0});
    strike(1);
    Object.assign(attacker,{grace:false,dead:false,arr:true});
    [attacker.x,attacker.y,attacker.z]=local([0,700,350]);
    cap.batScan=20;cap.batFoes=[attacker];
    for(let i=0;i<20;i++)batteryFire(cap,10+i*.1,.1);
  `);
  assert.ok(b.run('pending.dead&&!sent.dead&&cap.turrets.length&&cap.turrets.every(g=>g.lx<=cap.sever.x)'));
  assert.ok(b.run('shipBarrels(cap).every(g=>g[0]<=cap.sever.x)&&cap.mountSites.every(g=>g[0]<=cap.sever.x)'));
  assert.ok(b.run('tracers.some(t=>t.battery)&&tracers.filter(t=>t.battery).every(t=>weaponLocal(cap,[t.x,t.y,t.z],10)[0]<=cap.sever.x+.001)'));
});
test('stern separation transfers the hot bell, respects queue limits and restores pre-cut replay geometry',()=>{
  const b=destroyer();
  b.run(`
    debrisQueue=Array.from({length:64},()=>({}));strike(-1);var refused=!cap.sever&&debrisQueue.length===64;debrisQueue=[];
    bc.ring.record(9.5,ships,s=>true,[]);bc.ring.record(9.8,ships,s=>true,[]);
    strike(-1);var torn=cap.vao,w=debrisQueue[0];stepBattleWrecks(10.5,.5);
  `);
  assert.ok(b.run("refused&&cap.sever.end==='stern'&&!cap.exhaust.length&&cap.spd<oldSpeed*.4&&w.collapse.port&&looseDrive(w,.5)>0"));
  b.run('replayState={t:9.7};replayApply();var before=cap.vao===oldVAO&&cap.exhaust.length&&w.gone;replayRestore();replayState=null');
  assert.ok(b.run('before&&cap.vao===torn&&!cap.exhaust.length&&!w.gone'));
});
