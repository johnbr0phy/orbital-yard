const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function scene(){
  const b=loadBattle({modules:true});
  b.run(`
    bc.ring=RP.createRing({maxShips:1,maxSegments:1});
    const pilot={id:0,x:0,y:0,z:0,vao:{},dead:false};
    const slab={uid:0,src:0,t0:0,vao:{},gone:false};
    ships=[pilot];wrecks=[slab];
    function recordPass(t,heat,flow=[1,0,0]){
      battleTime=t;
      pilot.x=t*2;
      pilot.entry=slab.entry=heat==null?null:{heat,flow,speed:t*100,stress:heat/2,density:heat/4};
      Object.assign(slab,{x:t*t,y:3*t,z:-t*t,vx:2*t,vy:3,vz:-2*t,ang:t/2,spin:1/(1+t)});
      rememberEntry(slab,t);rememberEntry(pilot,t);
      bc.ring.record(t,ships,()=>true,[]);
    }
    function seek(t,clip=null){
      replayState={t,clip};replayApply();
      try{return JSON.stringify([slab.x,slab.y,slab.z,slab.vx,slab.vy,slab.vz,slab.ang,slab.spin,
        slab.entry,pilot.x,pilot.entry]);}
      finally{replayRestore();replayState=null;}
    }
  `);
  return b;
}

test('seeking restores recorded wreck motion and atmospheric flow without changing the live objects',()=>{
  const b=scene();
  b.run(`
    recordPass(0,null);recordPass(1,.25);recordPass(2,.75,[0,1,0]);recordPass(3,null);
    recordPass(4,.125);
    const live=slab.entry,before=JSON.stringify([slab,pilot]);
  `);
  const pose=JSON.parse(b.run('seek(1.5)'));
  assert.deepEqual(pose.slice(0,7),[2.5,4.5,-2.5,3,3,-3,.75]);
  assert.ok(Math.abs(pose[7]-(.5+1/3)/2)<1e-6);
  const entry=pose[8];
  assert.equal(entry.heat,.5);
  assert.deepEqual([entry.speed,entry.stress,entry.density],[150,.25,.125]);
  assert.ok(Math.abs(entry.flow[0]-Math.SQRT1_2)<1e-6&&Math.abs(entry.flow[1]-Math.SQRT1_2)<1e-6);
  assert.equal(pose[9],3);
  assert.deepEqual(pose[10],entry);
  for(const t of [3.5,3,.5,0]){
    const cold=JSON.parse(b.run(`seek(${t})`));
    assert.equal(cold[8],null);
    assert.equal(cold[10],null);
  }
  assert.ok(b.run('before===JSON.stringify([slab,pilot])&&slab.entry===live&&pilot.entry===live'));
});

test('a highlight keeps the relevant flight history after both rolling buffers wrap',()=>{
  const b=scene();
  b.run(`
    for(let i=0;i<=900;i++)recordPass(i/30,i/1200);
    captureClip({type:'capitalKill',ship:0,t:26,x:0,y:0,z:0});
    const clip=bc.reel.clips[0],saved=seek(22,clip);
    for(let i=901;i<=2100;i++)recordPass(i/30,.9);
  `);
  assert.ok(b.run('clip.start<=22&&clip.end>=22&&bc.ring.range()[0]>22'));
  assert.ok(b.run('entryHistory.get(slab).n===ENTRY_FRAMES&&clip.entries.get(slab).n<ENTRY_FRAMES/2'));
  assert.ok(b.run('seek(22,clip)===saved'));
  const shot=JSON.parse(b.run('saved'));
  assert.equal(shot[0],484);
  assert.ok(Math.abs(shot[8].heat-.55)<1e-6);
  assert.deepEqual(shot[8],shot[10]);
  for(const t of [50,64,69.5,70])assert.equal(JSON.parse(b.run(`seek(${t})`))[0],t*t);
});

test('cold gravity, an unchanged timestamp, and a disabled replay recorder need no heat',()=>{
  const b=scene();
  b.run(`
    recordPass(1,null);recordPass(1,null);recordPass(2,null);recordPass(3,null);
    const spare={...slab};
    {const ring=bc.ring;bc.ring=null;rememberEntry(spare,3);bc.ring=ring;}
  `);
  assert.ok(b.run('entryHistory.get(slab).n===3&&!entryHistory.has(pilot)&&!entryHistory.has(spare)'));
  assert.deepEqual(JSON.parse(b.run('seek(2)')).slice(0,7),[4,6,-4,4,3,-4,1]);
});

test('a distant wreck coasts from the nearest edge of its pass and retains small movements',()=>{
  const b=scene();
  b.run(`
    Object.assign(slab,{x:10000000.125,y:0,z:0,vx:.25,vy:0,vz:0});
    rememberEntry(slab,1);
    slab.x+=.125;slab.vx=-.125;rememberEntry(slab,2);
    slab.x=-99;slab.vx=-99;battleTime=10;
  `);
  for(const [t,x] of [[0,9999999.875],[1.5,10000000.1875],[3,10000000.125]]){
    assert.equal(JSON.parse(b.run(`seek(${t})`))[0],x);
    assert.ok(b.run('slab.x===-99&&slab.vx===-99'));
  }
});
