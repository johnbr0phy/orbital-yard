const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

// Capture real instance buffers and state changes. Pixel checks require WebGL.
const setup=`
  rtH=720;cam.ex=cam.ey=0;cam.ez=1500;sphereVis=(_,x)=>x>=0;
  gl.CULL_FACE=2;gl.BLEND=3;gl.DEPTH_TEST=4;
  const enabled=new Set([gl.DEPTH_TEST,gl.CULL_FACE]),calls=[];
  let write=true,buffer;
  gl.isEnabled=k=>enabled.has(k);gl.disable=k=>enabled.delete(k);gl.enable=k=>enabled.add(k);
  gl.depthMask=k=>{write=k};
  gl.bufferSubData=(_,offset,data,first,n)=>{buffer=Array.from(data.slice(first,first+n));};
  gl.drawElementsInstanced=(_,indices,type,offset,n)=>{
    calls.push({indices,n,buffer,depth:enabled.has(gl.DEPTH_TEST),blend:enabled.has(gl.BLEND),
      cull:enabled.has(gl.CULL_FACE),write});
  };
  function paint(time,events=flashes){
    const points=collectBlasts(events,time,[]);
    drawBlasts(mat(),[cam.ex,cam.ey,cam.ez],null);
    return points;
  }
`;

test('blast geometry tracks drifting events, replays identically and leaves other flashes intact',()=>{
  const b=loadBattle();
  const r=b.run(`(()=>{
    ${setup}
    bc.ring={};
    flash(10,1,5,2,80,2,[40,12,-24]).seed=2.25;
    flash(-1000,0,0,2,150,4);
    flash(120,0,0,4,200,11);
    flash(17,18,19,2,40,16);
    const snapshot=JSON.parse(JSON.stringify(bc.flashLog));
    Math.random=()=>{throw Error('unexpected draw from the random sequence')};
    const points=paint(2.25),mark=Array.from(flPool.slice(0,6));
    paint(2.55);replayState={};paint(2.25,snapshot);
    return {points,mark,calls,unchanged:JSON.stringify(bc.flashLog)===JSON.stringify(snapshot),
      restored:write&&enabled.has(gl.CULL_FACE)&&!enabled.has(gl.BLEND)&&enabled.has(gl.DEPTH_TEST)};
  })()`);
  assert.equal(r.points,1);
  assert.deepEqual([...r.mark],[17,18,19,2,40,16]);
  assert.equal(r.calls.length,3);
  assert.ok(r.calls.every(c=>c.n===1&&c.buffer.length===16&&c.depth&&c.blend&&!c.cull&&!c.write));
  assert.deepEqual([...r.calls[0].buffer.slice(0,3)],[20,4,-1]);
  assert.ok(r.calls[1].buffer[3]>r.calls[0].buffer[3]);
  assert.deepEqual(r.calls[0].buffer,r.calls[2].buffer);
  assert.ok(r.unchanged&&r.restored);
});

test('explosion storms cap instance counts, detail and projected area on desktop and touch',()=>{
  for(const coarse of [false,true]){
    const b=loadBattle({coarse});
    const r=b.run(`(()=>{
      ${setup}
      for(let i=0;i<MAX_FLASHES;i++)flash(i,0,0,0,80,2);
      flash(0,0,0,0,170,2);
      paint(.2);
      const first=calls.splice(0);
      for(const f of flashes)f.size=3600;
      paint(.2);
      return {first,close:calls,compact:modestBlasts()};
    })()`);
    assert.equal(r.compact,coarse);
    assert.equal(r.first.length,2);
    assert.equal(r.first[0].n,coarse?5:16);
    assert.equal(r.first[0].n+r.first[1].n,coarse?64:160);
    assert.ok(r.first[0].indices>r.first[1].indices);
    assert.ok(r.first[0].buffer[3]>r.first[0].buffer[19],'largest projected blast gets detailed geometry');
    assert.ok(r.first.every(c=>c.buffer.length===c.n*16&&c.buffer.every(Number.isFinite)));
    assert.equal(r.close.length,1);
    assert.equal(r.close[0].n,coarse?2:3,'screen-filling bursts exhaust the fill budget early');
  }
});

test('ion impact and muzzle share a recorded cue, reduced motion omits ejecta and the second pulse',()=>{
  for(const reducedMotion of [false,true]){
    const b=loadBattle({reducedMotion});
    const r=b.run(`(()=>{
      ${setup}
      cam.ez=410;
      const s={id:0,side:0,race:5,x:0,y:0,z:0,slen:80,yaw:0,guns:[[24,0,0]],arr:true};
      ships=[s];
      const lock={point:[300,40,12],radius:135,muz:[24,0,0]};
      fireIonFrom(s,0,2,lock);
      lock.point[0]=700;
      const points=paint(2.26);
      return {calls,points,count:flashes.length,quiet:blastRenderer.quiet,
        detail:blastRenderer.detail,tip:flashes[0].wave.tip};
    })()`);
    assert.equal(r.count,1);
    assert.equal(r.points,0);
    assert.deepEqual([...r.tip],[300,40,12]);
    assert.equal(r.calls[0].indices,reducedMotion?r.quiet:r.detail);
    assert.equal(r.calls[0].n,reducedMotion?1:2);
    assert.ok(r.calls[0].buffer.every(Number.isFinite));
    if(!reducedMotion)assert.deepEqual([...r.calls[0].buffer.slice(0,3)],[300,40,12]);
  }
});

test('a front collapses or expands along its recorded axis through pauses and changes of view',()=>{
  const b=loadBattle();
  const r=b.run(`(()=>{
    ${setup}
    const s={id:0,side:0,race:17,x:0,y:0,z:0,slen:160,yaw:0,foCharge:{target:0},meta:{desig:'Ancient'}};
    ships=[s];
    function sample(kind){
      flashes=[];foRelease(s,[400,125,-90],3,kind);
      const first=flashes[0];
      paint(3.09,[first]);const start=calls.at(-1).buffer;
      paint(3.31,[first]);const end=calls.at(-1).buffer;
      cam.ex=1400;cam.ez=0;paint(3.09,[first]);cam.ex=0;cam.ez=1500;
      return {start,end,orbit:calls.at(-1).buffer};
    }
    return [sample(1),sample(2)];
  })()`);
  assert.ok(r[0].start[3]>r[0].end[3]);
  assert.ok(r[1].start[3]<r[1].end[3]);
  for(const {start,orbit} of r){
    assert.deepEqual(start.slice(0,6),orbit.slice(0,6));
    assert.deepEqual(start.slice(12,16),orbit.slice(12,16));
    assert.ok(Math.abs(Math.hypot(...start.slice(12,15))-1)<1e-5);
  }
});
