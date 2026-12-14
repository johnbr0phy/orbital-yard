const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {loadBattle}=require('./headless-battle.cjs');
test('burst storms stay inside the fixed flash budget',()=>{
 // The budget grew from 224 to 320 for shockwaves, arrival vortices and shields;
 // it is still fixed, and flashes plus engine sprites still fit the shared pool.
 const b=loadBattle();assert.equal(b.run('for(let i=0;i<3000;i++)flash(0,0,0,0,20,10);flashes.length'),b.run('MAX_FLASHES'));
 assert.ok(b.run('MAX_FLASHES<=320&&MAX_FLASHES+MAX_ENGINE_SPRITES+2<=flPool.length/7'));
 // A full budget of small hit flashes still makes room for a death.
 assert.ok(b.run('for(let i=0;i<3000;i++)flash(0,0,0,0,12,1);flash(0,0,0,0,400,10);flashes.length===MAX_FLASHES&&flashes.some(f=>f.size===400)'));
 assert.equal(b.run('new Set([5,8,10,12,15].map(deathEffectKind)).size'),5);
});
test('engine outlets follow authored bells and organic ships have no artificial burn',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../../armada-war-tribute-new.html'),'utf8'),ctx=vm.createContext({console});vm.runInContext(html.slice(html.indexOf('\n<script>\n')+10,html.indexOf('//__ARMADA_WORKER_CUT__')),ctx,{timeout:2000});
 assert.ok(vm.runInContext(`(()=>{const a=applyFleetRefit(buildRebelClass(42,0),6,42,1),ports=enginePorts(a,6);return ports.length>=4&&ports.length<=15&&ports.every(p=>p.every(Number.isFinite)&&a.parts.some(q=>q.enginePort&&q.c.every((v,i)=>v===p[i])))&&enginePorts(buildShadow(42),8).length===0;})()`,ctx,{timeout:2000}));
});
test('engine sprite work is capped and writes finite buffer values',()=>{
 const b=loadBattle();assert.ok(b.run(`(()=>{warT0=0;ships=Array.from({length:100},(_,i)=>({x:0,y:0,z:0,yaw:0,race:6,slen:100,v:20,spd:20,vao:true,arr:true,exhaust:[[-40,0,0,10]],delay:0}));sphereVis=()=>true;const n=appendEngineBurns(1,[],0);return n===192&&Array.from(flPool.subarray(0,n*7)).every(Number.isFinite);})()`));
});
test('a banking fighter leaves one continuous strip per visible bell even with no shots in flight',()=>{
 const b=loadBattle();
 const result=b.run(`(()=>{
   const s={id:1,x:0,y:0,z:0,yaw:0,race:6,slen:28,v:65,vao:true,arr:true,
     exhaust:[[-12,2,-6,1],[-12,-2,-6,1],[-12,2,6,1],[-12,-2,6,1]]};
   ships=[s];beams=[];streaks=[];rtH=700;cam.ex=-32;cam.ey=8;cam.ez=35;sphereVis=()=>true;
   let draws=0,vertices=0;
   gl.drawArrays=(mode,first,n)=>{draws++;vertices=n;};
   for(let i=0;i<25;i++){s.x=i*6;s.roll=i*.06;simFrame=i*TRAIL.every;stepTrails(i*.1);}
   s.x+=2;drawTrails(2.43,[]);
   const before=trailVertices.slice(0,vertices*8),expected=gunWorld(s,s.exhaust[0],2.43);
   const error=Math.max(...expected.map((x,i)=>Math.abs(.5*(before[i]+before[i+8])-x)));
   drawTrails(2.43,[]);
   const same=before.every((v,i)=>v===trailVertices[i]);
   replayState={};drawTrails(.4,[]);replayState=null;
   const count=s.trail.count,ports=s.trail.ports.length;
   s.cloaked=true;stepTrails(2.5);drawTrails(2.5,[]);
   return {count,ports,draws,vertices,same,error,cleared:s.trail===null,finite:before.every(Number.isFinite)};
 })()`);
 assert.equal(result.count,10);
 assert.equal(result.ports,4);
 assert.equal(result.draws,2,'paused samples redraw identically, replay and cloak hide live history');
 assert.equal(result.vertices,4*22+3*2,'one triangle strip with two degenerate connectors per join');
 assert.ok(result.finite&&result.same&&result.cleared&&result.error<1e-4,JSON.stringify(result));
});
test('the arrival wake stays behind the visible bell during sub-frame motion',()=>{
 const b=loadBattle();
 const result=b.run(`(()=>{
   const s={id:1,x:0,y:0,z:0,yaw:0,race:6,slen:20,v:600,spd:300,vao:true,arr:true,delay:.25,exhaust:[[-9,0,0,2]]};
   ships=[s];beams=[];streaks=[];rtH=720;cam.ex=cam.ey=0;cam.ez=60;sphereVis=()=>true;warT0=0;
   simFrame=3;stepTrails(.9);const previous=cinemaPosition(s,.9)[0]-9;
   capturePrevious();s.x=60;simFrame=6;stepTrails(1);
   battleAccumulator=1/60;interpolateIn(.5);
   let vertices=0;gl.drawArrays=(_,first,n)=>{vertices=n;};
   drawTrails(1,[]);const count=appendEngineBurns(1,[],0);
   return {vertices,count,previous,tip:cinemaPosition(s,1-1/60)[0]-9,glow:flPool[0],
     start:(trailVertices[0]+trailVertices[8])*.5,end:(trailVertices[16]+trailVertices[24])*.5};
 })()`);
 assert.equal(result.vertices,4,'the fixed-step sample ahead of the hull is skipped');
 assert.equal(result.count,3);
 assert.ok(Math.abs(result.glow-result.tip)<1e-4&&Math.abs(result.start-result.tip)<1e-4);
 assert.ok(Math.abs(result.end-result.previous)<1e-4);
});
test('batched engine positions match animated hull mounts through a turn',()=>{
 const b=loadBattle();
 const error=b.run(`(()=>{
   warT0=0;
   const result=new Float64Array(8),ports=[[-10,3,5,1],[-8,-1,-4,.7]];
   let error=0;
   for(let race=0;race<RACE_DEFS.length;race++)for(const now of [.35,.89,2.8]){
     const s={race,x:35,y:3,z:-10,slen:27,delay:.12,roll:now*.7,pitch:now*.21,yaw:now*2,ringX:-9,ringW:3};
     const pose=drivePose(s,now),center=cinemaPosition(s,now);
     for(let i=0;i<ports.length;i++){
       const j=i*3+1;
       writeDrivePoint(result,j,pose,ports[i]);
       const expected=gunWorld(s,ports[i],now);
       expected[0]+=center[0]-s.x;expected[2]+=center[2]-s.z;
       for(let k=0;k<3;k++)error=Math.max(error,Math.abs(expected[k]-result[j+k]));
     }
   }
   return error;
 })()`);
 assert.ok(error<1e-9,`outlet error ${error}`);
});
test('fragment wakes travel with the recorded ejecta, respect time and never overrun the shared buffer',()=>{
 const b=loadBattle();
 const result=b.run(`(()=>{
   ships=[];streaks=[];rtH=700;cam.ex=0;cam.ey=10;cam.ez=20;sphereVis=()=>true;
   const b={a:[0,0,0],b:[30,0,0],t0:3,life:.4,spark:true,ejecta:true,impact:true};
   let draws=0,vertices=0;
   gl.drawArrays=(mode,first,n)=>{draws++;vertices=n;};
   beams=[b];drawTrails(2.9,[]);drawTrails(3.5,[]);drawTrails(3.2,[]);
   const head=(trailVertices[16]+trailVertices[24])*.5,tail=trailVertices[0];
   beams=Array(4000).fill(b);drawTrails(3.2,[]);
   return {draws,head,tail,vertices,bounded:vertices*8<=trailVertices.length&&trailVertices.every(Number.isFinite)};
 })()`);
 assert.equal(result.draws,2);
 assert.ok(Math.abs(result.head-15)<1e-5&&result.tail<result.head&&result.tail>0);
 assert.ok(result.vertices>0&&result.bounded);
});
test('the shutter catches only elapsed flight and preserves the simulated round',()=>{
 const b=loadBattle();
 const result=b.run(`(()=>{
   const tr={x:0,y:0,z:-1000,vx:1100,vy:0,vz:0,t0:3,boltLength:12,width:1,energy:true,col:[1,0,0]};
   const record=JSON.stringify(tr);cam.ex=cam.ey=cam.ez=0;
   const early=luminousTail(tr,2.9,.001),launch=luminousTail(tr,3.002,.001);
   const extra=luminousTail(tr,4,.001)-boltTailTime(tr,4);
   tr.z=-12000;const far=luminousTail(tr,4,.001)-boltTailTime(tr,4);tr.z=-1000;
   return {early,launch,extra,far,same:record===JSON.stringify(tr)};
 })()`);
 assert.equal(result.early,0);
 assert.ok(Math.abs(result.launch-.002)<1e-8);
 assert.ok(result.extra>0&&result.extra<result.far&&result.far<=1/30+1e-9&&result.same);
});
test('visible bolt heads use spare flash slots without displacing previous effects',()=>{
 const b=loadBattle();
 const result=b.run(`(()=>{
   sphereVis=(_,x)=>x>=0;
   const t={x:1,y:2,z:3,width:.7,energy:true,col:[1,0,0],t0:.01};
   tracers=[{...t,pending:true},{...t,t0:1.1},{...t,dead:true},{...t,x:-2},{...t,energy:false},t];
   flPool[0]=29;const count=appendBoltHeads(1,[],1);
   const head=Array.from(flPool.slice(7,14));tracers=Array(3000).fill(t);
   const cap=flPool.length/7;
   return {count,head,cap,last:appendBoltHeads(1,[],cap-1),kept:flPool[0]};
 })()`);
 assert.equal(result.count,2);
 assert.deepEqual([...result.head.slice(0,4)],[1,2,3,1]);
 assert.equal(result.head[5],38);
 assert.equal(result.head[6],15*256);
 assert.equal(result.last,result.cap);
 assert.equal(result.kept,29);
});
