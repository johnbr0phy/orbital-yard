const test=require('node:test');
const assert=require('node:assert/strict');
const AI=require('../../armada-battle-ai-new.js');
const {loadBattle}=require('./headless-battle.cjs');

function battle(race=6,enemy=17){
  const minds=new AI.FleetMinds(AI.PROFILES.map(()=>({hold:500}))),story=minds.story;
  const ships=Array.from({length:15},(_,id)=>({
    id,race:id===14?enemy:race,side:id===14?1:0,seed:1500+id,
    x:id===14?9500:id===13?6300:0,y:0,z:id*30,yaw:0,hp:20,hpMax:20,slen:70,
    spd:100,spdMax:150,v:80,turn:1,vy:0,squad:-1,arr:true,dead:false,grace:false
  }));
  for(const s of ships)minds.equip(s);
  minds.index(ships,1,[]);
  Object.assign(story.sides[0],{race,flag:0,alive0:14});
  story.objective={kind:'ANNIHILATE'};story.ready=true;
  const kill=id=>{ships[id].dead=true;story.onDeath(ships[id],ships[14],1);};
  const step=t=>{minds.index(ships,t,[]);story.step(t,ships,[]);};
  return {minds,story,ships,kill,step};
}

test('a First One casualty propagates from witnesses to distant pilots without granting a firing lock',()=>{
  const {minds,ships,story,kill,step}=battle();
  const [flag,loss,runner,guard,medic]=ships,far=ships[13];
  for(const s of [runner,far])s.ai.traits.courage=.08;
  guard.ai.traits.courage=.98;guard.hero=true;
  story.setOrder(medic,'RESCUE',{anchor:flag.id,until:22});
  step(.8);
  assert.equal(story.events.length,0);
  kill(loss.id);step(1.6);
  assert.equal(runner.ai.order?.kind,'PANIC');
  assert.equal(far.ai.order,undefined);
  const plan=minds.destination(runner,1.6);
  assert.ok(plan.goal[0]<runner.x&&plan.boost>1&&!plan.slot);
  step(3.2);
  assert.equal(far.ai.order.kind,'PANIC');
  assert.equal(far.ai.contacts.get(14).seen,1);
  assert.equal(minds.fireable(far,ships[14],3.2),false);
  assert.equal(medic.ai.order.kind,'RESCUE');
  assert.equal(guard.ai.order.kind,'COVER');
  const screen=minds.destination(guard,3.2),anchor=ships[guard.ai.order.anchor];
  assert.ok(screen.goal[0]>anchor.x&&screen.goal[0]<ships[14].x&&!screen.slot);
  assert.equal(story.events.filter(e=>e.type==='fleetPanic').length,1);
  assert.ok(story.events.some(e=>e.type==='breakCover'));
  assert.equal(story.order(runner,runner.ai,18),null);
});

test('ordinary losses stay local until a volley or the loss of command breaks the fleet',()=>{
  for(const cause of ['losses','flagship']){
    const {ships,story,kill,step}=battle(6,5);
    if(cause==='losses'){
      kill(2);kill(3);step(1.2);
      assert.equal(story.sides[0].distress,undefined);
      kill(4);kill(5);
    }else kill(0);
    step(1.4);step(3.2);
    const event=story.events.find(e=>e.type==='fleetPanic');
    assert.equal(event?.cause,cause);
    assert.ok(event.fleeing>0&&event.covering>0);
    assert.ok(ships.some(s=>!s.dead&&s.ai.order?.kind==='PANIC'));
    if(cause==='flagship'){
      assert.ok(story.sides[0].leaderless);
      step(15);
      assert.ok(story.sides[0].flag>0);
    }
  }
});

test('the Borg, Dominion and First Ones cannot be routed by a distress call',()=>{
  for(const race of [12,19,17]){
    const {ships,story,kill,step}=battle(race);
    kill(2);kill(3);kill(4);step(3.2);
    assert.ok(!story.events.some(e=>e.type==='fleetPanic'));
    assert.ok(!ships.some(s=>s.ai.order?.kind==='PANIC'));
  }
});

