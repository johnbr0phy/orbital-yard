const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');const {loadBattle}=require('./headless-battle.cjs');const crew=require('../../armada-crew-new.js');
test('crew identities persist per seed and vary within every race',()=>{for(let r=0;r<18;r++){assert.deepEqual(crew.profile(42,r),crew.profile(42,r));assert.equal(new Set(Array.from({length:40},(_,s)=>JSON.stringify(crew.profile(s,r)))).size,40);}assert.equal(new Set(Array.from({length:18},(_,r)=>crew.profile(42,r).kind)).size,18);});
test('closing details keeps following; overview clears follow deliberately',()=>{const b=loadBattle();b.start(5,6,42,24);assert.ok(b.run(`(()=>{const s=ships.find(s=>s.vao);select(s.id);card(null);const ok=sel===s.id&&orb!==null;setWatchView('all');return ok&&sel===null&&Number.isFinite(cam.ey);})()`));});
test('helm input rotates the stationary hull without changing momentum, then returns to follow',()=>{
 const b=loadBattle();b.start(5,6,42,24);
 const r=b.run(`(()=>{
  const s=ships.find(s=>s.vao&&!s.hulls&&s.slen<60);s.arr=true;s.grace=false;select(s.id,false);setWatchView('fly');
  const right=battleAI.bodyDirection(s,[0,0,1]),up=battleAI.bodyDirection(s,[0,1,0]);
  const before=[s.x,s.y,s.z],course=s.yaw;keys.add('d');keys.add('arrowup');pilotStep(s,2,.2);
  const forward=battleAI.bodyDirection(s,[1,0,0]),turnedRight=V.dot(forward,right),pitchedUp=V.dot(forward,up);
  const controlled=pilotId===s.id,drift=V.len(V.sub([s.x,s.y,s.z],before)),speed=V.len(trafficVelocity(s)),courseChange=s.yaw-course;
  leaveHelm();return {turnedRight,pitchedUp,controlled,drift,speed,courseChange,following:pilotId===null&&sel===s.id&&orb.chase,inputCleared:keys.size===0};
 })()`);
 assert.ok(r.controlled&&r.turnedRight>.001&&r.pitchedUp>.001,'helm commands rotate the hull on its own axes');
 assert.equal(r.drift,0);assert.equal(r.speed,0);assert.equal(r.courseChange,0,'stationary course does not follow body attitude');
 assert.ok(r.following&&r.inputCleared,'autopilot restores follow mode and clears helm input');
});
test('all-ships view includes the whole fleet, top view looks down, and opening is optional',()=>{const b=loadBattle();b.start(5,6,42,24);assert.ok(b.run(`(()=>{setWatchView('top');return cam.pitch< -1.5&&beginIntro()===false&&[cam.ex,cam.ey,cam.ez].every(Number.isFinite);})()`));});
test('battle ticks keep a controlled ship under player input',()=>{
 const b=loadBattle();b.start(5,6,42,24);b.step(10);
 // The bow rotates independently of the velocity vector. On a heavy ship
 // the course may still carry the old drift while the pilot turns right.
 b.run(`var helmShip=ships.find(s=>s.vao&&!s.dead&&s.arr&&!s.grace);
   select(helmShip.id,false);setWatchView('fly');keys.add('d');
   var helmRight=battleAI.bodyDirection(helmShip,[0,0,1]);`);
 b.step(.5);
 assert.ok(b.run(`pilotId===helmShip.id&&helmShip.mood==='PLAYER'&&Number.isFinite(cam.ex)&&
   helmShip.pilotYawRate>0&&V.dot(helmRight,battleAI.bodyDirection(helmShip,[1,0,0]))>0`));
});
