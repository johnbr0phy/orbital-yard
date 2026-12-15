const test=require('node:test'),assert=require('node:assert/strict');
const AI=require('../../armada-battle-ai-new.js');

function encounter(race,size=4,foes=1){
  const minds=new AI.FleetMinds(AI.PROFILES.map(()=>({doct:{CHARGE:1}})));
  function hull(id,side){
    return {id,side,race,seed:100+id,x:side?1060:0,y:0,z:side?(id-size)*110:id*25,
      yaw:side?Math.PI:0,squad:side?-1:0,spd:140,spdMax:190,v:120,vx:side?-120:120,vy:0,vz:0,
      turn:1.4,slen:18,hp:20,hpMax:20,arr:true};
  }
  const group=Array.from({length:size},(_,id)=>hull(id,0));
  const enemies=Array.from({length:foes},(_,i)=>hull(i+size,1));
  const ships=[...group,...enemies];
  const sq={id:0,race,side:0,tgt:size,tac:'CHARGE',mem:group.map(s=>s.id)};
  function at(now){
    minds.index(ships,now,[sq],minds.locks);
    for(const s of group)minds.scan(s,now);
    minds.formations([sq],now);
    return group.map(s=>minds.destination(s,now));
  }
  return {minds,group,sq,enemies,at};
}

test('a brood takes eight different bearings on one sighting and closes the ring with range',()=>{
  for(const race of [1,21]){
    const {minds,group,enemies:[mark],at}=encounter(race,8);
    const plans=at(1);
    assert.ok(plans.every(p=>p.manoeuvre==='envelop'&&p.wide&&p.target===mark.id));
    assert.equal(new Set(group.map(s=>s.ai.envelopment.index)).size,8);
    assert.ok(plans.some(p=>p.goal[1]>300)&&plans.some(p=>p.goal[1]<-300));
    mark.x=260;
    assert.ok(at(2).every(p=>!p.wide&&p.mode==='ATTACK'));
    mark.cloaked=true;
    assert.ok(at(3).every(p=>!p.manoeuvre));
    assert.ok(!minds.fireable(group[0],mark,3));
  }
});

test('a disciplined flight holds station into a screen, then releases together for individual passes',()=>{
  for(const race of [5,9,12,14,19,20,24]){
    const {group,enemies:[mark],at}=encounter(race,4,2);
    const plans=at(1);
    assert.ok(plans.every(p=>p.manoeuvre==='advance'&&p.wide&&p.goal[0]>0),String(race));
    assert.equal(plans.filter(p=>p.slot).length,3);
    mark.x=400;
    assert.ok(at(2).every(p=>!p.slot&&!p.wide));
    assert.ok(group.every(s=>s.ai.plan.target===mark.id));
  }
});

test('raiders cross into a real shadow, turn around its rim, and lose sight while inside',()=>{
  const {minds,group:[s],enemies:[mark],at}=encounter(6,1);
  minds.setField({rocks:[{p:[490,0,200],r:105}]});
  assert.notEqual(at(1)[0].manoeuvre,'shelter');
  s.hurtT=1.95;
  const plan=at(2)[0];
  assert.equal(plan.manoeuvre,'shelter');
  [s.x,s.y,s.z]=plan.goal;
  assert.ok(minds.blocked(s,mark));
  const turn=at(3)[0];
  assert.equal(turn.manoeuvre,'spring');
  assert.ok(turn.goal[2]>s.z);
  assert.equal(turn.target,-1);
  assert.ok(!minds.fireable(s,mark,3));
  mark.x=1900;
  assert.deepEqual(at(4)[0].goal,turn.goal);
  assert.ok(!at(10)[0].manoeuvre);
});

