const test = require('node:test');
const assert = require('node:assert/strict');
const AI = require('../../armada-battle-ai-new.js');

function scene(n=4,race=6){
  const minds=new AI.FleetMinds(AI.PROFILES.map(()=>({doct:{CHARGE:1}})));
  const ship=(id,side)=>({id,side,race,squad:side?-1:0,seed:600+id,x:side?1300:0,y:0,z:side?0:id*45,
    yaw:side?Math.PI:0,v:0,spd:135,spdMax:180,turn:1.45,slen:18,hpMax:10,hp:10,arr:true});
  const flight=Array.from({length:n},(_,id)=>ship(id,0)),foe=ship(n,1);
  const q={id:0,side:0,mem:flight.map(s=>s.id),tgt:foe.id,tac:'CHARGE'};
  const ships=[...flight,foe];
  const update=now=>{
    minds.index(ships,now,[q]);
    for(const s of flight)minds.scan(s,now);
    minds.formations([q],now);
    return flight.map(s=>minds.destination(s,now));
  };
  const hit=(s=flight[0])=>Object.assign(s,{hp:5,lastHit:foe.id,hurtT:1});
  return {minds,flight,foe,q,update,hit};
}

test('two pairs converge on one mark, hold their sides through a crossing, then release to the normal pass',()=>{
  const {minds,flight,foe,q,update}=scene(6);
  const plans=update(1);
  const run=plans.filter(p=>p.manoeuvre==='converge');
  assert.equal(run.length,4);
  assert.ok(run.every(p=>p.target===foe.id&&p.wide&&!p.slot));
  assert.deepEqual(run.map(p=>p.wave),[0,0,1,1]);
  assert.ok(run[0].goal[2]<0&&run[1].goal[2]>0&&run[2].goal[1]>run[0].goal[1]+100);
  const call=q.fm.call;
  foe.z=-380;
  const sweep=update(2);
  assert.equal(q.fm.call,call);
  assert.ok(sweep[0].goal[2]<foe.z&&sweep[1].goal[2]>foe.z);
  foe.x=400;foe.z=0;
  const close=update(3);
  assert.ok(close.slice(0,2).every(p=>p.manoeuvre==='converge'&&!p.wide&&p.mode==='ATTACK'));
  assert.equal(close[0].breakSide,-close[1].breakSide);
  foe.cloaked=true;
  assert.ok(update(4).every(p=>!p.manoeuvre));
  assert.ok(!minds.fireable(flight[0],foe,4));
});

test('a shared order cannot give a blind wing a sighting or draw from a pilot stream',()=>{
  const {minds,flight,foe,q,update}=scene(2);
  update(1);
  for(const s of flight)s.ai.rng=()=>{throw Error('formation consumed pilot RNG');};
  const wing=flight[1];
  wing.ai.contacts.get(foe.id).direct=false;
  minds.formations([q],1.5);
  assert.equal(q.fm.call,null);
  wing.ai.contacts.clear();
  assert.equal(minds.fireable(wing,foe,1.5),false);
  assert.ok(!minds.destination(wing,1).manoeuvre);
});

test('a hurt leader hands off command, receives one escort and returns only after a quiet interval',()=>{
  const {minds,flight,foe,q,update,hit}=scene();
  const pilot=hit();
  const plans=update(1);
  const defenders=plans.filter(p=>p.manoeuvre==='screen');
  assert.equal(defenders.length,1);
  const cover=defenders[0],escort=flight[plans.indexOf(cover)];
  assert.equal(cover.anchor,pilot.id);
  assert.ok(cover.goal[0]>pilot.x&&cover.goal[0]<foe.x&&cover.target===foe.id);
  assert.equal(plans[0].manoeuvre,'withdraw');
  assert.ok(plans[0].goal[0]<pilot.x&&plans[0].anchor===escort.id);
  assert.ok(q.fm.lead!==pilot.id&&q.fm.lead!==escort.id);
  assert.equal(update(4)[0].manoeuvre,'withdraw');
  pilot.hurtT=4;
  assert.equal(update(5)[0].manoeuvre,'withdraw');
  const back=update(7.5);
  assert.equal(back[0].manoeuvre,'return');
  assert.ok(back[0].goal[0]>pilot.x&&back[0].target===foe.id);
  assert.equal(pilot.hp,5);
  assert.match(minds.describe(pilot).reason,/Turning back/);
  assert.ok(!back.some(p=>p.manoeuvre==='screen'));
  assert.ok(!['return','withdraw'].includes(update(11)[0].manoeuvre));
  assert.equal(q.fm.lead,pilot.id);
});

