const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('visible hulls and tumbling wrecks use the same airflow at render time and clear the next draw',()=>{
  const b=loadBattle();b.start(5,6,42,12);
  b.run(`endIntro();warT0=0;battleTime=70;warClock.setRate(0);
    for(const s of ships)Object.assign(s,{arr:true,grace:false,delay:0,x:40000+3000*s.id,y:0,z:0});
    var [cap,other]=ships.filter(s=>s.hullMesh&&!s.titan);
    Object.assign(cap,{x:0,y:0,z:0,yaw:.55,bodyQ:null});
    Object.assign(other,{x:0,y:0,z:0,yaw:.92,bodyQ:null,dax:[1,0,0],dang:.5,dvx:0,dvy:0,dvz:0});
    disableHull(other,0);other.dead=true;var junk=wrecks[0];junk.ang=.82;
    var airTest={heat:.8,speed:88,density:.1,stress:.05,flow:[0,-1,0]},uniforms=[];
    entryState=(o,t)=>o===cap||o===junk?airTest:null;
    gl.uniform4f=(loc,...data)=>{if(loc===SU.plasma)uniforms.push(data)};
    sphereVis=()=>true;frame(1000);`);
  assert.ok(b.run('entryWakes.length===2&&entryWakes[0].o===cap&&entryWakes[1].o===junk'));
  assert.deepEqual(JSON.parse(b.run('JSON.stringify(uniforms)')),[[0,-1,0,.8],[0,0,0,0],[0,-1,0,.8],[0,0,0,0]]);
  b.run('airTest=null;uniforms=[];frame(1033)');
  assert.ok(b.run('!uniforms.length&&!entryWakes.length'));
});

function stripScene(options={}){
  const b=loadBattle(options);
  b.run(`warT0=0;Object.assign(cam,{ex:0,ey:0,ez:500});
    var vTest=[100,15,0,100,-3,13,91,12,-16],idxTest=[0,1,2],
      liveTest={id:3,x:2,y:3,z:4,yaw:.62,roll:.55,slen:220,race:0,hullMesh:{v:vTest,i:idxTest}},
      wreckTest={uid:7,x:15,y:16,z:-22,yaw:-.17,rad:110,ax:[1,0,0],ang:.71,v:vTest,i:idxTest},
      qTest={heat:1,speed:90,density:.6,stress:0,flow:[.6,-.8,0]};
    entryState=(o,t)=>qTest;
    function sampleTest(o,t=80,n=1){
      entryWakes.length=0;
      for(let i=0;i<n;i++)paintPlasma(o,entryState(o,t));
      const out=trailVertices.subarray(0,atmosphericTrails(trailVertices,0,t,.001));
      if(!out.length)return null;
      const middle=i=>[0,1,2].map(d=>(out[i+d]+out[i+d+8])*.5);
      const head=middle(16),direction=V.sub(head,middle(0));
      const attached=[0,3,6].some(i=>{
        const p=gunWorld(o.uid!=null?{...o,debris:o}:o,vTest.slice(i,i+3),t,o.uid!=null);
        return V.len(V.sub(head,p))<.001;
      });
      return {length:V.len(direction),dot:V.dot(V.norm(direction),qTest.flow),attached,
        gain:out[23],count:out.length,finite:out.every(Number.isFinite)};
    }`);
  return b;
}

test('streaks stay on rotating vertices, stream downwind and fade as the metal cools or air thins',()=>{
  const b=stripScene();
  for(const name of ['liveTest','wreckTest']){
    const a=b.run(`sampleTest(${name})`);
    assert.ok(a.attached&&a.finite&&a.dot>.99999);
  }
  const fast=b.run('sampleTest(liveTest)');
  const slow=b.run('qTest.speed=45;sampleTest(liveTest)');
  const cool=b.run('qTest.heat=.45;sampleTest(liveTest)');
  assert.ok(fast.length>slow.length&&slow.length>cool.length&&fast.gain>slow.gain&&slow.gain>cool.gain);
  assert.equal(b.run('qTest.density=0;sampleTest(liveTest)'),null);
  assert.equal(b.run('qTest.density=1;qTest.speed=0;sampleTest(wreckTest)'),null);
});

test('high speed and many fragments respect the shared buffer and reduced motion limits',()=>{
  for(const [options,limit] of [[{},384],[{width:390,coarse:true},112],[{reducedMotion:true},40]]){
    const b=stripScene(options);
    const many=b.run('qTest.speed=50000;qTest.stress=1;sampleTest(wreckTest,700,200)');
    assert.ok(many.finite&&many.count>0&&many.count<=48*limit&&many.length<=240);
    assert.equal(b.run('atmosphericTrails(new Float32Array(47),0,700,.001)'),0);
    if(options.reducedMotion)assert.deepEqual(b.run('sampleTest(wreckTest,900,200)'),many);
  }
});

test('thin air lights the leading vertex and swaps ends with the wind',()=>{
  const b=stripScene();
  b.run(`Object.assign(liveTest,{yaw:0,roll:0});
    liveTest.hullMesh={v:[140,3,0,35,-9,21,-107,11,-2],i:idxTest};
    Object.assign(qTest,{heat:.6,speed:1650,density:.0039,stress:.076,flow:[1,0,0]});
    var shockTest;
    gl.uniform2f=(loc,...data)=>{if(loc===SU.shock)shockTest=data};`);
  const bow=b.run('sampleTest(liveTest)');
  assert.ok(bow.finite&&bow.gain>.2&&bow.count>48*30);
  assert.ok(b.run('entryWakes[0].tip[0]===140&&Math.abs(shockTest[0]*140-1)<1e-6'));
  const stern=b.run('qTest.flow=[-1,0,0];qTest.heat=.4;qTest.density=.0007;sampleTest(liveTest)');
  assert.ok(stern.finite&&stern.gain<bow.gain&&stern.gain>0);
  assert.ok(b.run('entryWakes[0].tip[0]===-107&&Math.abs(shockTest[0]*107-1)<1e-6'));
});
