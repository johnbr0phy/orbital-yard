const test=require('node:test');
const assert=require('node:assert/strict');
const {FleetMinds,PROFILES}=require('../../armada-battle-ai-new.js');

// The old contact is much closer. A change of mark here requires the
// arrival response, even when the two contacts have identical hulls.
function screen(){
  const minds=new FleetMinds(PROFILES);
  const craft=(id,side,x)=>({id,side,seed:500+id,race:0,x,y:0,z:0,yaw:0,v:0,
    slen:30,spd:80,spdMax:100,turn:1,hp:10,hpMax:10,arr:true,squad:-1});
  const old=craft(0,1,140),pilot=craft(1,0,0),relief=craft(2,1,760);
  Object.assign(relief,{reliefArrivedAt:10,reliefBatch:0});
  const ships=[old,pilot,relief],ai=minds.seedShip(pilot);
  // Enable actual order handling without generating a campaign objective.
  minds.story.ready=true;
  function plan(now=10,locks=[]){
    minds.story.now=now;
    minds.index(ships,now,[],locks);
    return minds.destination(pilot,now);
  }
  return {minds,ships,craft,old,pilot,ai,relief,plan};
}

test('a visible arrival breaks a holding order and turns the pilot away from the old mark',()=>{
  const {minds,pilot,ai,old,relief,plan}=screen();
  relief.grace=true;
  minds.story.setOrder(pilot,'HIDE',{point:[-300,0,0],until:30});
  pilot.lurk=true;
  assert.equal(plan().mode,'HIDE');
  assert.equal(ai.target,old.id);
  assert.ok(!ai.turnOnArrival&&!ai.contacts.has(relief.id));
  relief.grace=false;
  const move=plan(11),contact=ai.contacts.get(relief.id);
  assert.ok(contact.direct&&contact.arrival===10&&contact.wave===0);
  assert.equal(move.target,relief.id);
  assert.ok(['ATTACK','FLANK'].includes(move.mode)&&move.goal[0]>old.x);
  assert.equal(ai.turnOnArrival.id,relief.id);
  assert.equal(ai.breakUntil,ai.turnOnArrival.until);
  assert.ok(!pilot.lurk&&!ai.order);
});

test('a radio report behind a rock does not turn the pilot until the pilot sees the wave',()=>{
  const {minds,ships,craft,ai,old,relief,plan}=screen();
  const scout=craft(3,0,0);scout.z=360;ships.push(scout);
  minds.setField({rocks:[{p:[380,0,0],r:80}]});
  minds.index(ships,10);
  minds.scan(scout,10);
  assert.equal(scout.ai.contacts.get(relief.id).wave,0);
  assert.equal(plan(10.4).target,old.id);
  assert.equal(ai.contacts.get(relief.id).direct,false);
  assert.ok(!ai.turnOnArrival);
  minds.setField(null);
  assert.equal(plan(11.5).target,relief.id);
  assert.equal(ai.turnOnArrival.id,relief.id);
});

test('distant, cloaked and stale arrivals cannot trigger a diversion even when detected',()=>{
  for(const attrs of [{x:1550},{x:120,cloaked:true},{reliefArrivedAt:5}]){
    const {ai,relief,plan}=screen();
    Object.assign(relief,attrs);
    plan();
    assert.ok(ai.contacts.get(relief.id).direct);
    assert.ok(!ai.turnOnArrival,JSON.stringify(attrs));
  }
  const {ai,relief,plan}=screen();
  relief.cloaked=true;
  plan();
  assert.ok(!ai.contacts.has(relief.id)&&!ai.turnOnArrival);
});

test('a fresh wave respects the human helm, priority assignments and immediate threats',()=>{
  for(const attrs of [{routing:true},{vendetta:{target:0}},{reliefGoal:[600,0,0]},
    {deckRun:{}},{convoy:true},{abandoned:true},{hp:2}]){
    const {pilot,ai,relief,plan}=screen();
    Object.assign(pilot,attrs);
    plan();
    assert.ok(ai.contacts.get(relief.id).direct&&!ai.turnOnArrival,JSON.stringify(attrs));
  }
  const human=screen();
  human.minds.story.host={atHelm:s=>s===human.pilot};
  human.plan();
  assert.ok(!human.ai.turnOnArrival);
  const strike=screen();
  strike.minds.story.setOrder(strike.pilot,'STRIKE',{target:strike.old.id,until:30});
  assert.equal(strike.plan().target,strike.old.id);
  assert.ok(!strike.ai.turnOnArrival&&strike.ai.order.kind==='STRIKE');
  const danger=screen();
  const warning={side:1,gun:danger.old.id,point:[0,0,0],radius:60,fire:12};
  assert.equal(danger.plan(10,[warning]).mode,'EVADE');
  assert.ok(!danger.ai.turnOnArrival);
});

test('losing sight mid-turn drops the arrival bonus and does not grant a firing lock',()=>{
  const {minds,pilot,ai,old,relief,plan}=screen();
  assert.equal(plan().target,relief.id);
  assert.ok(ai.turnOnArrival.until>11);
  relief.cloaked=true;
  assert.equal(plan(11).target,old.id);
  assert.equal(ai.contacts.get(relief.id).direct,false);
  assert.equal(minds.fireable(pilot,relief,11),false);
});

test('the diversion expires before the arrival fades and only a new wave can restart it',()=>{
  const {ai,old,ships,craft,relief,plan}=screen();
  assert.equal(plan().target,relief.id);
  const until=ai.turnOnArrival.until;
  assert.ok(until>12&&until<14.5);
  assert.equal(plan(12).target,relief.id);
  assert.equal(plan(14.5).target,old.id);
  assert.equal(ai.contacts.get(relief.id).wave,0);
  assert.ok(!(ai.turnOnArrival?.until>14.5));
  const second=craft(3,1,800);
  ships.push(Object.assign(second,{reliefBatch:1,reliefArrivedAt:16}));
  assert.equal(plan(16).target,second.id);
  assert.ok(ai.turnOnArrival.until>16);
});

test('a screen can split to intercept and recover its original leader when the turn expires',()=>{
  const {ships,craft,minds,pilot,old,relief,plan}=screen();
  const wing=craft(3,0,0);wing.z=60;
  ships.push(wing);
  const flight={id:0,side:0,mem:[pilot.id,wing.id]};
  pilot.squad=wing.squad=flight.id;
  assert.equal(plan().target,relief.id);
  assert.equal(minds.think(wing,10).target,old.id);
  assert.ok(wing.ai.contacts.get(relief.id).direct&&!wing.ai.turnOnArrival);
  minds.formations([flight],10);
  assert.equal(flight.fm.lead,wing.id);
  minds.formations([flight],15);
  assert.equal(flight.fm.lead,pilot.id);
});
