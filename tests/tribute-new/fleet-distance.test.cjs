const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function armadas(w=390,h=844,reducedMotion=false){
  const b=loadBattle({width:w,height:h,reducedMotion});
  b.run(`warT0=0;battleTime=20;shipList();
    function shipList(){
      ships=Array.from({length:1200},(_,id)=>({
        id,side:id<600?0:1,race:id<600?5:6,slen:14,arr:true,vao:true,seed:id,
        x:(id<600?-1:1)*(1800+11*(id%600)),y:(id%15-7)*38,z:(id%23-11)*58,
        yaw:id<600?.12:3.05,v:145,exhaust:[[-6,0,1,.35]],engineBurn:1
      }));
    }
    Object.assign(cam,{ex:-80,ey:200,ez:7000});rtH=${h};
    const burns=()=>{burnCount=0;for(const s of ships)queueFleetBurn(s,s,8000,20);return burnCount;};
    const project=()=>{
      const [f,r,u]=camBasis(),points=ships.flatMap(s=>cinemaCorners(s,20));
      let x=0,y=0;
      for(const p of points){
        const off=V.sub(p,[cam.ex,cam.ey,cam.ez]),z=V.dot(off,f)*Math.tan(.44);
        if(z<=0)return null;
        x=Math.max(x,Math.abs(V.dot(off,r)/z)*cvs.height/cvs.width);y=Math.max(y,Math.abs(V.dot(off,u)/z));
      }
      return {x,y};
    };`);
  return b;
}
test('a full phone muster shares one depth-tested light draw across both navies',()=>{
  const b=armadas();
  assert.equal(b.run('burns()'),1200);
  assert.ok(b.run(`fleetBurns.every(Number.isFinite)&&fleetBurns[10]>fleetBurns[8]&&fleetBurns.at(1199*12+8)>fleetBurns.at(1199*12+10)`));
  assert.equal(b.run(`let calls=0,burnVertices=0;gl.drawArraysInstanced=(mode,offset,n,count)=>{calls++;burnVertices=n*count};
    drawFleetBurns(frameVP,390,844);calls===1&&burnVertices===4800`),true);
  assert.ok(b.run('ships=Array(6000).fill(ships[0]);burns()*12===fleetBurns.length'));
});
test('unresolved engine light follows the banked bell, its damage and its actual axis',()=>{
  const b=armadas();
  const q=b.run(`ships.length=1;var ship=ships[0];
    ship.yaw=1.2;ship.pitch=.34;ship.roll=.23;burns();
    const pose=drivePose(ship,20),p=[];writeDrivePoint(p,0,pose,ship.exhaust[0]);
    ({port:V.len(V.sub(p,fleetBurns))<.001,axis:V.dot(pose.axes[0],fleetBurns.slice(4,7)),level:fleetBurns[3]})`);
  assert.ok(q.port&&q.axis>.999);
  assert.ok(b.run('burnCount=0;queueFleetBurn(ship,ship,32000,20);fleetBurns[3]')<q.level*.64);
  assert.ok(armadas(390,844,true).run('burns();fleetBurns[3]')<q.level);
  assert.equal(b.run('ship.faultPort=ship.exhaust[0];ship.faultAt=10;ship.criticalAt=11;burns()'),0);
});
test('hidden, resolved and missing motors do not leave independent lights',()=>{
  const b=armadas();
  b.run('const fighter=ships[0]');
  for(const patch of ['dead:true','cloaked:true','arr:false','reliefPending:true','grace:true','abandoned:true',
    'delay:22','exhaust:[]','slen:1800','exhaust:[[-6,0,1,40]]']){
    assert.equal(b.run('ships=[{...fighter,'+patch+'}];burns()'),0,patch);
  }
  assert.equal(b.run('ships=[fighter];pilotId=0;burns()'),0);
});
for(const [w,h] of [[390,844],[1440,900]])test('overview fits the real formation and keeps a stable bearing at '+w+'px',()=>{
  const b=armadas(w,h);
  for(const mode of ['all','top']){
    const q=b.run(`watchMode='${mode}';updateWatchCamera(20,0,true);project()`);
    assert.ok(q&&q.x<.93&&q.y<.81&&Math.max(q.x,q.y)>.68,JSON.stringify(q));
    assert.ok(b.run(`(()=>{const yaw=cam.yaw;ships[5].x+=500;updateWatchCamera(21,.1);return cam.yaw===yaw})()`));
  }
});
