const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function scene(reducedMotion=false){
  const b=loadBattle({width:390,height:844,reducedMotion});
  b.run(`
    cam.ex=cam.ey=cam.ez=0;rtH=844;sphereVis=()=>true;
    const bio={race:1,kind:'bio',x:20,y:0,z:-8000,vx:240,vy:0,vz:0,t0:3,ph:.8};
    const dart={race:25,payload:'missile',x:-20,y:0,z:-8000,vx:-530,vy:0,vz:0,t0:3};
    function shotGeometry(now){
      drawCoherentWeapons(now);
      return [...coherentGroups.values()].filter(g=>g.count).map(g=>{
        const v=g.outer;
        return {start:(v[0]+v[3])*.5,end:(v[6]+v[15])*.5,
          taper:g.tailScale,count:g.count,tint:packedGlow(g.col)};
      });
    }
  `);
  return b;
}
test('distant Shoal plasma and Affront darts trail their own illuminated tips',()=>{
  const b=scene();
  const result=b.run(`(()=>{
    plasmas=[bio];missiles=[dart];
    const state=JSON.stringify([bio,dart]),ribbons=shotGeometry(4);
    const caps=appendBoltHeads(4,[],0);
    return {caps,ribbons,points:Array.from(flPool.slice(0,14)),unchanged:state===JSON.stringify([bio,dart])};
  })()`);
  assert.equal(result.caps,2);
  assert.equal(result.ribbons.length,2);
  assert.ok(result.unchanged);
  for(const s of result.ribbons){
    const i=result.points.indexOf(s.end);
    assert.ok(i===0||i===7);
    assert.equal(result.points[i+6],s.tint);
    assert.equal(s.count,18);
    assert.ok(s.taper>0&&s.taper<1);
    const length=Math.sign(s.end)*(s.end-s.start);
    assert.ok(length>45&&length<=110);
  }
  assert.notEqual(result.ribbons[0].tint,result.ribbons[1].tint);
});

test('a short exposure respects launch time, pending rounds and reduced motion',()=>{
  const b=scene();
  b.run('plasmas=[bio,{...bio,pending:true},{...bio,dead:true},{...bio,t0:4.5}]');
  assert.equal(b.run('shotGeometry(2.9).length+appendBoltHeads(2.9,[],0)'),0);
  assert.equal(b.run('appendBoltHeads(3.01,[],0)'),1);
  const s=b.run('shotGeometry(3.01)[0]');
  assert.equal(s.count,18);
  assert.ok(Math.abs(s.start-(20-240*.01))<.001);
  const close=b.run('bio.z=-100;shotGeometry(4)[0]');
  const reduced=scene(true).run('plasmas=[bio];shotGeometry(4)[0]');
  assert.ok(close.start>0&&close.start<close.end);
  assert.equal(reduced.start,close.start);
});

test('full salvos reuse one ribbon batch per type and preserve other effects',()=>{
  const b=scene();
  const result=b.run(`(()=>{
    plasmas=Array(PAYLOAD_LIMITS.plasmas).fill(bio);
    missiles=Array(PAYLOAD_LIMITS.missiles).fill(dart);
    const first=shotGeometry(4),buffers=[...coherentGroups.values()].map(g=>g.outer);
    shotGeometry(4.1);
    const reused=[...coherentGroups.values()].every((g,i)=>g.outer===buffers[i]);
    mines=[{x:1,y:2,z:3,ph:0,race:1}];
    const limit=flPool.length/7;
    flPool[0]=27;
    const next=appendBoltHeads(4,[],limit-3),end=appendMineBeacons(4,[],next);
    return {reused,groups:first.length,limit,next,end,kept:flPool[0],last:flPool.at(-2)};
  })()`);
  assert.ok(result.reused&&result.groups===2);
  assert.equal(result.kept,27);
  assert.equal(result.next,result.limit-1);
  assert.equal(result.end,result.limit);
  assert.equal(result.last,39);
});
