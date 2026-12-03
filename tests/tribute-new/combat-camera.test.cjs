const test=require('node:test');
const assert=require('node:assert/strict');
const Camera=require('../../armada-combat-camera-new.js');
const {loadBattle}=require('./headless-battle.cjs');
const view=(eye=[0,0,0])=>({eye,forward:[1,0,0],right:[0,0,1],up:[0,1,0]});

test('quiet camera has no idle noise or simulation side effects',()=>{
  const rig=Camera.create(),ship=Object.freeze({id:4,x:100,y:0,z:5,vx:0,vy:0,vz:0,slen:30,arr:true});
  for(let i=0;i<120;i++)assert.deepEqual(rig.step(1/60,view(),[ship]),{yaw:0,pitch:0});
  assert.equal(rig.snapshot().passes,0);
});

test('a close crossing gives one bounded impulse and then settles',()=>{
  const rig=Camera.create(),ship={id:2,x:-180,y:4,z:7,vx:500,vy:0,vz:0,slen:30,arr:true};
  let peak=0;
  for(let i=0;i<120;i++){
    ship.x=-180+i*500/60;
    const result=rig.step(1/60,view(),[ship]);peak=Math.max(peak,Math.abs(result.yaw));
  }
  assert.equal(rig.snapshot().passes,1);assert.ok(peak>.001&&peak<.018,peak);
  assert.ok(Math.abs(rig.snapshot().yaw)<.00001,'lens returns to rest');
});

test('distant traffic and panning past parked ships do not kick the camera',()=>{
  for(const parked of [false,true]){
    const rig=Camera.create(),ship={id:1,x:0,y:0,z:parked?5:350,vx:parked?0:500,vy:0,vz:0,slen:30,arr:true};
    for(let i=0;i<120;i++){
      if(!parked)ship.x=-180+i*500/60;
      const result=rig.step(1/60,view(parked?[180-i*500/60,0,0]:[0,0,0]),[ship]);
      assert.equal(result.yaw,0);
    }
    assert.equal(rig.snapshot().passes,0);
  }
});

test('camera cuts, reduced motion and battle changes clear residual motion',()=>{
  const rig=Camera.create();rig.step(1/60,view(),[],{epoch:1});
  rig.impact([20,10,15],100,[0,0,0],[0,0,1],[0,1,0]);
  assert.notEqual(rig.step(1/60,view(),[],{epoch:1}).yaw,0);
  assert.deepEqual(rig.step(1/60,view([5000,0,0]),[],{epoch:1}),{yaw:0,pitch:0});
  rig.impact([5000,10,15],100,[5000,0,0],[0,0,1],[0,1,0]);
  assert.deepEqual(rig.step(1/60,view([5000,0,0]),[],{epoch:1,enabled:false}),{yaw:0,pitch:0});
  assert.equal(rig.snapshot().tracked,0);
  rig.impact([5000,10,15],100,[5000,0,0],[0,0,1],[0,1,0]);
  assert.deepEqual(rig.step(1/60,view([5000,0,0]),[],{epoch:2}),{yaw:0,pitch:0});
});

test('blast mount response has the same physical timing at 30 and 120 Hz',()=>{
  function sample(hz){
    const rig=Camera.create();rig.step(1/hz,view(),[]);
    rig.impact([50,0,25],100,[0,0,0],[0,0,1],[0,1,0]);
    const samples=[];for(let i=1;i<=hz;i++){const s=rig.step(1/hz,view(),[]);if(i%(hz/30)===0)samples.push(s.yaw);}
    return samples;
  }
  const slow=sample(30),fast=sample(120);
  for(let i=0;i<slow.length;i++)assert.ok(Math.abs(slow[i]-fast[i])<1e-8,'spring response must not depend on frame rate');
});

test('mounted camera responds to acceleration and settles during a coast',()=>{
  const rig=Camera.create(),ship={id:7,x:0,y:0,z:0,vx:0,vy:0,vz:0,slen:20,arr:true};
  let peak=0;
  for(let i=0;i<120;i++){
    ship.vx=Math.min(i,30)*2;
    const result=rig.step(1/60,view(),[ship],{mounted:ship});peak=Math.max(peak,Math.abs(result.pitch));
  }
  assert.ok(peak>.003&&peak<.009,peak);assert.ok(Math.abs(rig.snapshot().pitch)<.00001);
  assert.equal(rig.snapshot().passes,0,'mounted ship never makes a flyby against its own lens');
});

for(const renderer of ['native','three'])test(renderer+' camera offsets are removed without moving the camera or requiring audio',()=>{
  const b=loadBattle({renderer});b.start(5,6,14,8);
  const result=b.run(`(()=>{
    intro=null;watchMode='free';sel=null;warClock.rate=1;
    cam.ex=cam.ey=cam.ez=cam.yaw=cam.pitch=0;shakeView(1/60);unshakeView();
    shakeFrom(30,10,20,80);shakeView(1/60);const response=Math.abs(cam.yaw)+Math.abs(cam.pitch);
    unshakeView();return {response,position:[cam.ex,cam.ey,cam.ez],angles:[cam.yaw,cam.pitch],audio:bc.audio};
  })()`);
  assert.ok(result.response>.001);assert.deepEqual(Array.from(result.position),[0,0,0]);
  assert.deepEqual(Array.from(result.angles),[0,0]);assert.equal(result.audio,false);
});

for(const renderer of ['native','three'])test(renderer+' mounted lens can react without changing hull attitude or aim',()=>{
  const b=loadBattle({renderer});b.start(5,6,17,8);
  const r=b.run(`(()=>{
    const s=ships.find(s=>s.vao);pilotId=s.id;warClock.rate=1;
    const q=battleAI.bodyQuaternion(s).slice();shakeView(1/60);unshakeView();
    shakeFrom(cam.ex+20,cam.ey+10,cam.ez+12,90);shakeView(1/60);
    const forward=battleAI.bodyDirection(s,[1,0,0]),lens=camBasis()[0];
    const delta=Math.hypot(...lens.map((v,i)=>v-forward[i]));unshakeView();
    return {delta,q,after:battleAI.bodyQuaternion(s),rest:Math.hypot(...camBasis()[0].map((v,i)=>v-forward[i]))};
  })()`);
  assert.ok(r.delta>.001);assert.deepEqual(Array.from(r.q),Array.from(r.after));assert.ok(r.rest<1e-10);
});
