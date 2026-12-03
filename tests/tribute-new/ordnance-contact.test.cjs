const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function scene(renderer='native'){
 const b=loadBattle({renderer});
 b.run(`battleTime=4;warT0=0;intro=null;winner=null;counts=[3,3];
  ships=[];beams=[];tracers=[];plasmas=[];missiles=[];flashes=[];wrecks=[];debrisQueue=[];
  ionNext=[Infinity,Infinity];squads=[];
  function craft(id,side,x){return {id,side,x,y:0,z:0,race:side?6:5,seed:421+id,yaw:0,v:0,vx:0,vy:0,vz:0,
   spd:0,spdMax:0,turn:.1,slen:20,exL:10,exY:3,exZ:5,rad:8,hulls:0,hp:100,hpMax:100,
   vao:{},arr:true,grace:false,delay:-1,shed:0,dead:false,squad:-1,meta:{klass:side?'X-WING':'TIE FIGHTER'},
   guns:[[10,0,0]],turrets:[],lances:[],damagePods:[],cool:10000,secondaryAt:10000,artilleryAt:10000,
   batScan:10000,batFoes:[],stn:[x,0,0]};}
  var gun=craft(0,0,0),target=craft(1,1,350);ships=[gun,target];
  battleAI.reset(42);battleAI.equip(gun);battleAI.equip(target);battleAI.index(ships,4,[],[]);battleAI.scan(gun,4);
  for(const s of ships)s.hp=s.hpMax=100;
  foeCache[0]=[gun];foeCache[1]=[target];`);
 return b;
}

