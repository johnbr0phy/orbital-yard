const test=require('node:test');
const assert=require('node:assert/strict');
const AI=require('../../armada-battle-ai-new.js');
const {loadBattle}=require('./headless-battle.cjs');

function remnant(race=6,n=2){
  const minds=new AI.FleetMinds(AI.PROFILES.map(()=>({hold:500}))),story=minds.story;
  const ships=Array.from({length:24},(_,id)=>({
    id,side:id<16?0:1,race:id<16?race:5,seed:33+id,arr:true,dead:id>=n&&id<16,
    x:id<16?0:480,y:0,z:id<16?id*50:(id-16)*80,slen:id<16?65:180,
    yaw:id<16?0:Math.PI,v:60,vx:id<16?60:-60,vy:0,vz:0,turn:1,spd:90,spdMax:140,
    hpMax:20,hp:20,squad:-1,hulls:0
  }));
  ships.forEach(s=>minds.equip(s));
  const volleys=[],jumps=[];
  story.host={canJump:()=>true,leave:s=>{jumps.push(s.id);s.jumped=s.dead=true;return true;},
    volley:(s,at,t,final)=>volleys.push([s.id,at,t.id,final])};
  story.ready=true;story.objective={kind:'ANNIHILATE'};
  Object.assign(story.sides[0],{flag:0,alive0:16,race});
  const step=(t,observe=true)=>{
    minds.index(ships,t,[]);
    if(observe)for(const s of ships.slice(0,n))if(!s.dead){s.ai.nextScan=0;minds.scan(s,t);}
    story.step(t,ships,[]);
  };
  return {story,minds,ships,step,volleys,jumps};
}

test('reserves, orderly withdrawals, stale reports and evenly matched survivors do not start a stand',()=>{
  for(const why of ['reserves','jumps','rumour','parity','ended']){
    const {story,ships,step}=remnant();
    if(why==='reserves')for(const s of ships.slice(2,9)){s.dead=false;s.arr=false;}
    if(why==='jumps')for(const s of ships.slice(2,9))s.jumped=true;
    if(why==='parity')for(const s of ships.slice(18))s.dead=true;
    if(why==='ended')story.host.finished=()=>true;
    if(why==='rumour')for(const s of ships.slice(0,2))s.ai.contacts.set(16,{id:16,direct:false,seen:4,casualtyReport:true});
    step(4,why!=='rumour');
    assert.equal(story.stands,0,why);
  }
});

test('a hero screens a wounded runner, the jump waits for a quiet second and the guard stays behind',()=>{
  const {story,minds,ships,step,jumps,volleys}=remnant();
  const [guard,runner]=ships;
  guard.hero=true;guard.ai.traits.courage=.98;runner.hp=3;
  ships[17].mark=runner.id;
  step(4);
  assert.equal(runner.ai.order.kind,'PANIC');
  assert.equal(guard.ai.order.kind,'COVER');
  assert.equal(guard.ai.order.anchor,runner.id);
  assert.deepEqual(volleys,[[0,4,17,true]]);
  const screen=minds.destination(guard,4);
  assert.ok(screen.goal[0]>runner.x&&screen.goal[0]<ships[17].x&&!screen.slot);
  runner.yaw=runner.ai.order.dir;runner.hurtT=8.7;
  step(9);assert.deepEqual(jumps,[]);
  step(10);assert.deepEqual(jumps,[runner.id]);
  assert.equal(story.order(guard,guard.ai,10),null);
  assert.equal(story.events.filter(e=>e.type==='lastStand').length,1);
  assert.equal(story.events.find(e=>e.type==='lastStand').partner,17);
  assert.ok(story.events.some(e=>e.type==='panicJump'&&e.outcome==='escaped'));
});

test('losing the last escort during the charge cancels the departure',()=>{
  const {story,ships,step,jumps}=remnant();
  const [guard,runner]=ships;
  guard.ai.traits.courage=.98;runner.hp=3;
  story.host.canJump=()=>!guard.dead;
  step(4);
  assert.ok(runner.ai.order.jump);
  runner.yaw=runner.ai.order.dir;
  guard.dead=true;
  step(10);
  assert.deepEqual(jumps,[]);
  assert.equal(runner.ai.order.jump,null);
  assert.ok(story.events.some(e=>e.type==='panicJump'&&e.outcome==='aborted'));
});