test('an exposed pilot can use drifting metal, respects player control and abandons disappearing cover',()=>{
  const {minds,group:[s],at}=encounter(3,1);
  const w={x:420,y:0,z:-185,rad:90,uid:3};
  const box={o:w,e:[60,40,28],velocity:[0,0,0],axes:[[1,0,0],[0,1,0],[0,0,1]],radius:90,keelOffset:35};
  minds.story.host={wreckage:()=>[w],wreckBox:()=>box,wreckCover:o=>!o.gone,atHelm:()=>true};
  s.hurtT=.95;
  assert.ok(!at(1)[0].manoeuvre);
  minds.story.host.atHelm=()=>false;
  const plan=at(2)[0];
  assert.equal(plan.manoeuvre,'shelter');
  assert.match(minds.describe(s).reason,/wreck/);
  w.x+=24;
  assert.equal(at(2.5)[0].goal[0],plan.goal[0]+24);
  w.gone=true;
  assert.ok(!at(3)[0].manoeuvre);
  assert.equal(s.ai.shelter,null);
});

test('native traffic exposes only intact cold cover, with the shadow behind the surviving keel',()=>{
  const b=require('./headless-battle.cjs').loadBattle();
  const {minds,group:[s],enemies:[foe],at}=encounter(6,1);
  minds.story.host=b.run(`(()=>{
    const extents=[98,32,42];
    wrecks=[{uid:9,x:435,y:0,z:175,extents,rad:Math.hypot(...extents),paintLength:720,keelOffset:54,
      yaw:.17,ax:[0,1,0],bax:[0,1,0],ang:0,bang:0,vx:0,vy:0,vz:0,breach:[0,0,0],t0:-1,spin:0}];
    prepareTraffic(1);
    return STORY_HOST;
  })()`);
  s.hurtT=.8;
  const plan=at(1)[0];
  assert.equal(plan.manoeuvre,'shelter');
  b.context.berth=plan.goal;
  b.context.bearing=[foe.x,foe.y,foe.z];
  assert.equal(b.run('firstDebrisHit(bearing,berth,1)?.w.uid'),9);
  assert.equal(b.run('firstDebrisHit([0,0,0],berth,1,20)'),null);
  b.run('wrecks[0].entry={heat:.75};prepareTraffic(1.5)');
  assert.ok(!at(1.5)[0].manoeuvre);
});

test('coordinated attacks retain the interception, ambush and reload decisions of participating pilots',()=>{
  const defense=encounter(10);
  assert.equal(defense.at(1).filter(p=>p.manoeuvre==='converge').length,2);
  const flank=encounter(18);
  assert.ok(flank.at(1).every(p=>p.manoeuvre==='converge'&&p.tactic==='ambush'));
  const minds=encounter(23);
  assert.ok(minds.at(1).every(p=>p.tactic==='feint'));
  minds.enemies[0].x=680;
  assert.ok(minds.at(2).every(p=>p.tactic==='cross'));
  const raid=encounter(6);
  raid.enemies[0].x=970;
  raid.group[0].lastFire=.95;
  const plans=raid.at(1);
  assert.equal(plans[0].tactic,'raid');
  assert.ok(plans.slice(1).every(p=>!p.tactic&&p.manoeuvre==='converge'));
});

test('pilots share scarce shelter without piling up, and an ion warning overrides the diversion',()=>{
  const {minds,group,enemies:[foe],at}=encounter(6,3);
  minds.setField({rocks:[{p:[490,0,200],r:105}]});
  for(const s of group)s.hurtT=.95;
  const plans=at(1);
  const reserved=plans.filter(p=>p.manoeuvre==='shelter');
  assert.equal(reserved.length,1);
  const s=group[plans.indexOf(reserved[0])];
  minds.locks=[{side:1,gun:foe.id,point:[s.x,s.y,s.z],radius:90,fire:3}];
  assert.equal(minds.destination(s,1.1).mode,'EVADE');
  assert.equal(s.ai.shelter,null);
});

test('every fleet repeats its approach under the same seed without steering the player',()=>{
  function trial(race){
    const {at,minds,enemies,group}=encounter(race,4,2);
    const player=group[1];
    minds.story.host={atHelm:s=>s===player};
    return [1,1.5,2,2.5,3].map(now=>{
      for(const e of enemies)e.x-=95;
      const plans=at(now);
      assert.ok(plans.every(p=>p.goal.every(Number.isFinite)));
      assert.equal(plans[1].manoeuvre,undefined);
      return plans.map(p=>[p.manoeuvre,p.mode,p.target,p.goal,p.boost]);
    });
  }
  for(const {race,name} of AI.PROFILES)assert.deepEqual(trial(race),trial(race),name);
});