test('a withdrawal chooses a reachable shadow in 3D and loses its escort on loss of sight',()=>{
  const {minds,flight,foe,update,hit}=scene(2);
  const pilot=hit();
  minds.setField({rocks:[{p:[260,170,0],r:120},{p:[-200,180,0],r:145}]});
  const plans=update(1);
  assert.equal(plans[0].manoeuvre,'withdraw');
  const exit=pilot.ai.withdrawal.goal.slice(),[x,y,z]=exit;
  assert.ok(x<0&&y>180&&Math.hypot(x+200,y-180,z)>145+pilot.slen*.5+70);
  assert.ok(minds.blocked({x,y,z},foe));
  foe.cloaked=true;foe.z=500;
  const blind=update(5);
  assert.equal(blind[0].manoeuvre,'withdraw');
  assert.equal(blind[0].target,-1);
  assert.deepEqual(pilot.ai.withdrawal.goal,exit);
  assert.ok(!blind[1].manoeuvre&&!minds.fireable(flight[1],foe,5));
  assert.equal(update(5.5)[0].anchor,undefined);
});

test('a clear retreat berth before a rock stays reachable, while vertical approaches turn aside',()=>{
  const {minds,flight}=scene();
  const pilot=flight[0];
  minds.setField({rocks:[{p:[0,500,0],r:160}]});
  const stop=[0,230,0];
  assert.equal(minds.avoidField(pilot,stop),stop);
  const detour=minds.avoidField(pilot,[0,900,0]);
  assert.ok(Math.hypot(detour[0],detour[2])>230);
});

test('the player, emergency orders, active passes and no-retreat doctrines keep priority',()=>{
  const player=scene(2);
  player.hit();
  player.minds.story.host={atHelm:s=>s===player.flight[0]};
  assert.ok(!player.update(1).some(p=>p.manoeuvre));
  const swarm=scene(2,21);
  swarm.hit();
  assert.ok(!swarm.update(1).some(p=>['screen','withdraw'].includes(p.manoeuvre)));
  const {minds,flight,foe,update,hit}=scene(2);
  hit();
  flight[1].strafe={};
  const start=update(1);
  assert.equal(start[0].manoeuvre,'withdraw');
  assert.ok(!start[1].manoeuvre);
  minds.locks=[{side:1,gun:foe.id,point:[0,0,0],radius:80,fire:4}];
  assert.equal(minds.destination(flight[0],1).mode,'EVADE');
  assert.ok(!flight[0].ai.withdrawal);
});

test('a real flight fans out and reconverges under the normal helm',()=>{
  const b=require('./headless-battle.cjs').loadBattle();
  b.start(5,6,314,12);
  b.run(`
    endIntro();battleTime=4;warT0=0;ionNext=[Infinity,Infinity];
    const group=ships.filter(s=>!s.side&&weaponProfile(s).fixed).slice(0,4);
    const mark=ships.find(s=>s.side&&weaponProfile(s).fixed);
    for(const s of ships)s.dead=!group.includes(s)&&s!==mark;
    squads=[{...squads[0],id:0,side:0,race:5,mem:group.map(s=>s.id),tgt:mark.id,tac:'CHARGE'}];
    battleAI.reset(314);battleAI.setField(null);flightDecks=[];fieldBodies=[];worldBodies=[];
    for(const [i,s] of [...group,mark].entries()){
      const v=s.side?0:120;
      Object.assign(s,{x:s.side?1450:0,y:0,z:s.side?0:[-30,30,-95,95][i],squad:s.side?-1:0,
        yaw:s.side?Math.PI:0,v,vx:v,vy:0,vz:0,spd:s.side?2:120,spdMax:s.side?3:180,pitch:0,roll:0,yawV:0,
        delay:-10,shed:0,deckRun:null,arr:true,grace:false,cool:s.side?100:0,hp:100,hpMax:100});
      s.ai.order=null;s.ai.nextThink=s.ai.nextScan=0;
    }
  `);
  b.step(4);
  assert.ok(b.run("group.every(s=>s.ai.plan.manoeuvre==='converge'&&s.ai.plan.wide&&s.ai.plan.target===mark.id)"));
  assert.ok(b.run('group[1].z-group[0].z>95&&group[3].y-group[0].y>35'));
  b.step(4.5);
  assert.ok(b.run('group.filter(s=>!s.ai.plan.wide).length>=2'));
  assert.ok(b.run('group.every(s=>s.x>750&&s.lastFire>4&&s.mark===mark.id)'));
});
