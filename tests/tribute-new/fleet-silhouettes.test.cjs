const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('distant wings retain area and perspective without changing near scale or pulsing under load',()=>{
  const b=loadBattle({width:390,height:844});
  b.run(`function apparent(px,race){
    const s={slen:14,meta:{beam:22,height:4},race};
    return px*fleetHullScale(s,22*844/(px*.942),844);
  }`);
  for(const race of [1,5,25]){
    const values=b.run('Array.from({length:600},(_,i)=>apparent((i+1)/20,'+race+'))');
    assert.ok(values[0]<1&&values[39]>7&&values[599]===30);
    assert.ok(values.every((v,i)=>Number.isFinite(v)&&(!i||v>values[i-1])));
  }
  assert.ok(b.run('const span=apparent(2,1);rtH=490;renderScale=.58;dpr=2;apparent(2,1)===span'));
});

test('Shoal relief strengthens the low detail spine with the same triangles and an untouched source model',()=>{
  const b=loadBattle();
  const stats=b.run(`(()=>{
    const body={parts:[CAP([0,0,0],[8,0,0],.32),TUB([8,0,0],[12,0,0],.28,.02)],
      bb:[[0,-1,-1],[12,1,1]],triK:1};
    const before=JSON.stringify(body),a=shipMeshQ(body,.12),b=shipMeshQ({...body,relief:.31},.12);
    const height=m=>Math.max(...m.t.filter((v,i)=>i%3===1).map(Math.abs));
    return {same:JSON.stringify(body)===before,original:a.tris,coarse:b.tris,ratio:height(b)/height(a)};
  })()`);
  assert.ok(stats.same&&stats.original>0&&stats.original===stats.coarse);
  assert.ok(stats.ratio>1.5&&stats.ratio<2.5);
});

test('the hull, engine and wake share the same enlarged stern while history stays in physical metres',()=>{
  const b=loadBattle({width:390,height:844});
  const q=b.run(`(()=>{
    warT0=-10;battleTime=1.1;rtH=844;
    const s={id:0,seed:0,x:0,y:2,z:0,yaw:0,v:120,race:25,engineBurn:1,slen:20,meta:{klass:'Scout'},
      arr:true,vao:true,exhaust:[[-9,0,-2,1]]};
    ships=[s];sphereVis=()=>true;
    for(let i=0;i<12;i++){s.x=i*12;simFrame=i*TRAIL.every;stepTrails(i*.1);}
    s.x+=2;Object.assign(cam,{ex:s.x,ey:2,ez:9000});
    const history=JSON.stringify(s.trail.data),scale=s.hullScale=fleetHullScale(s,9000,844);
    const far=distantShips();
    registerDistantHull(s,{v:new Float32Array(9),i:new Uint32Array([0,1,2])});
    s.farHull.members.push(s);far.count=1;drawDistantShips(frameVP,1.1);
    burnCount=0;queueFleetBurn(s,s,9000,1.1);
    drawTrails(1.1+1/60,[]);
    const head=[0,1,2].map(k=>(trailVertices[k+16]+trailVertices[k+24])*.5);
    const stern=[s.x-9*scale,s.y,s.z-2*scale];
    return {scale,meshScale:far.data[3],physical:s.x===134&&s.slen===20&&history===JSON.stringify(s.trail.data),
      lamp:V.len(V.sub(stern,fleetBurns)),wake:V.len(V.sub(stern,head)),aft:(trailVertices[0]+trailVertices[8])*.5<head[0],
      power:fleetBurns[3],radius:fleetBurns[11]};
  })()`);
  assert.ok(q.scale>3&&Math.abs(q.scale-q.meshScale)<.0001&&q.physical,JSON.stringify(q));
  assert.ok(q.lamp<.001&&q.wake<.001&&q.aft,JSON.stringify(q));
  assert.ok(q.power>0&&q.power<.4&&q.radius<.75);
});