test('a real First One volley splits the formation, sends a rear guard and puts escapees on the results sheet',()=>{
  const b=loadBattle({modules:true});b.start(6,17,42,48);
  b.step(5);
  assert.ok(b.run("!bc.log.events.some(e=>e.type==='fleetPanic')"));
  for(let i=0;i<80&&!b.run("bc.log.events.some(e=>e.type==='fleetPanic')");i++)b.step(.5);
  b.step(1.6);
  const r=b.run(`(()=>{
    const panic=ships.filter(s=>!s.dead&&s.ai.order?.kind==='PANIC');
    const dirs=panic.map(s=>s.ai.order.dir);
    return {n:panic.length,spread:Math.max(...dirs)-Math.min(...dirs),free:panic.every(s=>!s.ai.plan?.slot),
      cover:ships.filter(s=>s.ai.order?.kind==='COVER'&&!s.dead).length,
      log:bc.log.events.filter(e=>e.type==='fleetPanic'||e.type==='panicJump'||e.type==='breakCover')};
  })()`);
  assert.ok(r.n>=2&&r.spread>1&&r.free&&r.cover>0,JSON.stringify(r));
  assert.ok(r.log.some(e=>e.cause==='firstOne'&&e.text));
  assert.ok(r.log.some(e=>e.type==='panicJump'&&e.outcome==='charging'));
  for(let i=0;i<75&&b.run('winner==null');i++)b.step(1);
  assert.equal(b.run('winner'),1);
  const results=b.run(`(()=>{
    const x=battleSummary(),jumped=ships.filter(s=>s.jumped);
    return {count:jumped.length,escaped:x.escaped[0],lost:x.lost[0],sent:x.spawned[0],
      jumpedKills:bc.log.events.filter(e=>/kill/i.test(e.type)&&ships[e.ship]?.jumped).length,
      log:bc.log.events.filter(e=>e.type==='panicJump').map(e=>e.outcome)};
  })()`);
  assert.ok(results.count>0&&results.log.includes('escaped'),JSON.stringify(results));
  assert.equal(results.jumpedKills,0);
  assert.equal(results.count,results.escaped);
  assert.equal(results.sent,results.lost+results.escaped);
});

test('a squadron can rally early again on its next rout',()=>{
  const {story,ships}=battle(6,5);
  const sq={id:0,side:0,state:'steady',size0:3,mem:[1,2,3],engagedAt:1};
  story.rng=()=>0;
  for(const at of [2,34]){
    sq.stress=10;
    story.squadMorale(sq,at);
    assert.equal(sq.state,'routing');
    sq.escapeAt=at+14;
    story.squadMorale(sq,at+8);
    assert.equal(sq.state,'steady');
    assert.ok(sq.mem.every(id=>!ships[id].routing));
  }
});

test('a stunned ship cannot jump, a destroyed one never gets away and taking the helm cancels the attempt',()=>{
  const {story,ships,kill,step}=battle();
  let helm=-1;
  story.host={atHelm:s=>s.id===helm,canJump:()=>true,leave:()=>assert.fail('no ship cleared its jump')};
  for(const s of ships)s.ai.traits.courage=.08;
  kill(1);step(3.2);
  const [stunned,destroyed,piloted]=ships.filter(s=>s.ai.order?.jump);
  assert.ok(stunned&&destroyed&&piloted);
  stunned.stunT=33;stunned.yaw=stunned.ai.order.dir;
  destroyed.dead=true;helm=piloted.id;
  step(8.2);
  assert.ok(stunned.ai.order.jump);
  step(17);
  assert.equal(story.sides[0].jumps.length,0);
  const outcomes=story.events.filter(e=>e.type==='panicJump'&&e.outcome!=='charging');
  assert.equal(outcomes.find(e=>e.ship===stunned.id)?.outcome,'aborted');
  assert.equal(outcomes.find(e=>e.ship===destroyed.id)?.outcome,'lost');
  assert.equal(outcomes.find(e=>e.ship===piloted.id)?.outcome,'aborted');
});

test('a heavy ancient strike sends a warning even when the target survives',()=>{
  const {minds,ships,story,step}=battle();
  minds.damage(ships[1],10,ships[14],1);
  step(3.2);
  assert.ok(story.events.some(e=>e.type==='fleetPanic'&&e.cause==='firstOne'));
  assert.ok(ships.every(s=>!s.dead));
});
