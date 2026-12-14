const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('only a live luminous segment lights a hull, from the same interpolated head as the ribbon',()=>{
  const b=loadBattle();
  b.run(`cam.ex=cam.ey=cam.ez=0;rtH=500;
    var shot={x:30,y:2,z:0,vx:1200,vy:0,vz:0,t0:1,life:1,width:.4,col:[.12,1,.3],energy:true};
    tracers=[shot,{...shot,x:12,dead:true},{...shot,x:15,pending:true},{...shot,x:18,energy:false}];
    var saved=JSON.stringify(tracers);interp.on=true;battleAccumulator=.01;`);
  assert.ok(b.run('laserLights(1.02).pos.every(v=>v===0)'));
  assert.ok(b.run(`(()=>{const {pos,span,col}=laserLights(1.04);
    return pos[0]===30&&pos[7]===0&&Math.abs(span[0]+shot.vx*boltWakeTime(shot,flightRenderTime(1.04),2*Math.tan(.44)/rtH))<.001&&
      col[1]>col[0]&&col[1]>col[2]&&Math.abs(span[0]*span[0]*span[3]-1)<.001;
  })()`));
  assert.ok(b.run('laserLights(2.1).pos.every(v=>v===0)&&saved===JSON.stringify(tracers)'));
});

test('a beam crossing the view can win a slot even when both ends are out of frame',()=>{
  for(const [tier,coarse,limit] of [['high',false,3],['medium',false,2],['high',true,1],['low',false,1]]){
    const b=loadBattle({coarse});
    b.run(`qualityTier='${tier}';cam.ex=cam.ey=cam.ez=0;
      var planes=[[1,0,0,1],[-1,0,0,1]];
      beams=Array.from({length:300},(_,i)=>({a:[-1000,900-i*2,0],b:[1000,900-i*2,0],race:5,t0:4,coherent:true}));
      beams.push({...beams[0],a:[-1100,2,0],b:[900,2,0],race:6},
        {...beams[0],a:[300,0,0],b:[350,0,0],wid:4});
      var rays=laserLights(4.1,planes);`);
    assert.equal(b.run('rays.rank.filter(v=>v>0).length'),limit);
    assert.ok(b.run('rays.pos[0]===-1100&&rays.span[0]===2000&&rays.col[1]>rays.col[0]'));
    assert.ok(b.run('laserLights(5,planes)===rays&&rays.pos.every(v=>v===0)'));
  }
});

test('a reactor lights the surrounding area once and cools back to ordinary fire',()=>{
  const b=loadBattle();
  b.run(`cam.ex=cam.ey=cam.ez=0;
    var hull={x:20,y:30,z:60,race:10,slen:500,seed:9,yaw:0,dvx:30};
    deathFlourish(hull,4,true);
    var pulses=flashes.filter(f=>f.reactor);flashes=pulses;
    function sample(now){
      const {pos,col}=explosionLights(now);return [pos[0],pos[3],col[0],col[2]];
    }`);
  assert.equal(b.run('pulses.length'),1);
  assert.deepEqual([...b.run('sample(3.99).slice(0,2)')],[0,0]);
  const hot=b.run('sample(4)'),warm=b.run('sample(4.15)'),cool=b.run('sample(4.4)');
  assert.ok(hot[1]>warm[1]&&warm[1]>cool[1]&&hot[1]>cool[1]*2);
  assert.ok(hot[3]>hot[2]&&cool[3]<cool[2]);
  assert.ok(Math.abs(warm[0]-24.5)<.001);
  assert.deepEqual([...b.run('sample(4)')],[...hot]);
  assert.ok(b.run('explosionLights(4.7).pos.every(v=>v===0)'));
  assert.ok(b.run('flashes=[];deathFlourish({...hull,race:21},5,true);flashes.every(f=>!f.reactor)'));
});

test('reduced motion retains ordinary blast lighting without the reactor pulse or moving laser wash',()=>{
  const b=loadBattle({reducedMotion:true});
  b.run(`beams=[{a:[-90,8,0],b:[90,8,0],race:5,t0:4,coherent:true}];
    flashes=[{x:50,y:0,z:0,size:100,t0:4,c:2,reactor:true}];`);
  assert.ok(b.run('laserLights(4.05).pos.every(v=>v===0)'));
  assert.equal(b.run('explosionLights(4.05).pos[3]'),320);
  assert.ok(b.run('hullLights.col[0]>hullLights.col[2]'));
});
