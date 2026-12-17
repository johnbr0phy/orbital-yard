const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('Federation ranks leave turning room in a large fleet and stay compact in a patrol',()=>{
  const b=loadBattle();
  // Model the independent berths in a large Federation launch. This exercises
  // both lane reservation and final bow spacing without building hundreds of meshes.
  const deploy=(side,seed,size)=>b.run(`(()=>{
    warSeed=${seed};sideRace=${side}?[11,10]:[10,11];squads=[];
    ships=Array.from({length:${size}+1},(_,id)=>{
      const other=id===${size},slen=other||!id?620:id<50?355+(id*31)%180:100+(id*17)%50;
      return {id,slen,side:other?1-${side}:${side},race:other?11:10,squad:-1,vao:true,
        band:2,hulls:other||!id?50:id<3?10:0,lag:0,exL:slen*.5,exY:slen*.07,exZ:slen*.18,x:0,y:0,z:0};
    });
    formTheSquadrons();clearTheCrownBows();spaceTheFleets();
    const line=ships.filter(s=>s.race===10&&s.slen>=180);
    const nearest=line.map(s=>Math.min(...line.filter(o=>s!==o).map(o=>Math.hypot(s.x-o.x,s.y-o.y,s.z-o.z))));
    const lanesOpen=line.every(s=>line.every(o=>s===o||Math.hypot(s.y-o.y,s.z-o.z)>450));
    const span=axis=>Math.max(...line.map(s=>s[axis]))-Math.min(...line.map(s=>s[axis]));
    const stack=Math.max(...line.map(s=>line.filter(o=>Math.hypot(s.x-o.x,s.y-o.y)<250).length));
    const nose=i=>Math.min(...ships.filter(s=>s.side===i).map(s=>(i?1:-1)*s.x-s.exL));
    const stationed=line.every(s=>s.stn&&s.stn[0]===s.x&&s.stn[1]===s.y&&s.stn[2]===s.z);
    return {lanesOpen,median:nearest.sort((a,b)=>a-b)[line.length>>1],depth:span('x'),height:span('y'),
      stack,gap:nose(1)+nose(0),stationed};
  })()`);
  for(const side of [0,1])for(const seed of [42,71]){
    const patrol=deploy(side,seed,15),armada=deploy(side,seed,94);
    assert.ok(patrol.median<500,JSON.stringify(patrol));
    assert.ok(armada.lanesOpen,'fore and aft offsets alone leave cruisers on a shared jump lane');
    assert.ok(armada.median>600&&armada.stack<=8,JSON.stringify(armada));
    assert.ok(armada.depth>1000&&armada.depth<2000&&armada.height>1800,JSON.stringify(armada));
    for(const result of [patrol,armada]){
      assert.ok(result.stationed,'the helm needs the final berth of each cruiser');
      assert.ok(Math.abs(result.gap-2400)<1.01,result.gap);
    }
  }
});
