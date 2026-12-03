const test=require('node:test');
const assert=require('node:assert/strict');
const {SnapshotStore,SessionState,nearestShips,audibleEvents,FrameRateSampler,QualityGovernor}=require('../../armada-total-war-state.js');

function snapshot(generation=1,time=0,value=1){
  const data=new Float32Array(2*16).fill(value);
  return {type:'snapshot',generation,time,count:2,stride:16,buffer:data.buffer,counts:[1,1],kills:[0,0],stats:{live:2},winner:-1};
}
test('snapshot copies survive immediate buffer transfer and reuse exactly two render arrays',()=>{
  const store=new SnapshotStore(2),arrays=new Set([store.current,store.previous]);
  let returned=0;
  const recycle=(buffer,generation)=>{assert.equal(generation,1);structuredClone(buffer,{transfer:[buffer]});returned++;};
  const first=snapshot(1,0,3);assert.equal(store.receive(first,100,recycle),true);
  assert.equal(first.buffer.byteLength,0);assert.equal(store.current[0],3);assert.equal(store.previous[0],3);
  assert.equal(store.receive(snapshot(1,.05,7),150,recycle),true);
  assert.equal(returned,2);assert.equal(store.current[0],7);assert.equal(store.previous[0],3);
  assert.ok(arrays.has(store.current));assert.ok(arrays.has(store.previous));assert.notEqual(store.current,store.previous);
  assert.equal(store.frame(175).alpha,.5);assert.equal(store.frame(175).time,.025);
  assert.equal(store.frame(250).alpha,1);assert.equal(store.frame(149).alpha,0);
});
test('reset rejects and recycles stale snapshots without resurrecting old battle state',()=>{
  const store=new SnapshotStore(2),recycled=[];
  const recycle=(buffer,generation)=>recycled.push(generation);
  store.receive(snapshot(1,5,9),100,recycle);store.beginReset();
  assert.equal(store.ready,false);assert.equal(store.current[0],0);
  assert.equal(store.receive(snapshot(1,5.05,10),150,recycle),false);assert.equal(store.ready,false);
  assert.equal(store.receive(snapshot(2,0,2),200,recycle),true);assert.equal(store.current[0],2);
  assert.equal(store.receive(snapshot(1,6,11),250,recycle),false);assert.equal(store.current[0],2);
  assert.deepEqual(recycled,[1,1,2,1]);
  const invalid=snapshot(2,.05,4);invalid.count=1;
  assert.throws(()=>store.receive(invalid,300,recycle),/invalid ship snapshot/);
  assert.equal(recycled.length,5,'a malformed snapshot still returns the worker lease');
  store.beginReset();store.beginReset();
  assert.equal(store.receive(snapshot(3,0,12),350,recycle),false,'a fast second reset also rejects the intermediate generation');
  assert.equal(store.receive(snapshot(4,0,13),400,recycle),true);assert.equal(store.current[0],13);
});
test('visibility never overrides explicit pause or sound preference',()=>{
  const state=new SessionState();assert.equal(state.paused,false);assert.equal(state.audible,false);
  state.sound=true;assert.equal(state.audible,true);
  state.hidden=true;assert.equal(state.paused,true);assert.equal(state.audible,false);
  state.userPaused=true;state.hidden=false;assert.equal(state.paused,true);assert.equal(state.audible,false);
  state.userPaused=false;assert.equal(state.audible,true);
  state.sound=false;state.hidden=true;state.hidden=false;assert.equal(state.audible,false);assert.equal(state.sound,false);
});
test('audio admits at most eight nearby live engines and eight audible events',()=>{
  const ships=new Float32Array(40*16);
  for(let id=0;id<40;id++){const o=id*16;ships[o]=(id+1)*15;ships[o+6]=24;ships[o+10]=1;}
  ships[10]=0;
  const chosen=nearestShips(ships,40,[0,0,0],100);
  assert.equal(chosen.length,8);assert.deepEqual(chosen.map(ship=>ship.id),[1,2,3,4,5,6,7,8]);
  assert.equal(nearestShips(ships,40,[100000,0,0]).length,0);
  const events=Array.from({length:30},(_,i)=>({type:'shot',from:[i*50,0,0],kind:0,size:24}));
  events.push({type:'death',from:[100000,0,0],kind:2,size:270});
  const audible=audibleEvents(events,[0,0,0],99);
  assert.equal(audible.length,8);assert.ok(audible.every(event=>event.from[0]<400));
  assert.equal(audibleEvents(events,[1000000,0,0]).length,0);
});
test('graphics quality changes only after sustained frame-rate pressure and a cooldown',()=>{
  const governor=new QualityGovernor(2);
  governor.observe(30,1,1000);governor.observe(30,1,2000);assert.equal(governor.tier,2);
  governor.observe(30,1,3000);assert.equal(governor.tier,1);
  for(let i=4;i<11;i++)governor.observe(20,1,i*1000);assert.equal(governor.tier,1);
  governor.observe(20,1,11000);assert.equal(governor.tier,0);
  for(let i=12;i<24;i++)governor.observe(60,1,i*1000);assert.equal(governor.tier,1);
  assert.equal(Object.hasOwn(governor,'count'),false);assert.equal(Object.hasOwn(governor,'step'),false);
});
test('slow visible frames below 4 FPS still lower graphics quality with bounded evidence',()=>{
  const sampler=new FrameRateSampler(),governor=new QualityGovernor(2);
  for(let frame=1;frame<=6;frame++){
    const sample=sampler.sample(.5);
    if(sample){assert.equal(sample.fps,2);governor.observe(sample.fps,sample.seconds,frame*500);}
  }
  assert.equal(governor.tier,1,'three seconds at 2 FPS must trigger recovery');
  const stalled=sampler.sample(9);
  assert.equal(stalled.fps,1/9,'the HUD reports the actual frame rate');
  assert.equal(stalled.seconds,2,'one stall supplies at most two seconds of quality evidence');
  sampler.sample(.6);sampler.reset();assert.equal(sampler.sample(.5),null,'visibility/pause resets discard the incomplete window');
  assert.equal(sampler.sample(Infinity),null);assert.equal(sampler.sample(-1),null);
});
