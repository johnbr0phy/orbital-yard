const test=require('node:test'),assert=require('node:assert/strict'),crew=require('../../armada-crew-new.js');const {loadBattle}=require('./headless-battle.cjs');
test('captains have stable independent facial dimensions and actual finite 3D geometry',()=>{for(let race=0;race<18;race++){const profiles=Array.from({length:12},(_,seed)=>crew.profile(seed,race));for(const key of ['earSize','eyeSpace','noseWidth','noseLength','mouthWidth','forehead','chin'])assert.equal(new Set(profiles.map(p=>p[key])).size,12);const p=profiles[0],mesh=crew.geometry(p,{fear:.8},2);assert.ok(mesh.length<7000);assert.ok(mesh.every(f=>f.v.flat().every(Number.isFinite)));assert.ok(mesh.some(f=>f.v.some(v=>v[2]>40)));assert.notDeepEqual(crew.geometry(p,{},0),mesh);}});
test('captain reactions follow fear, damage and hits',()=>{assert.equal(crew.emotion({fear:.9}).label,'Afraid');assert.equal(crew.emotion({hull:.15}).label,'Afraid');assert.equal(crew.emotion({hit:1}).label,'Under fire');assert.equal(crew.emotion({firing:true}).label,'Determined');});
for(const hull of ['fighter','capital']){
  test('helm boost, braking, steering and damaged thrust on a '+hull,()=>{
    const b=loadBattle();
    b.start(5,6,42,24);
    const r=b.run(`(()=>{
      const s=ships.find(s=>s.vao&&${hull==='fighter'?'s.slen<60':'s.slen>1000'});
      s.arr=true;s.grace=false;select(s.id,false);setWatchView('fly');
      let tick=0;
      const step=n=>{for(let i=0;i<n;i++)pilotStep(s,++tick/30,1/30);};
      s.pilotThrottle=1;keys.add('shift');step(9);
      const boost=s.pilotBoost<1&&s.pilotBoosting,before=s.pilotBoost;
      keys.clear();step(9);
      const regen=s.pilotBoost>before,speed=s.v;
      // A capital drive can still accelerate as it reverses thrust.
      // Check the command immediately and the hull response after spool-down.
      keys.add('x');step(1);
      const throttle=s.pilotThrottle;
      step(s.slen<60?29:149);
      const stopped=s.v;
      keys.clear();helmPointer.x=1;step(9);
      const yaw=s.pilotYawRate;
      releaseHelmPointer();step(s.slen<60?30:90);
      const released=s.pilotYawRate;
      // Isolate the damaged drive from pre-existing momentum and thrust.
      s.spdMax=5;s.v=s.vx=s.vy=s.vz=0;s.thrustA=[0,0,0];s.pilotThrottle=1;
      step(90);
      return {boost,regen,speed,throttle,stopped,yaw,released,damaged:s.speed3d};
    })()`);
    assert.ok(r.boost&&r.regen,'boost must drain and recover');
    assert.equal(r.throttle,0,'braking must close the throttle on the next tick');
    assert.ok(r.stopped<r.speed,'braking must reduce speed '+JSON.stringify(r));
    assert.ok(r.yaw>0&&Math.abs(r.released)<r.yaw*.25,'yaw must settle '+JSON.stringify(r));
    assert.ok(r.damaged>0&&r.damaged<=5,'damaged drive speed '+r.damaged);
  });
}
test('target cycling excludes destroyed ships and autopilot releases mouse input',()=>{const b=loadBattle();b.start(5,6,42,24);assert.ok(b.run(`(()=>{const s=ships.find(s=>s.vao),foes=ships.filter(t=>t.side!==s.side).slice(0,3);s.x=s.y=s.z=0;s.yaw=s.pitch=0;foes.forEach((t,i)=>{t.x=100+i*20;t.y=t.z=0;t.arr=true;t.grace=false;t.dead=i===2;});foeCache[1-s.side]=foes;const a=pilotTarget(s).t.id,b=pilotTarget(s,true).t.id;sel=s.id;pilotId=s.id;helmPointer.x=1;leaveHelm();return a!==b&&foes.find(t=>t.id===b)&&pilotId===null&&helmPointer.x===0;})()`));});
