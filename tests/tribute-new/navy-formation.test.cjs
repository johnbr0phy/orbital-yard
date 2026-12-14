const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('guard arks and hive carriers have separate jump lanes and independent command',()=>{
  const b=loadBattle();
  for(const [a,c,seed,n] of [[13,21,42,48],[21,13,71,150]]){
    b.start(a,c,seed,n);
    const result=b.run(`(()=>{
      const radius=s=>Math.max(spreadRad(s),Math.hypot(s.exY||5,s.exZ||5)+(s.exL||10)*.15+24);
      let conflicts=0;
      for(const s of ships)for(const o of ships){
        if(s.id>=o.id||s.side!==o.side)continue;
        if(Math.hypot(s.y-o.y,s.z-o.z)+.001<radius(s)+radius(o))conflicts++;
      }
      const heroes=ships.filter(s=>s.hero);
      const bronze=ships.filter(s=>s.race===13&&s.hulls);
      return {conflicts,arks:new Set(bronze.map(s=>s.meta.klass)).size,command:heroes.every(s=>squads[s.squad].mem.length===1&&(s.slen<300||s.steadyCapital)),
        ranks:bronze.every(s=>s.y===bronze[0].y&&s.yaw===bronze[0].yaw),
        stations:ships.every(s=>!s.stn||s.stn.every((v,i)=>v===[s.x,s.y,s.z][i]))};
    })()`);
    assert.equal(result.conflicts,0);
    assert.equal(result.arks,3);
    assert.ok(result.command&&result.ranks&&result.stations,JSON.stringify(result));
  }
});

test('the screen settles into airborne formations and engages',()=>{
  const b=loadBattle();
  b.start(13,21,42,48);
  b.step(7);
  assert.ok(b.run('ships.every(s=>s.arr)&&[13,21].every(r=>squads.some(q=>q.race===r&&q.mem.length>1&&q.fm?.phase==="CRUISE"))'));
  b.step(5);
  assert.ok(b.run('ships.some(s=>s.lastFire>0)&&ships.every(s=>[s.x,s.y,s.z,s.yaw].every(Number.isFinite))'));
});