test('a damaged Dominion ship commits to a reachable ram, its wing fires and no impact is scripted',()=>{
  const {story,minds,ships,step,volleys}=remnant(19);
  const [wing,rammer]=ships;rammer.hp=3;
  ships[16].vx=350;
  step(4);
  assert.equal(rammer.ai.order.kind,'RAM');
  assert.notEqual(rammer.ramming,16);
  assert.equal(minds.destination(rammer,4).mode,'RAM');
  assert.equal(ships[rammer.ramming].hp,ships[rammer.ramming].hpMax);
  assert.equal(rammer.hp,3);
  assert.equal(wing.stand,'VOLLEY');assert.equal(volleys.length,1);
  assert.ok(!story.events.some(e=>e.type==='ram'||e.type==='panicJump'));
});

test('a last ship cannot withdraw, heroes and aces never volunteer to ram, and player orders survive',()=>{
  for(const tag of ['ace','hero','last','helm']){
    const {story,ships,step,volleys}=remnant(6,1);
    const s=ships[0];s.hp=2;s.ai.traits.courage=.98;
    story.sides[0].flag=-1;
    if(tag==='helm'){story.host.atHelm=t=>t===s;s.hulls=10;s.hurtT=4;}
    if(tag==='hero'||tag==='ace')s[tag]=true;
    step(4);story.capitalCrisis(s,4);
    assert.ok(!s.ai.order?.jump);
    if(tag==='helm'){assert.equal(s.ai.order,undefined);assert.equal(volleys.length,0);}
    else if(tag!=='last'){assert.equal(s.stand,'VOLLEY');assert.equal(volleys.length,1);}
    else assert.equal(s.stand,'RAM');
  }
});

test('the reserve salvo goes to a shared visible target once and leaves special duties alone',()=>{
  const {story,ships,step,volleys}=remnant(12,3);
  story.setOrder(ships[2],'RECOVER',{until:20});
  step(4);step(5);step(16);
  assert.deepEqual(volleys,[[0,4,16,true],[1,4,16,true]]);
  assert.equal(ships[2].ai.order.kind,'RECOVER');
  assert.equal(story.stands,1);
  assert.equal(story.events.find(e=>e.type==='lastStand').n,2);
});

test('the page logs the stand and launches real reserve rounds only while the mark is visible',()=>{
  const b=loadBattle({modules:true});b.start(6,19,11,12);
  const result=b.run(`(()=>{
    battleAI.story.objective.kind='ANNIHILATE';battleTime=20;
    const pair=[ships.find(s=>!s.side&&s.slen>60&&!s.hulls&&!s.hero),ships.find(s=>!s.side&&s.hero)];
    let row=0;
    for(const s of ships){
      if(!s.side&&!pair.includes(s)){s.dead=true;continue;}
      Object.assign(s,{arr:true,grace:false,x:s.side?960+row++*1800:0,y:0,z:s===pair[0]?80:0,
        yaw:s.side?Math.PI:0,vx:0,vy:0,vz:0,v:0,delay:0,bodyQ:null,convoy:false,
        secondaryAt:100,artilleryAt:100,cool:80});
    }
    counts[0]=2;
    battleAI.field=null;battleAI.index(ships,battleTime,squads,[]);
    for(const s of pair)battleAI.scan(s,battleTime);
    const original=pair.map(s=>s.damageK),foe=ships.find(s=>s.side),hp=foe.hp;
    storyStep(battleTime,1/30);
    const ready=pair.every((s,i)=>s.cool===0&&s.secondaryAt===20&&s.artilleryAt===20&&
      s.damageK===original[i]&&s.volleyTarget===foe.id);
    const fire=frames=>{
      for(let i=0;i<frames;i++){
        battleTime+=1/30;battleAI.index(ships,battleTime,squads,[]);
        for(const s of pair)layeredFire(s,battleTime);
        trackBarrels(battleTime);
      }
    };
    foe.cloaked=true;fire(12);
    const held=pair.every(s=>!s.weaponFired?.secondary);
    foe.cloaked=false;for(const s of pair){s.ai.nextScan=0;battleAI.scan(s,battleTime);}
    fire(52);
    const fired=pair.some(s=>s.weaponFired?.secondary>0);
    storyStep(23,1/30);
    return {ready,held,fired,expired:pair.every(s=>!s.volleyUntil&&s.volleyTarget==null),
      caption:bc.log.events.find(e=>e.type==='lastStand'&&e.remnant)?.text,
      unchanged:foe.hp===hp};
  })()`);
  for(const key of ['ready','held','fired','expired','unchanged'])assert.ok(result[key],JSON.stringify(result));
  assert.match(result.caption,/final salvo/);
});
