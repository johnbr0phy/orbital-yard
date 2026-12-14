const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
const {loadForge}=require('../../scripts/variety-lib.cjs');
const path=require('node:path');

test('the YT-1300 carries its glass, panels and recessed drive across both detail cuts',()=>{
  const f=loadForge(path.resolve(__dirname,'../..'),{fast:true});
  const {out:s,study}=f.forge({f:6,id:0,seed:42,hero:true});
  assert.equal(s.meta.klass,'YT-1300 LIGHT FREIGHTER');
  assert.equal(s.meta.length,34.75);
  assert.equal(s.meta.crew,2);
  assert.ok(study<6000&&s.mesh.tris<4500&&s.low.tris<s.mesh.tris);
  assert.equal(s.exhaust.length,9);
  for(const mesh of [s.mesh,s.low]){
    assert.deepEqual(new Set(mesh.bio),new Set([10,11,12,13,14,15,16,17,18,19]));
    const rim=[];
    for(let i=0;i<mesh.bio.length;i++)if(mesh.bio[i]===14)rim.push(mesh.v.subarray(i*3,i*3+3));
    for(const [x,y,z] of s.exhaust){
      // Each outlet lies halfway between the lips of the continuous arc.
      assert.ok(rim.some(p=>Math.hypot(p[0]-x,p[2]-z)<1e-4&&p[1]>y));
      assert.ok(rim.some(p=>Math.hypot(p[0]-x,p[2]-z)<1e-4&&p[1]<y));
    }
  }
});

test('explicit hero follow waits for arrival, respects manual views and clears on restart',()=>{
  const b=loadBattle();
  b.run('playDeal({...readDeal("42,24,6,5,-1,-1,6"),follow:6})');
  b.flush();
  b.run('followWhenReady()');
  assert.equal(b.run('sel'),null);
  b.step(4);
  b.run('followWhenReady()');
  assert.ok(b.run('ships[sel]?.race===6&&ships[sel].hero&&orb.chase&&orb.side>0&&watchMode==="follow"'));
  b.run('select(null);followRace=6;setWatchView("all");followWhenReady()');
  assert.ok(b.run('sel===null&&followRace===-1&&watchMode==="all"'));
  b.start(5,6,42,12);
  assert.equal(b.run('followRace'),-1);
});
