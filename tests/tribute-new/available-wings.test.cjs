const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
function plans(a,b,seed,size,force){
  const w=loadBattle();
  w.run(`pickMain=[${a},${b}];pickAlly=[-1,-1];perFleet=${size};warSeed=${seed};
    (${require('../../scripts/story-scenario.cjs')})(${JSON.stringify(force||null)});startWar(false);`);
  return JSON.parse(w.run(`JSON.stringify(battleAI.story.sides.map(s=>({
    name:s.plan.kind,roles:squads.filter(q=>q.side===s.side).map(q=>q.role)
  })))`));
}
test('a lone ace-led flight can execute an ambush or raid in a small war',()=>{
  const [a,b]=plans(10,11,1011,16,{plans:['AMBUSH','RAID'],objective:'ANNIHILATE'});
  assert.ok(a.roles.includes('ambush')&&b.roles.includes('raid'),JSON.stringify([a,b]));
});
test('a plan assigns actual wings on both sides of a pincer and never silently drops an entire raid',()=>{
  for(const args of [[21,9,9219,18],[10,11,1011,16],[5,6,9056,24],[23,0,9230,22]]){
    for(const p of plans(...args)){
      const needs={PINCER:['left','right'],AMBUSH:['ambush'],RAID:['raid'],DECAPITATE:['strike']}[p.name]||[];
      assert.ok(needs.every(role=>p.roles.includes(role)),JSON.stringify({args,p}));
    }
  }
});
