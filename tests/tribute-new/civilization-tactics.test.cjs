const test=require('node:test');
const assert=require('node:assert/strict');
const AI=require('../../armada-battle-ai-new.js');
const {loadBattle}=require('./headless-battle.cjs');

// Isolate one engagement in a real muster. The forge, pilot decisions, helm,
// hulls, firing solutions and weapon reloads are the ones used by the page.
test('eight Tyranid organisms take separate bearings, split vertically and fire through the approach',()=>{
  const b=loadBattle();b.start(21,5,42,12);
  b.run(`
    endIntro();battleTime=4;warT0=0;ionNext=[Infinity,Infinity];titanPlan=null;
    const brood=ships.filter(s=>s.side===0&&weaponProfile(s).fixed).slice(0,8);
    const quarry=ships.find(s=>s.side===1&&weaponProfile(s).fixed);
    for(const s of ships)s.dead=!brood.includes(s)&&s!==quarry;
    squads=[];flightDecks=[];battleAI.reset(42);battleAI.setField(null);
    for(const [i,s] of [...brood,quarry].entries()){
     const v=s.side?-40:s.spd;
     Object.assign(s,{x:s.side?1100:0,y:0,z:s.side?0:(i-3.5)*55,squad:-1,yaw:s.side?Math.PI:0,v:Math.abs(v),vx:v,vy:0,vz:0,pitch:0,roll:0,yawV:0,delay:-10,shed:0,deckRun:null,hero:false,arr:true,grace:false,cool:0,msl:false,mines:false});
     s.ai.order=null;s.ai.nextThink=s.ai.nextScan=0;
    }`);

  b.step(.5);
  const lanes=b.run('brood.map(s=>s.ai.envelopment.index)');
  assert.equal(new Set(lanes).size,8);
  assert.ok(b.run('brood.every(s=>s.ai.plan.tactic==="envelop"&&s.ai.plan.target===quarry.id&&s.ai.plan.wide)'));
  assert.match(b.run('battleAI.describe(brood[0]).reason'),/Encircling/);
  b.step(1.5);
  const y=b.run('brood.map(s=>s.y)');
  assert.ok(Math.min(...y)<-40&&Math.max(...y)>40);
  assert.ok(b.run('brood.every(s=>s.x>250)&&brood.some(s=>s.lastFire>4)'));
  assert.ok(b.run('brood.some(s=>!s.ai.plan.wide)'),'pilots return to the normal firing pass');
});

test('EarthForce artillery holds for the second ship to reload and traverse, then fires both rails together',()=>{
  const b=loadBattle();b.start(9,5,42,12);
  b.run(`
    endIntro();battleTime=4;warT0=0;ionNext=[Infinity,Infinity];titanPlan=null;
    const guns=ships.filter(s=>s.side===0&&s.arsenal?.artillery&&s.slen<3000).slice(0,2);
    const quarry=ships.find(s=>s.side===1&&s.hulls===10);
    for(const s of ships)s.dead=!guns.includes(s)&&s!==quarry;
    squads=[];flightDecks=[];battleAI.reset(42);battleAI.setField(null);
    for(const [i,s] of [...guns,quarry].entries()){
     Object.assign(s,{x:s.side?4200:0,y:0,z:s.side?0:(i-.5)*1700,squad:-1,yaw:s.side?Math.PI:0,v:0,vx:0,vy:0,vz:0,pitch:0,roll:0,yawV:0,delay:-10,shed:0,deckRun:null,hero:false,arr:true,grace:false,secondaryAt:1000,artilleryAt:4+i*.45});
     s.ai.order=null;s.ai.nextThink=s.ai.nextScan=0;
    }
    battleAI.index(ships,4,[],[]);for(const g of guns)battleAI.think(g,4);
    `);

  const tick=n=>b.run(`for(let j=0;j<${n};j++){
    battleTime+=1/30;battleAI.index(ships,battleTime,[],[]);trackBarrels(battleTime);
    for(const g of guns){battleAI.scan(g,battleTime);layeredFire(g,battleTime);}
  }`);
  tick(16);
  assert.ok(b.run('guns.length===2&&guns[0].ai.salvo===guns[1].ai.salvo&&tracers.length===0'));
  assert.match(b.run('battleAI.describe(guns[0]).reason'),/coordinated artillery/);
  tick(80);
  const rounds=b.run('tracers.filter(r=>r.artillery&&!r.pending)');
  assert.equal(new Set(rounds.map(r=>r.from)).size,2);
  assert.equal(rounds[0].t0,rounds[1].t0);
  assert.ok(b.run('tracers.every(r=>r.cameraTarget===quarry.id)&&guns.every(g=>g.artilleryAt>battleTime+5)'));

  // With the mounts now aligned, a fresh call must still yield to the player.
  b.run(`for(const g of guns){g.ai.salvo=null;g.ai.salvoNext=0;g.artilleryAt=battleTime;}
    tracers=[];`);
  tick(1);
  assert.ok(b.run('guns[0].ai.salvo&&tracers.length===0'));
  b.run('pilotId=guns[0].id;layeredFire(guns[0],battleTime,quarry)');
  assert.ok(b.run('!guns[0].ai.salvo&&tracers.some(r=>r.from===pilotId)'));
  b.run('quarry.cloaked=true');
  tick(45);
  assert.ok(b.run('tracers.every(r=>r.from===pilotId)'),'the other ship lost its firing lock');
});

