const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');

test('paired cockpit outlets stay on the refitted engines even when the wings extend farther aft', () => {
  const b=loadBattle();
  for(const seed of [1,2]){
    const r=b.run(`(() => {
      const s=applyFleetRefit(buildImperial(${seed},0),5,${seed});
      const ports=enginePorts(s,5);
      return {ports,attached:ports.every(q=>s.parts.some(p=>p.k==='tube'&&p.r2===q[3]&&p.b.every((x,i)=>x===q[i])))};
    })()`);
    assert.equal(r.ports.length,2);
    assert.ok(r.attached && r.ports[0][2]*r.ports[1][2]<0);
  }
});

test('a distant crossing round leaves a bounded trail along its elapsed flight', () => {
  const b = loadBattle();
  const r = b.run(`(() => {
    cam.ex=cam.ey=cam.ez=0;
    const tr={t0:3,x:0,y:0,z:-8000,vx:1600,vy:0,vz:0,boltLength:10,width:.75,energy:true,col:[0,1,0]};
    const record=JSON.stringify(tr),scale=2*Math.tan(.44)/380;
    const old=luminousTail(tr,4,scale),tail=boltWakeTime(tr,4,scale);
    const close={...tr,z:-90};
    const early=boltWakeTime(tr,3.04,scale),defence=boltWakeTime({...tr,battery:true},4,scale);
    tracers=[tr];rtH=380;drawCoherentWeapons(4);
    const v=coherentGroups.get('0,1,0').outer;
    return {old,tail,early,defence,future:boltWakeTime(tr,2,scale),
      close:boltWakeTime(close,4,scale)-luminousTail(close,4,scale),
      start:(v[0]+v[3])*.5,end:(v[6]+v[15])*.5,untouched:JSON.stringify(tr)===record};
  })()`);
  assert.ok(r.tail>r.defence && r.defence>r.old && r.tail-r.old<=.082001);
  assert.ok(Math.abs(r.early-.04)<1e-9 && r.future===0 && r.close===0);
  assert.ok(Math.abs(r.start+1600*r.tail)<1e-4 && r.end===0 && r.untouched);
});

test('the cap and streak appear together on the interpolated launch tick', () => {
  const b=loadBattle();
  const r=b.run(`(() => {
    cam.ex=cam.ey=cam.ez=0;sphereVis=()=>true;rtH=540;
    const tr={t0:2,x:0,y:0,z:-300,vx:1200,vy:0,vz:0,width:1,energy:true,col:[1,0,0]};
    tracers=[tr,{...tr,pending:true}];
    function render(now){
      battleAccumulator=1/60;interpolateIn(.5);
      drawCoherentWeapons(now);
      const n=appendBoltHeads(now,[],0),g=coherentGroups.get('1,0,0');
      const out=[n,g?.count||0,flPool[0],g?.outer[6]];
      interpolateOut();return out;
    }
    const before=render(2);tr.x=40;
    const after=render(2+1/30);
    return {before,after,x:tr.x};
  })()`);
  assert.deepEqual([...r.before.slice(0,2)],[0,0]);
  assert.deepEqual([...r.after],[1,18,20,20]);
  assert.equal(r.x,40);
});

test('escorts trail only their authored outlets and retain a shorter wake than fighters', () => {
  const b=loadBattle();
  const r=b.run(`(() => {
    cam.ex=cam.ey=0;cam.ez=370;sphereVis=()=>true;rtH=540;
    const base={x:0,y:0,z:0,yaw:0,v:90,engineBurn:0,vao:true,arr:true,race:6};
    const escort={...base,id:0,hulls:2,slen:108,exhaust:[[-51,-2,-5,2],[-51,2,5,2],[-51,2,-5,2]]};
    const fighter={...base,id:1,slen:20,exhaust:[[-10,0,0,1]]};
    const bare={...base,id:2,hulls:2,slen:108,exhaust:[]};
    ships=[escort,fighter,bare];
    for(let i=0;i<12;i++){
      for(const s of ships)s.x=i*9;
      simFrame=i*TRAIL.every;stepTrails(i*.1);
    }
    let count=0;gl.drawArrays=(mode,start,n)=>{count=n;};
    ships=[escort];drawTrails(1.13,[]);const escortPairs=(count-2)/4;
    ships=[fighter];drawTrails(1.13,[]);const fighterPairs=count/2;
    return {ports:escort.trail.ports.length,bare:!!bare.trail,escortPairs,fighterPairs,
      coast:driveIntensity(base),idle:driveIntensity({...base,v:0}),boost:driveIntensity({...base,engineBoost:1})};
  })()`);
  assert.equal(r.ports,2);
  assert.equal(r.bare,false);
  assert.ok(r.escortPairs>2 && r.escortPairs<r.fighterPairs);
  assert.ok(r.idle<r.coast && r.coast<r.boost);
});

test('large engine plumes meet the actual bells after a turn and respect visibility and capacity', () => {
  const b=loadBattle();
  const r=b.run(`(() => {
    warT0=0;cam.ex=cam.ey=0;cam.ez=620;
    const s={id:4,x:0,y:3,z:0,yaw:.38,roll:.07,v:55,hulls:12,slen:355,vao:true,arr:true,race:6,
      exhaust:[[-165,9,3,5],[-168,9,-3,5]]};
    const p=gunWorld(s,s.exhaust[0],4),q=gunWorld(s,[1,0,0],4),forward=V.sub(q,[s.x,s.y,s.z]);
    const out=trailVertices;ships=[s];sphereVis=()=>true;
    const draw=()=>capitalJets(out,0,4,[],.0015);
    const small=draw(),center=i=>[0,1,2].map(k=>(out[i+k]+out[i+k+8])*.5);
    const tip=center(16),axis=V.norm(V.sub(tip,center(0)));
    ships=Array(1000).fill(s);const count=draw();
    ships=[{...s,cloaked:true},{...s,dead:true},{...s,grace:true},{...s,exhaust:[]}];
    const hidden=draw();ships=[s];sphereVis=()=>false;
    return {small,count,hidden,culled:draw(),error:V.len(V.sub(tip,p)),align:V.dot(axis,forward),
      max:MAX_ENGINE_SPRITES/3*48,finite:out.subarray(0,count).every(Number.isFinite)};
  })()`);
  assert.equal(r.small,80);
  assert.ok(r.error<1e-4 && r.align>.999 && r.finite);
  assert.ok(r.count<=r.max && r.count>=r.max-48);
  assert.equal(r.hidden+r.culled,0);
});
