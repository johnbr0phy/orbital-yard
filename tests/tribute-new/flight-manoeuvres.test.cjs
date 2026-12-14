const test = require('node:test');
const assert = require('node:assert/strict');
const AI = require('../../armada-battle-ai-new.js');

function scene(race=5, size=4, threats=1) {
  const minds=new AI.FleetMinds(AI.PROFILES.map(()=>({doct:{CHARGE:1}})));
  minds.reset(314);
  const ships=[];
  function craft(extra) {
    const id=ships.length;
    const s={id,side:0,race,seed:77+id,squad:-1,arr:true,dead:false,grace:false,
      hp:20,hpMax:20,x:0,y:0,z:0,yaw:0,v:90,spd:100,spdMax:170,turn:1.4,slen:18,...extra};
    ships.push(s);
    minds.seedShip(s);
    return s;
  }
  const flight=Array.from({length:size},()=>craft({squad:0}));
  const q={id:0,side:0,mem:flight.map(s=>s.id),state:'steady',tac:'CHARGE'};
  const cap=craft({hulls:10,slen:420,x:-500,lastHit:size+1,hurtT:1});
  const enemies=Array.from({length:threats},(_,i)=>craft({side:1,x:1380+i*80,v:0}));
  function update(now) {
    minds.index(ships,now,[q]);
    for(const s of flight)minds.scan(s,now);
    minds.formations([q],now);
    return flight.map(s=>minds.destination(s,now));
  }
  return {minds,flight,q,cap,enemies,update};
}

test('a flight wheels together, the outside wing accelerating ahead of the turn',()=>{
  const {minds,flight,q,update}=scene(5,3,0);
  update(1);
  const [lead,port,starboard]=flight;
  for(const wing of [port,starboard]){
    [wing.x,wing.y,wing.z]=minds.slotPoint(wing,q,1);
    wing.slotBuf=null;
  }
  lead.yawV=.25;
  const left=minds.slotFor(port,q,1),right=minds.slotFor(starboard,q,1);
  assert.ok(left.want>lead.v+6 && right.want<lead.v-6);
  assert.ok(left.goal[2]>port.z+4 && right.goal[2]>starboard.z+4);
  lead.yawV=-.25;
  assert.ok(minds.slotFor(port,q,1).want<lead.v-6 && minds.slotFor(starboard,q,1).want>lead.v+6);
});

test('the second pair covers the first, then cuts in without restarting the pass on each scan',()=>{
  const {minds,flight,q,cap,enemies,update}=scene();
  const first=update(1);
  assert.ok(first.every(p=>p.manoeuvre==='intercept' && p.target===enemies[0].id));
  assert.deepEqual(first.map(p=>p.wave),[0,0,1,1]);
  assert.ok(!first[0].wide && first[2].wide && first[2].goal[1]>first[0].goal[1]+20);
  const call=q.fm.call;
  enemies[0].z=250;
  const next=update(4);
  assert.equal(q.fm.call,call);
  assert.ok(next.every(p=>!p.wide));
  assert.ok(minds.describe(flight[2]).reason.includes('capital'));
  cap.dead=true;
  assert.ok(!minds.destination(flight[2],4).manoeuvre);
  assert.ok(update(4.5).every(p=>!p.manoeuvre));
});

test('intercepts respect fresh observations, held orders, emergencies and the firing pocket',()=>{
  const {minds,flight,cap,enemies,update}=scene();
  const [,wing,second,last]=flight;
  const [foe]=enemies;
  update(1);
  wing.ai.contacts.clear();
  assert.ok(!minds.destination(wing,1).manoeuvre && !minds.fireable(wing,foe,1));
  second.ai.order={kind:'RESCUE',anchor:cap.id,until:20};
  assert.ok(!minds.destination(second,1).manoeuvre);
  last.ai.contacts.get(foe.id).x=600;
  assert.equal(minds.destination(last,1).wide,0);
  minds.locks=[{gun:foe.id,side:1,fire:3,point:[0,0,0],radius:100}];
  assert.equal(minds.destination(last,1).mode,'EVADE');
  minds.locks=[];
  foe.cloaked=true;
  assert.ok(update(3).every(p=>!p.manoeuvre));
});

test('a battered flight stands against double its local numbers and releases when relief arrives',()=>{
  const {q,flight,cap,enemies,update}=scene(5,2,4);
  cap.dead=true;
  enemies.forEach((s,i)=>s.x=450+i*85);
  q.lost=2;
  const stand=update(1);
  assert.ok(stand.every(p=>p.manoeuvre==='stand'&&p.boost>1.2&&p.target===enemies[0].id));
  cap.dead=false;cap.lastHit=null;
  assert.ok(update(2).every(p=>!p.manoeuvre));
  cap.dead=true;q.state='routing';
  assert.ok(update(3).every(p=>!p.manoeuvre));
  q.state='steady';
  flight[1].hp=2;
  assert.ok(!update(4)[1].manoeuvre);
});

test('handling shapes the intercept arc without advancing any pilot random stream',()=>{
  const profile=race=>{
    const {minds,flight,q,update}=scene(race);
    update(1);
    const [lead]=flight;
    lead.ai.rng=()=>{throw Error('unexpected pilot draw');};
    minds.flightCall(q,lead,1.5);
    return q.fm.call;
  };
  const wedge=profile(5),dive=profile(8);
  assert.deepEqual(profile(5),wedge);
  assert.ok(dive.rise>wedge.rise && dive.width!==wedge.width && dive.interval!==wedge.interval);
});

test('a depleted side can concentrate on a fresh contact and split on the actual close pass',()=>{
  const {minds,flight,q,cap,enemies,update}=scene(5,2,1);
  q.lost=1;
  cap.dead=true;
  enemies[0].x=45;
  minds.story.sides[0].alive0=10;
  minds.story.sides[0].center={n:3};
  minds.story.sides[1].center={n:7};
  const plans=update(1);
  assert.ok(plans.every(p=>p.manoeuvre==='stand'));
  const battle=require('./headless-battle.cjs').loadBattle();
  battle.context.pair=flight;
  battle.context.quarry=enemies[0];
  const sides=battle.run('pair.map(s=>Math.sign(fighterPassGoal(s,quarry,1)[2]-s.z))');
  assert.equal(sides[0]*sides[1],-1);
  minds.story.sides[0].center.n=5;
  assert.ok(update(2).every(p=>!p.manoeuvre));
});