for(const renderer of ['native','three']){
 test(`${renderer}: a short physical bolt damages only on contact and leaves its last segment at the hull`,()=>{
  const b=scene(renderer);
  assert.equal(b.run('fireBeam(gun,target,4,0,0,0,1,false)'),true);
  assert.equal(b.run('target.hp'),100);
  assert.ok(b.run('tracers[0].boltLength<gun.slen&&tracers[0].vx>1400'));
  b.run('gun.abandoned=target.abandoned=true;simStep(4.1,.1);');
  assert.equal(b.run('target.hp'),100,'the visible projectile has not reached the target');
  b.run('simStep(4.2,.1);');
  assert.ok(b.run('target.hp<100&&tracers.length===0'));
  const result=b.run(`(()=>{const b=beams.find(b=>b.spent),f=flashes.find(f=>f.c===16);return {tip:b.b[0],mark:f.x,length:V.len(V.sub(b.b,b.a)),life:b.life,quiet:b.quiet};})()`);
  assert.ok(result.tip>339&&result.tip<341);
  assert.equal(result.mark,result.tip,'the impact and bolt terminate at the same contact');
  assert.ok(result.length<20&&result.life<=.05&&result.quiet);
 });

 test(`${renderer}: a drifting gun conserves launch momentum and aims in its moving frame`,()=>{
  const b=scene(renderer);
  b.run('gun.vx=target.vx=60;gun.vy=target.vy=20;gun.vz=target.vz=-110;');
  assert.ok(b.run('fireBeam(gun,target,4,0,0,0,1,false)'));
  const r=b.run('({vx:tracers[0].vx,vy:tracers[0].vy,vz:tracers[0].vz,speed:weaponProfile(gun).speed})');
  assert.equal(r.vx-r.speed,60);assert.equal(r.vy,20);assert.equal(r.vz,-110);
  assert.equal(b.run('target.hp'),100);
 });

 test(`${renderer}: per-frame turret tracking and firing agree while both hulls drift sideways`,()=>{
  const b=scene(renderer);
  const result=b.run(`(()=>{
   Object.assign(gun,{race:9,slen:250,exL:125,exY:25,exZ:45,hulls:10,guns:[[125,0,0]],
    meta:{klass:'CRUISER'},weaponHardware:null,weaponTracks:new Map(),vx:0,vy:0,vz:200});
   target.x=700;target.vx=target.vy=0;target.vz=200;
   weaponSolution(gun,target,4);let ready=0;
   for(let i=0;i<180;i++){
    const now=4+i/30;gun.z=target.z=i*200/30;
    battleAI.index(ships,now,[],[]);battleAI.scan(gun,now);
    trackBarrels(now);const solution=weaponSolution(gun,target,now);
    if(i>=90&&solution)ready++;
   }
   const fired=fireBeam(gun,target,4+179/30,0,0,0,1,false),tr=tracers[0];
   return {ready,fired,vz:tr?.vz,vx:tr?.vx,speed:weaponProfile(gun).speed};})()`);
  assert.equal(result.ready,90,'tracking must not consume the traverse step aiming at a different lead point');
  assert.equal(result.fired,true);
  assert.ok(Math.abs(result.vz-200)<1e-8&&Math.abs(result.vx-result.speed)<1e-8,
   'shared sideways drift requires no extra lateral lead in the barrel frame');
 });

 test(`${renderer}: plasma and missiles cannot travel before their scheduled launch`,()=>{
  const b=scene(renderer);
  b.run(`gun.abandoned=target.abandoned=true;target.x=2000;
   plasmas=[{x:100,y:0,z:0,vx:250,vy:0,vz:0,t0:4.08,life:6,side:0,race:1,from:0,ph:0}];
   missiles=[{x:100,y:0,z:0,vx:250,vy:0,vz:0,spd:250,t0:4.08,life:6,side:0,race:6,from:0,tgt:1,trackRange:3000}];
   simStep(4.1,.1);`);
  assert.ok(Math.abs(b.run('plasmas[0].x')-105)<1e-8);
  assert.ok(Math.abs(b.run('missiles[0].x')-105)<1e-8);
  assert.equal(b.run('target.hp'),100);
 });

 test(`${renderer}: a delayed salvo leaves the current mount after the shooter has moved`,()=>{
  const b=scene(renderer);
  b.run(`gun.abandoned=target.abandoned=true;target.x=2000;gun.x=100;
   tracers=[{x:10,y:0,z:0,vx:1650,vy:0,vz:0,t0:4.07,life:4,side:0,race:5,from:0,
    pending:true,muz:[10,0,0],launchSpeed:1650,energy:true,width:.3,col:[1,0,0],damage:1}];simStep(4.1,.1);`);
  assert.ok(b.run('tracers[0].x>100&&V.len(V.sub([tracers[0].x,tracers[0].y,tracers[0].z],weaponMuzzle(gun,[10,0,0],4.1)))<1e-9'));
  assert.equal(b.run('tracers[0].pending'),false);
  assert.equal(b.run('tracers[0].t0'),4.1);
 });

 test(`${renderer}: impact sparks eject away from a struck panel and heat stays on the moving hull`,()=>{
  const b=scene(renderer);
  const result=b.run(`(()=>{target.vx=80;target.vy=12;target.vz=-30;
   impactFlourish(target,[340,0,0],4,[1650,0,0],true);
   const f=flashes.find(f=>f.c===16),n=target.lastImpact.normal,velocity=trafficVelocity(target);
   const outward=beams.filter(b=>b.impact).every(b=>V.dot(V.sub(V.mul(V.sub(b.b,b.a),1/b.life),velocity),n)>0);
   target.x+=100;target.yaw=.8;const actual=flashPosition(f,4.2),expected=gunWorld(target,f.local,4.2,true);
   return {outward,count:beams.length,error:V.len(V.sub(actual,expected)),moved:V.len(V.sub(actual,[f.x,f.y,f.z]))};})()`);
  assert.ok(result.outward&&result.count<=7);assert.ok(result.error<1e-10&&result.moved>50);
 });

 test(`${renderer}: attached heat follows the current corpse position and captured death rotation exactly once`,()=>{
  const b=scene(renderer);
  const result=b.run(`(()=>{
   target.x=200;target.y=10;target.z=-15;target.yaw=.6;
   target.bodyQ=ArmadaBattleAI.Attitude.fromAngles(target.yaw,.35,-.4);
   target.vx=100;target.vy=-20;target.vz=30;
   const point=gunWorld(target,[8,2,-1],4,true);impactFlourish(target,point,4,[1650,0,0]);
   const mark=flashes.find(f=>f.c===16);kill(target,4);target.corpseSpin=.8;
   // The renderer has already moved this corpse for half a second.
   target.x+=target.dvx*.5;target.y+=target.dvy*.5;target.z+=target.dvz*.5;
   // A stale live attitude must not override the captured corpse rotation.
   target.bodyQ=ArmadaBattleAI.Attitude.fromAngles(-1.2,.7,1.1);
   const a=target.dax,angle=target.dang+.5*target.corpseSpin,c=Math.cos(angle),sn=Math.sin(angle),p=mark.local;
   const dot=a[0]*p[0]+a[1]*p[1]+a[2]*p[2],cross=[a[1]*p[2]-a[2]*p[1],a[2]*p[0]-a[0]*p[2],a[0]*p[1]-a[1]*p[0]];
   const rotated=p.map((v,i)=>v*c+cross[i]*sn+a[i]*dot*(1-c)),cy=Math.cos(target.yaw),sy=Math.sin(target.yaw);
   const expected=[target.x+cy*rotated[0]-sy*rotated[2],target.y+rotated[1],target.z+sy*rotated[0]+cy*rotated[2]];
   const actual=flashPosition(mark,4.5),live=gunWorld(target,mark.local,4.5,true);
   return {error:V.len(V.sub(actual,expected)),liveError:V.len(V.sub(actual,live)),centerX:target.x,
    positionUnchanged:target.x===250&&target.y===0&&target.z===0};})()`);
  assert.ok(result.error<1e-9,'impact heat must use the displayed corpse transform without adding another 50 m of drift');
  assert.ok(result.liveError>1,'the captured death pose must replace the stale live quaternion');
  assert.equal(result.centerX,250);assert.equal(result.positionUnchanged,true);
 });

 test(`${renderer}: new hull damage stages vent once at the damaged panel`,()=>{
  const b=scene(renderer);
  b.run('target.lastImpact={local:[-10,0,0],normal:[-1,0,0],at:4};target.hp=65;updateHullDamage(target,4);');
  assert.equal(b.run('flashes.length'),2);
  assert.ok(b.run('flashes.every(f=>f.hull===target.id&&f.local[0]===-10)'));
  b.run('updateHullDamage(target,4.1)');assert.equal(b.run('flashes.length'),2);
  b.run('target.hp=30;updateHullDamage(target,4.2)');assert.equal(b.run('flashes.length'),4);
 });

 test(`${renderer}: four detonation patterns retain staggered faction blasts and fixed budgets`,()=>{
  const b=scene(renderer);
  const result=JSON.parse(b.run(`JSON.stringify((()=>{const random=Math.random;Math.random=()=>.5;
   target.slen=600;target.exL=300;target.exY=35;target.exZ=60;target.race=10;target.dvx=90;target.dvy=12;target.dvz=-25;
   const patterns=[];for(let k=0;k<4;k++){target.seed=k*128;flashes=[];beams=[];deathFlourish(target,4);
    patterns.push({pattern:target.rupturePattern,shape:flashes.filter(f=>f.t0>4.4).map(f=>[f.x,f.y,f.z,f.t0]),attack:flashes.some(f=>f.c===17&&effectLife(f.c)<.1),late:flashes.some(f=>f.t0>7),faction:flashes.some(f=>f.c===11)});}
   for(let i=0;i<100;i++)deathFlourish(target,4);
   const bounded=flashes.length<=MAX_FLASHES&&beams.length<=2400;Math.random=random;return {patterns,bounded};})())`));
  assert.deepEqual(result.patterns.map(p=>p.pattern),[0,1,2,3]);
  assert.equal(new Set(result.patterns.map(p=>JSON.stringify(p.shape))).size,4);
  assert.ok(result.patterns.every(p=>p.attack&&p.late&&p.faction));assert.ok(result.bounded);
 });
}
