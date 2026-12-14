const test=require('node:test'),assert=require('node:assert/strict');
const {model,collect,prepare,draw}=require('../../assets/tribute/lifeboats.js');
const ctx={ships:[],pods:[],now:4,eye:[0,0,0],height:600,colors:[{beam:[1,.2,.7]}],sideRace:[0,0],
  sphereVis:()=>true,hullAxes:()=>[[1,0,0],[0,1,0],[0,0,1]]};
const ship=Object.freeze({id:0,dead:true,deadT:3.7,destruction:'catastrophic',race:0,slen:20,x:0,y:0,z:45,dvx:30});
const pod=Object.freeze({id:0,side:0,state:'drift',x:0,y:0,z:20,vx:0,vy:20,vz:0,t0:2});
test('capsule geometry has a finite solid mesh and a separate glass and exhaust pass',()=>{
  const {verts,ix,solid,points}=model();
  assert.ok(verts.every(Number.isFinite)&&solid>0&&solid<ix.length);
  assert.ok(ix.every(i=>i<points));assert.equal(verts.length,(points+3)*10);
});
test('muster prepares the capsule mesh and shaders once per WebGL context',()=>{
  let programs=0,uploads=0,draws=0;
  const compile=()=>{programs++;return {};};
  const noop=()=>{};
  const context=()=>new Proxy({
    STATIC_DRAW:1,STREAM_DRAW:2,
    bufferData(target,data,usage){if(usage===this.STATIC_DRAW)uploads++;},
    drawElementsInstanced(){draws++;},drawArraysInstanced(){draws++;}
  },{get:(obj,key)=>obj[key]??noop});
  const gl=context();
  prepare(gl,compile);prepare(gl,compile);
  assert.deepEqual([programs,uploads,draws],[1,2,0]);
  draw({...ctx,gl,compile,pods:[pod]});
  assert.deepEqual([programs,uploads,draws],[1,2,3]);
  draw({...ctx,gl:context(),compile,pods:[pod]});
  assert.deepEqual([programs,uploads,draws],[2,4,6]);
});
test('death pose produces one deterministic fighter escape and respects replay time',()=>{
  const data=new Float32Array(12*256);
  const frame={...ctx,ships:[ship]};
  assert.deepEqual(collect(frame,data),{near:1,total:1});
  assert.ok(data[0]>8&&data[1]>12&&data[7]>.29);
  const first=data.slice();collect(frame,data);assert.deepEqual(first,data);
  for(const overrides of [{now:3},{now:12},{ships:[{...ship,abandoned:true}]},{ships:[{...ship,destruction:'disabled'}]}])
    assert.equal(collect({...frame,...overrides},data).total,0);
});
test('pickup, losses, and future launches have no visible pods, mobile LOD is bounded',()=>{
  const data=new Float32Array(12*256);
  const pods=[pod,{...pod,state:'saved'},{...pod,state:'lost'},{...pod,t0:5}];
  assert.deepEqual(collect({...ctx,pods},data),{near:1,total:1});
  assert.deepEqual(collect({...ctx,pods:Array(300).fill(pod),compact:true},data),{near:12,total:256});
  assert.ok(data[3]>0&&data[12*12+3]<0&&data.every(Number.isFinite));
  collect({...ctx,pods:[...Array(300).fill(pod),{...pod,z:2}],compact:true},data);
  assert.equal(data[2],2,'the nearest capsule gets a detailed model even in a crowd');
});
test('live pods move smoothly through the last tick without changing pickup positions',()=>{
  const data=new Float32Array(12*256);
  const drift=Object.freeze({...pod,x:5,y:10,z:20,vx:30,vy:-60,vz:15});
  for(const alpha of [0,.25,.5,.75,1]){
    const frame={...ctx,pods:[drift],liveTime:4,now:4-(1-alpha)/30};
    assert.equal(collect(frame,data).near,1);
    assert.deepEqual(Array.from(data.slice(0,3)),[4+alpha,12-2*alpha,19.5+.5*alpha]);
  }
});
test('rewinding a drifting beacon reverses fixed-step drag without moving the live pod',()=>{
  const data=new Float32Array(12*256),drift={...pod};
  for(let i=0;i<60;i++){drift.vy*=Math.exp(-.35/30);drift.y+=drift.vy/30;}
  Object.freeze(drift);
  const frame={...ctx,pods:[drift],liveTime:4,now:2,replay:{}};
  assert.equal(collect(frame,data).near,1);
  assert.ok(Math.abs(data[1])<1e-5);
  assert.equal(collect({...frame,now:1.9},data).total,0);
});
