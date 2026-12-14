const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('both combatants and the war seed select a repeatable approach and entry order',()=>{
  const b=loadBattle();
  const result=b.run(`(()=>{
    const families=new Set(),waves=new Set(),shapes=new Set(),order=new Set();
    let opponents=0;
    for(let race=0;race<RACE_DEFS.length;race++){
      const fleet=new Set();
      for(let seed=0;seed<32;seed++){
        sideRace=[race,(race+1)%RACE_DEFS.length];warSeed=seed;
        const plan=openingPlan(0),signature=JSON.stringify(plan);
        if(signature!==JSON.stringify(openingPlan(0)))throw new Error("unstable launch");
        const wing=[-1,-.5,0,.5,1].map(z=>Math.round(openingStation(plan,0,z*800,800)[0]/plan.reach*100));
        shapes.add(wing.join());families.add(plan.shape);fleet.add(plan.shape);
        waves.add(plan.wave);order.add(plan.screenFirst);
        sideRace[1]=(race+2)%RACE_DEFS.length;
        if(openingPlan(0).shape!==plan.shape)opponents++;
      }
      if(fleet.size<3)throw new Error("fleet lacks distinct formations: "+race);
    }
    return [families.size,waves.size,shapes.size,order.size,opponents];
  })()`);
  assert.ok(result[0]>=7&&result[1]===4&&result[2]>=10&&result[3]===2&&result[4]>400,JSON.stringify(result));
});

test('real launches preserve jump corridors, squad cohesion, nose clearance and repeatability',()=>{
  const b=loadBattle();
  const launch=(a,c,seed)=>{
    b.start(a,c,seed,48);
    const result=b.run(`(()=>{
      const r=s=>Math.hypot(s.exY||5,s.exZ||5)+(s.exL||10)*.15+24;
      let conflicts=0;
      for(const s of ships)for(const o of ships)if(s.id>o.id&&s.side===o.side&&Math.hypot(s.y-o.y,s.z-o.z)+.001<r(s)+r(o))conflicts++;
      const nose=side=>Math.min(...ships.filter(s=>s.side===side).map(s=>(side?1:-1)*s.x-s.exL));
      const together=squads.filter(q=>!q.hero&&q.role!=="ambush").every(q=>{
        const t=q.mem.map(id=>ships[id].delay);
        return Math.max(...t)-Math.min(...t)<.5;
      });
      return {conflicts,together,gap:nose(0)+nose(1),signature:JSON.stringify(ships.map(s=>[s.x,s.y,s.z,s.delay]))};
    })()`);
    assert.equal(result.conflicts,0);
    assert.ok(result.together);
    assert.ok(Math.abs(result.gap-2400)<1.01,result.gap);
    return result.signature;
  };
  const first=launch(6,7,42);
  assert.equal(launch(6,7,42),first);
  assert.notEqual(launch(6,7,71),first);
  launch(8,12,2026);
});
