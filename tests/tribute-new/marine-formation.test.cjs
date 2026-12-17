const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function checkAssaultRanks(size,seed,minCaps,maxStack){
  const b=loadBattle({cores:1,width:390,height:844,coarse:true});
  b.start(14,20,seed,size);
  const ships=b.run('ships');
  const line=ships.filter(s=>s.race===20&&s.steadyCapital);
  assert.ok(line.length>=minCaps&&line.some(s=>s.hulls===50)&&line.some(s=>s.hero));
  const median=values=>values.sort((a,b)=>a-b)[values.length>>1];
  const lane=s=>Math.hypot(s.exY,s.exZ)+s.exL*.15+24;
  const distances=line.map(s=>{
    assert.ok(s.stn&&s.stn[0]===s.x&&s.stn[1]===s.y&&s.stn[2]===s.z,'missing final helm station');
    return Math.min(...line.filter(o=>o!==s).map(o=>{
      const crossing=Math.hypot(s.y-o.y,s.z-o.z);
      assert.ok(crossing>lane(s)+lane(o)+60,'no turn clearance between jump corridors');
      return Math.hypot(s.x-o.x,crossing);
    }));
  });
  assert.ok(median(distances)>900,'capitals too tightly packed');
  // Check the actual side and overhead projections. Long rows can have
  // enough physical clearance and still collapse into a single silhouette.
  for(const axis of ['y','z']){
    const stacks=line.map(s=>line.filter(o=>Math.hypot(s.x-o.x,s[axis]-o[axis])<500).length);
    assert.ok(Math.max(...stacks)<=maxStack,'stacked capital silhouettes on '+axis);
  }
  const nose=s=>(s.side?1:-1)*s.x-Math.max(s.exL,s.slen*.5);
  const front=side=>Math.min(...ships.filter(s=>s.side===side).map(nose));
  assert.ok(Math.abs(front(0)+front(1)-2400)<1.01);
  assert.ok(median(line.map(nose))<2500,'barges left too far behind the fighter screen');
}

test('Marine assault ranks leave room to turn without delaying first contact',()=>{
  checkAssaultRanks(600,42,80,10);
});

test('a medium Marine line already needs staggered berths for its barges',()=>{
  checkAssaultRanks(96,71,15,5);
});
