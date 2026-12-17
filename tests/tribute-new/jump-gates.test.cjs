const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function view(options){
  const b=loadBattle(options);
  b.run(`
    warT0=0;rtH=720;cam.ex=120;cam.ey=0;cam.ez=560;
    var hull={id:0,x:10,y:21,z:100,race:7,slen:180,exY:97,exZ:41,yaw:.7,roll:.4,pitch:.3,
      seed:81,vao:{},hero:true,arr:false,delay:1};
    ships=[hull];sphereVis=()=>true;
    var uploads=[],draws=[];
    gl.bufferData=(mode,data)=>uploads.push([...data]);
    gl.drawArraysInstanced=(mode,first,n,count)=>draws.push({n,count});
  `);
  return b;
}

test('a jump opens ahead of time, stays fixed in 3D as its hull banks, and disappears after closure',()=>{
  const b=view();
  b.run(`
    drawJumpGates(.1,[]);drawJumpGates(.8,[]);
    hull.arr=true;arrivalEffect(hull,1);
    var g=hull.gate;
    var delta=V.sub([hull.x,hull.y,hull.z],g.center);
    hull.x+=610;hull.roll=-1;hull.yaw=2;cam.ez=-500;
    drawJumpGates(1.45,[]);drawJumpGates(2.8,[]);
  `);
  assert.ok(b.run('!flashes.length&&draws.length===2&&uploads[0][3]<0&&uploads[1][3]>0'));
  assert.ok(b.run('V.dot(delta,g.f)>107&&Math.abs(V.dot(delta,g.r))<1e-6&&Math.abs(V.dot(g.u,g.f))<1e-6'));
  assert.ok(b.run('uploads[0].every((v,i)=>i===3||i===19||v===uploads[1][i])&&g.radius>Math.hypot(97,41)'));
  b.run('replayState={};drawJumpGates(1.45,[])');
  assert.ok(b.run('JSON.stringify(uploads[1])===JSON.stringify(uploads[2])'));
});

test('jump, rift, conduit and web crossings have independent geometry in both directions',()=>{
  for(const [race,kind] of [[7,1],[9,1],[8,2],[12,3],[17,4],[21,2],[24,1],[25,2],[27,5]]){
    const b=view();
    const info=b.run(`(()=>{
      hull.race=${race};hull.arr=true;arrivalEffect(hull,1);drawJumpGates(1.1,[]);
      departureEffect(hull,4,'jump');drawJumpGates(4.2,[]);
      return [uploads[0][15],uploads[1][15],flashes.length,uploads.flat().every(Number.isFinite)];
    })()`);
    assert.deepEqual([...info],[kind,-kind,0,true]);
  }
});

test('Vogon hyperspace uses the same amber on the shock front and both streaks',()=>{
  const b=view({coarse:true});
  b.run(`
    hull.race=26;hull.arr=true;arrivalEffect(hull,1);drawHyperspace(1.1,[]);
    departureEffect(hull,4,'jump');drawJumpGates(4.2,[]);
  `);
  assert.equal(b.run('draws.length'),1);
  assert.ok(b.run('uploads[0].every(Number.isFinite)&&uploads[0][16]===1&&uploads[0][17]>.5&&uploads[0][18]<.1'));
  assert.ok(b.run('streaks.length===2&&streaks.every(q=>q.col.every((c,i)=>Math.abs(c-uploads[0][16+i])<1e-5))'));
});

test('each First One keeps its own iris as flight resumes',()=>{
  const b=view({coarse:true});
  const info=b.run(`(()=>{
    const colors=new Set();
    for(let fo=0;fo<8;fo++){
      const s={...hull,fo,race:17,arr:true,grace:true};
      ships=[s];arrivalEffect(s,1);
      const fixed=JSON.stringify(s.gate);
      s.grace=false;s.yaw+=.08;s.x+=6;
      drawJumpGates(1.35,[]);
      colors.add(uploads.at(-1).slice(16,19).join());
      if(!crossingGate(s,1.35)||driveCenter(s,1.85)!==s||fixed!==JSON.stringify(s.gate))return null;
    }
    return [colors.size,draws.length,flashes.length,streaks.length,uploads.every(row=>row[15]===4)];
  })()`);
  assert.deepEqual([...info],[8,8,0,0,true]);
});

test('mass crossings bound instance counts, give the selected ship priority and honour reduced motion',()=>{
  for(const coarse of [false,true]){
    const b=view({coarse});
    b.run(`
      ships=Array.from({length:600},(_,id)=>({...hull,id,x:id,arr:true}));
      for(const s of ships)arrivalEffect(s,1);
      sel=599;drawJumpGates(1.4,[]);
    `);
    assert.equal(b.run('draws.length'),1);
    assert.equal(b.run('draws[0].count'),coarse?9:24);
    assert.ok(b.run('gateBatch.some(q=>q.g.id===sel)&&uploads[0].every(Number.isFinite)'));
  }
  const reduced=view({reducedMotion:true});
  assert.ok(reduced.run("arrivalEffect(hull,1);departureEffect(hull,1,'jump');drawJumpGates(1.4,[]);!draws.length&&!hull.gate&&!flashes.length"));
});
