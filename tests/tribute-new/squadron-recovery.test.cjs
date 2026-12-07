const test = require('node:test');
const assert = require('node:assert/strict');
const motion = require('../../scripts/motion-lib.cjs');
const {loadBattle} = require('./headless-battle.cjs');

function isolatedPatrol() {
  const battle = loadBattle();
  battle.start(5, 6, 1101, 20);
  battle.run(`
    endIntro(); warT0=0; battleTime=0; winner=null; ionNext=[Infinity,Infinity];
    worldBodies=[]; fieldBodies=[]; battleAI.setField(null);
    var story=battleAI.story, flight=squads[1], patrol=flight.mem.map(id=>ships[id]);
    var ally=ships[squads[2].mem[0]], foe=ships[squads[4].mem[0]];
    story.objective={kind:'ANNIHILATE'};
    for(const side of story.sides)side.plan.state='done';
    for(const s of ships){
      s.dead=!patrol.includes(s)&&s!==ally&&s!==foe;
      if(s.dead)continue;
      s.arr=true; s.delay=-1; s.grace=false; s.ai.order=null;
      s.x=s.y=s.z=s.v=s.vx=s.vy=s.vz=s.vA=s.yawV=s.yaw=0;
      s.hpMax=s.hp=100000;
    }
    counts=[patrol.length+1,1];
    ally.x=4400; foe.x=4600; ally.spd=ally.spdMax=foe.spd=foe.spdMax=1;
    patrol.forEach((s,i)=>{s.x=-1000; s.z=(i-1.5)*1100;});
  `);
  return battle;
}

test('a stranded patrol rejoins a fight while another squadron keeps exchanging hits', t => {
  const battle = isolatedPatrol();
  // Hold the separated ships in place to reproduce a stalled formation. Sensors,
  // command, morale, and hostile hits continue to use the normal battle clock.
  battle.run(`
    for(let frame=0;frame<=46*30;frame++){
      battleTime=frame/30;
      battleAI.index(ships,battleTime,squads,[]);
      battleAI.command(squads,battleTime);
      if(frame%30===0)battleAI.damage(foe,1,ally,battleTime);
      story.step(battleTime,ships,squads);
    }
  `);
  assert.equal(battle.run('story.stalled'), false);
  assert.equal(battle.run('squads[ally.squad].lastExchangeAt'), 46);
  assert.equal(battle.run('flight.fm.rank.size'), 3);
  assert.ok(battle.run(`patrol.every(s=>{
    const plan=battleAI.destination(s,battleTime);
    return plan.recovering&&!plan.slot&&!plan.station&&plan.target<0;
  })`));

  // Fly the real helm from here. Use the same sampling and cohesion band as
  // the project's motion report, which excludes active dogfights and routs.
  const opts = {F:motion.F, cap:70*30, modes:motion.MODES, flag:motion.FLAG};
  const record = battle.run(`var recording=(${motion.installMotionRecorder.toString()})(${JSON.stringify(opts)});
    for(let frame=0;frame<recording.cap;frame++){
      battleTime+=1/30; simStep(battleTime,1/30); recording.sample();
    }
    recording`);
  const ids = Array.from(battle.run('patrol.map(s=>s.id)'));
  const series = ids.map(id => motion.shipSeries(record,id));
  const cohesion = motion.cohesion(record,new Map([[1,series]]));
  t.diagnostic(`${cohesion.inBand}/${cohesion.seconds} eligible squadron-seconds in the cohesion band`);
  assert.ok(cohesion.seconds >= 40 && cohesion.inBand / cohesion.seconds > .4);
  assert.ok(battle.run('Math.abs(flight.cx-foe.x)<1000 && flight.lastExchangeAt>46'));
  assert.ok(battle.run('!flight.recovery && patrol.every(s=>!s.ai.plan.recovering&&!s.jumped&&!s.dead)'));
});

test('a progressing patrol, active orders and mission objectives retain their routes', () => {
  const battle = isolatedPatrol();
  battle.run(`
    var sample=now=>{
      battleAI.index(ships,now,squads,[]);
      story.squadMorale(flight,now);
    };
    for(let now=0;now<=60;now++){
      for(const s of patrol)s.x+=8;
      sample(now);
    }
  `);
  assert.equal(battle.run('!!flight.recovery'), false);
  battle.run(`for(const s of patrol)story.setOrder(s,'HOLD',{point:[s.x,s.y,s.z],until:130});
    for(let now=61;now<=120;now++)sample(now);`);
  assert.equal(battle.run('!!flight.recovery'), false);
  battle.run(`for(const s of patrol)s.ai.order=null;
    story.objective={kind:'STATION',point:[0,0,0]};
    for(let now=121;now<=180;now++)sample(now);`);
  assert.equal(battle.run('!!flight.recovery'), false);
  battle.run(`story.objective={kind:'FLAGSHIP'};
    for(let now=181;now<=228;now++){foe.x-=6; sample(now);}`);
  assert.ok(battle.run('flight.recovery'), 'an enemy moving toward the patrol cannot count as the patrol making progress');
  battle.run(`battleAI.damage(patrol[0],1,foe,229); sample(229);`);
  assert.equal(battle.run('flight.recovery'), null);
});
