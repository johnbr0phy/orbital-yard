const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function scene(options){
  const b=loadBattle(options);
  b.run(`
    rtH=720;cam.ex=cam.ey=0;cam.ez=3500;sphereVis=(_,x)=>x>=0;
    gl.CULL_FACE=2;gl.BLEND=3;gl.DEPTH_TEST=4;
    const enabled=new Set([gl.DEPTH_TEST,gl.CULL_FACE]),shots=[];
    let write=true,buffer;
    gl.isEnabled=k=>enabled.has(k);gl.disable=k=>enabled.delete(k);gl.enable=k=>enabled.add(k);
    gl.depthMask=k=>{write=k};
    gl.bufferSubData=(_,offset,data,first,n)=>{buffer=Array.from(data.slice(first,first+n));};
    gl.drawElementsInstanced=(_,indices,type,offset,n)=>{
      shots.push({indices,n,buffer,depth:enabled.has(gl.DEPTH_TEST),blend:enabled.has(gl.BLEND),
        cull:enabled.has(gl.CULL_FACE),write});
    };
    const ray={a:[2,4,6],b:[3002,50,-84],race:17,ancient:true,coherent:true,
      foId:0,t0:10,life:1,wid:70,col:[.7,.88,1]};
    function paint(t){drawAncientColumns(t,[],mat(),[0,0,3500],null);}
  `);
  return b;
}

test('Rift cascade uses pinned endpoints, draws only once and leaves opaque depth intact',()=>{
  const b=scene();
  const shots=b.run(`
    beams=[{...ray,foColumn:0},{...ray,foColumn:2,t0:12},{...ray,foColumn:4,t0:8},
      {...ray,foColumn:5,b:ray.a},{...ray,foColumn:3,b:[-4000,0,0]},{...ray,wid:8}];
    Math.random=()=>{throw Error('rendering changed the random sequence')};
    paint(10.1);paint(10.35);paint(10.1);
    beams[0].a[0]=15;beams[0].b[1]=43;paint(10.1);
    drawCoherentWeapons(10.1);
    shots
  `);
  assert.equal(shots.length,4);
  assert.ok(shots.every(c=>c.depth&&c.blend&&!c.cull&&!c.write&&c.n===1&&c.buffer.length===24));
  assert.deepEqual(shots[0].buffer,shots[2].buffer);
  assert.ok(shots[1].buffer[20]>shots[0].buffer[20]);
  assert.equal(shots[3].buffer[0],15);
  assert.equal(shots[3].buffer[5],43);
  assert.equal(b.run('[...coherentGroups.values()].reduce((n,g)=>n+g.count,0)'),18);
  assert.ok(b.run('write&&enabled.has(gl.CULL_FACE)&&!enabled.has(gl.BLEND)&&enabled.has(gl.DEPTH_TEST)'));
});

test('overlapping windup refreshes use the newest aim and keep all three First Light satellites',()=>{
  const b=scene();
  const [a,c,d,e]=b.run(`
    const oldLock={...ray,foWindup:0,life:.17,progress:.44};
    const newLock={...oldLock,t0:10.12,progress:.5,b:[4400,250,8]};
    beams=[oldLock,newLock];paint(10.15);
    beams.reverse();paint(10.15);
    beams=[{...newLock,foWindup:5,t0:10.5},{...ray,foColumn:5,wid:135}];
    for(let i=0;i<3;i++)beams.push({...ray,foColumn:5,foSatellite:true,wid:58,b:[3200,40*i,75*i]});
    paint(10.6);beams.reverse();paint(10.6);
    shots
  `);
  assert.equal(a.n,1);
  assert.equal(a.buffer[4],4400);
  assert.equal(a.buffer[21],-1);
  assert.ok(a.buffer[22]>.5&&a.buffer[22]<.52);
  assert.deepEqual(a.buffer,c.buffer);
  assert.equal(d.n,4);assert.equal(e.n,4);
  assert.ok(e.buffer[21]>=0&&d.buffer[21]>=0);
  assert.ok(d.buffer[3]>d.buffer[27]&&d.buffer[19]>d.buffer[43]);
  assert.deepEqual([1,2,3].map(i=>d.buffer[i*24+5]),[0,40,80]);
});

test('all eight signatures have distinct tints and bounded geometry on touch and reduced motion',()=>{
  for(const options of [{},{coarse:true},{reducedMotion:true}]){
    const b=scene(options);
    const [a,c]=b.run(`
      beams=Array.from({length:25},(_,i)=>({...ray,foColumn:i%8,foId:i}));
      beams.unshift({...ray,foWindup:2,foId:33},{...ray,foColumn:5,foSatellite:true});
      paint(10.1);paint(10.3);
      shots
    `);
    const small=options.coarse||options.reducedMotion;
    assert.equal(a.n,small?6:12);
    assert.ok(a.indices/3<=(small?1500:5400));
    assert.ok(a.buffer.every(Number.isFinite));
    const colours=new Set();
    for(let i=0;i<a.n;i++){
      assert.equal(a.buffer[i*24+7],i%8);
      colours.add(a.buffer.slice(i*24+16,i*24+19).join(','));
    }
    assert.equal(colours.size,Math.min(8,a.n));
    assert.equal(a.buffer[23],options.reducedMotion?1:0);
    assert.equal(a.buffer[20]===c.buffer[20],!!options.reducedMotion);
    assert.equal(a.buffer[19]<.6,!!options.reducedMotion);
  }
});