function engagement(race,velocity={}){
  const minds=new AI.FleetMinds(AI.PROFILES.map(()=>({hold:480,doct:{CHARGE:1}})));
  const pilot={id:0,side:0,race,seed:841,x:0,y:0,z:0,v:0,vx:0,vy:0,vz:0,yaw:0,
    spd:120,spdMax:195,turn:1.4,slen:22,hp:20,hpMax:20,arr:true,squad:-1};
  const target={...pilot,id:1,race:5,side:1,x:1100,yaw:Math.PI,...velocity};
  const ships=[pilot,target];
  minds.seedShip(pilot);
  function pass(now){
    minds.index(ships,now,[],minds.locks);
    return minds.destination(pilot,now);
  }
  return {minds,pilot,target,ships,pass};
}

test('a Mind extrapolates a measured turn in three axes and loses the prediction with sight',()=>{
  const {pilot,target,minds,pass}=engagement(23,{vz:40});
  const first=pass(1);
  assert.equal(first.tactic,'predict');
  assert.ok(first.goal[2]>80);
  Object.assign(target,{z:48,vz:95,vy:30});
  const next=pass(2);
  assert.ok(pilot.ai.contacts.get(1).az>0&&next.goal[2]>target.z+target.vz*4&&next.goal[1]>100);
  target.cloaked=true;target.z=550;
  assert.equal(pass(3).tactic,undefined);
  assert.equal(minds.fireable(pilot,target,3),false);
  assert.equal(pilot.ai.contacts.get(1).z,48);
});

test('an incoming pursuit draws a feint and a crossing turn, the Borg maintain their intercept',()=>{
  const {pass,target}=engagement(7,{vx:-100});
  const bait=pass(1);
  assert.equal(bait.tactic,'feint');
  target.x=740;
  const cut=pass(2);
  assert.equal(cut.tactic,'cross');
  assert.ok(cut.goal[2]*bait.goal[2]<0);
  target.x=260;
  assert.equal(pass(3).wide,false);
  assert.equal(engagement(12,{vx:-100}).pass(1).tactic,'predict');
  assert.equal(engagement(17,{vx:-100}).pass(1).tactic,undefined);
});

test('interceptors respect a rescue, ion warning, and a pilot in shock',()=>{
  const {pass,minds,pilot,ships,target}=engagement(23,{vx:-90});
  const ally={...pilot,id:2,z:50,ai:undefined};
  ships.push(ally);
  minds.story.ready=true;
  minds.story.setOrder(pilot,'RESCUE',{anchor:2,until:5});
  assert.equal(pass(1).mode,'ESCORT');
  minds.locks=[{gun:1,side:1,point:[0,0,0],radius:220,fire:4}];
  assert.equal(pass(2).mode,'EVADE');
  minds.locks=[];pilot.ai.order=null;
  pilot.ai.response='CHARGE';pilot.ai.responseUntil=10;pilot.ai.dread=target.id;
  assert.equal(pass(3).tactic,undefined);
});

test('raiders peel off on firing, defensive ships cross to stricken allies and assault ships press capitals',()=>{
  const rebels=engagement(6);rebels.target.x=900;
  assert.equal(rebels.pass(1).tactic,undefined);
  rebels.pilot.lastFire=1.9;
  assert.equal(rebels.pass(2).tactic,'raid');
  rebels.pilot.lastFire=4.9;
  assert.equal(rebels.pass(5).tactic,undefined,'continuous shots cannot trap a pilot in a turn');
  const guard=engagement(10);
  guard.ships.push({...guard.pilot,ai:undefined,id:2,z:180,hurtT:.9,lastHit:1});
  assert.equal(guard.pass(1).tactic,'shield');
  const assault=engagement(19);
  assault.target.hulls=10;assault.target.slen=300;
  assert.equal(assault.pass(1).tactic,'breach');
  assert.equal(engagement(8).pass(1).tactic,'ambush');
  assert.ok(AI.PROFILES.every(p=>p.tactic));
});

test('hunters prefer a less screened mark while a brood follows a local contact vote',()=>{
  const hunting=engagement(16);
  hunting.target.x=850;
  hunting.ships.push({...hunting.target,id:2,z:90},{...hunting.target,id:3,x:900,z:650});
  assert.equal(hunting.pass(1).target,3);
  const brood=engagement(21);
  const second={...brood.target,id:2,z:180};
  brood.target.x=780;
  brood.ships.push(second);
  for(let i=3;i<6;i++){
    const wing={...brood.pilot,id:i,z:i*15,ai:undefined};
    const a=brood.minds.seedShip(wing);
    a.target=second.id;a.lastThink=.8;
    brood.ships.push(wing);
  }
  assert.equal(brood.pass(1).target,second.id);
  second.cloaked=true;
  assert.equal(brood.pass(2).target,brood.target.id,'votes do not confer sight');
});
