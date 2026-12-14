const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function crossing(reducedMotion=false){
  const b=loadBattle({width:390,height:844,coarse:true,reducedMotion});
  b.run(`
    const fighter={id:0,x:0,y:0,z:0,yaw:0,v:120,race:6,engineBurn:1,slen:20,arr:true,vao:true,
      exhaust:[[-9,0,-2,1],[-9,0,2,1]]};
    ships=[fighter];sphereVis=()=>true;
    for(let i=0;i<12;i++){
      fighter.x=i*12;simFrame=i*TRAIL.every;stepTrails(i*.1);
    }
    fighter.x+=2;cam.ex=fighter.x;cam.ey=0;
    let draws=0,size=0;
    gl.drawArrays=(mode,first,n)=>{draws++;size=n*8;};
    function capture(distance,height=506){
      draws=size=0;cam.ez=distance;rtH=height;drawTrails(1.1+1/60,[]);
      const v=trailVertices;
      return {draws,size,light:v[23],head:[0,1,2].map(k=>(v[k+16]+v[k+24])*.5),
        tail:(v[0]+v[8])*.5,width:Math.abs(v[17]-v[25])*height/(distance*2*Math.tan(.44))};
    }
  `);
  return b;
}

test('multi-kilometre wakes follow the bell, fade with range and stay narrow at phone resolutions',()=>{
  const b=crossing();
  const near=b.run('capture(4300)'),far=b.run('capture(9000)'),high=b.run('capture(9000,1055)');
  assert.equal(near.size,32); // One quad for both engines.
  assert.deepEqual([...far.head],[125,0,-2]);
  assert.ok(far.tail<far.head[0]-45&&far.tail>far.head[0]-95);
  assert.ok(near.light<=.26&&near.light>far.light&&far.light>.08);
  assert.ok(far.width>4&&far.width<5&&Math.abs(high.width-far.width)<.001);
  assert.ok(b.run('capture(15000).light')<far.light);
  assert.equal(b.run('capture(18000).draws'),0);
  const reduced=crossing(true).run('capture(9000)');
  assert.ok(reduced.light>0&&reduced.light<far.light*.5);
});

test('hidden, unarrived, replayed and out-of-view ships leave no distant wake',()=>{
  const b=crossing();
  for(const patch of ['dead:true','arr:false','jumped:true','cloaked:true','reliefPending:true','cloakAmt:.2']){
    assert.equal(b.run(`ships=[{...fighter,${patch}}];capture(7800).draws`),0);
  }
  assert.equal(b.run('ships=[fighter];replayState={};capture(7800).draws'),0);
  assert.equal(b.run('replayState=null;sphereVis=()=>false;capture(7800).draws'),0);
});

test('a distant wake stops at a discontinuity instead of drawing across a jump',()=>{
  const b=crossing();
  const q=b.run(`(()=>{
    const t=fighter.trail;
    t.data[((t.head-4+TRAIL.points)%TRAIL.points)*t.stride+2]-=2000;
    return capture(7000);
  })()`);
  assert.ok(q.head[0]-q.tail>0&&q.head[0]-q.tail<10);
});

test('two fleets of 600 share one fixed wake upload and preserve room for nearby engines',()=>{
  const b=crossing();
  const result=b.run(`(()=>{
    ships=Array.from({length:1200},(_,id)=>({...fighter,id,race:id<600?6:5}));
    const buffer=trailVertices;
    const batch=capture(8000);
    const first=buffer[4],last=buffer[batch.size-2];
    ships.push(...Array(800).fill(fighter),{...fighter,id:2000,z:7950});
    const crowded=capture(8000);
    return {batch,crowded,first,last,near:buffer[2]>7900,limit:trailLimit,
      finite:buffer.every(Number.isFinite),same:buffer===trailVertices};
  })()`);
  assert.equal(result.batch.draws,1);
  assert.equal(result.batch.size,1200*48-16);
  assert.equal(result.crowded.draws,1);
  assert.ok(result.crowded.size<=result.limit&&result.finite&&result.same&&result.near);
  assert.equal(result.first,1);assert.equal(result.last,1);
});
