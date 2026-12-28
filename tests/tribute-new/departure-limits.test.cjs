const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');

function muster() {
  const b = loadBattle({modules:true});
  b.start(6, 6, 42, 24);
  b.run(`
    for(const s of ships)Object.assign(s,{arr:true,grace:false,delay:0});
    const story=battleAI.story,side=story.sides[0];
    const runners=ships.filter(s=>!s.side&&canPanicJump(s));
    function charge(s,now,lastStand=false){
      const o=story.setOrder(s,'PANIC',{dir:s.yaw,until:now+12,...(lastStand?{lastStand}:{distress:now})});
      story.chargeJump(story.sides[s.side],s,o,null,now);
    }
    function fire(st,now){battleTime=now;story.distressStep(st,now);}
  `);
  return b;
}

test('simultaneous completions, subsequent distress calls and last stands share a side limit until restart',()=>{
  const b=muster();
  b.run(`
    charge(runners[0],5);fire(side,13);
    charge(runners[1],25,true);fire(side,33);
    charge(runners[2],45);charge(runners[3],45);fire(side,53);
    charge(runners[4],65);fire(side,73);
    const opposing=ships.find(s=>s.side===1&&canPanicJump(s));
    charge(opposing,75);fire(story.sides[1],83);
  `);
  assert.deepEqual(Array.from(b.run('escaped')),[3,1]);
  assert.equal(b.run('counts[0]'),b.run('spawned[0]-3'));
  assert.equal(b.run('runners[3].dead||runners[4].dead||canPanicJump(runners[5])'),false);
  assert.deepEqual(Array.from(b.run('battleSummary().departures.map(e=>e.reason)')),['distress','lastStand','distress','distress']);
  assert.equal(b.run('battleSummary().lost[0]'),0);
  b.start(6,6,43,24);
  assert.deepEqual(Array.from(b.run('escaped')),[0,0]);
  assert.equal(b.run('ships.some(s=>s.departure)'),false);
});

test('a pilot cannot leave the last active ship to pending, docked or disabled reserves',()=>{
  const b=muster();
  b.run(`
    const runner=runners[0];
    charge(runner,1);
    for(const s of ships)if(!s.side&&s!==runner)s.arr=false;
    Object.assign(runners[1],{arr:true,reliefPending:true});
    Object.assign(runners[2],{arr:true,grace:true});
    Object.assign(runners[3],{arr:true,embarked:1});
    Object.assign(runners[4],{arr:true,disabled:true});
    Object.assign(runners[5],{arr:true,abandoned:true});
    Object.assign(runners[6],{arr:true,deckRun:{mode:'launch'}});
    fire(side,9);
  `);
  assert.equal(b.run('runner.dead||canPanicJump(runner)'),false);
  assert.equal(b.run('runner.ai.order.jump'),null);
  assert.equal(b.run('escaped[0]'),0);
  assert.equal(b.run('winner'),null);
  b.run('runners[1].reliefPending=false;charge(runner,20);charge(runners[1],20);fire(side,28)');
  assert.equal(b.run('escaped[0]'),1);
  assert.equal(b.run('runners[1].dead'),false);
});

test('routine retreats, stale convoy flags, expired charges and the helm do not spend a jump',()=>{
  const b=muster();
  const accepted=b.run(`(()=>{
    const s=runners[0];s.x=8000;s.convoyHome=true;
    story.setOrder(s,'ROUT',{until:10});
    const outcomes=[leaveBattle(s,1,'jump'),leaveBattle(s,1,'edge')];
    charge(s,2);outcomes.push(leaveBattle(s,2,'jump'),leaveBattle(s,15,'jump'));
    fire(side,15);charge(s,21);pilotId=s.id;fire(side,29);
    return outcomes.some(Boolean)||s.dead||!!s.departure;
  })()`);
  assert.equal(accepted,false);
  assert.equal(b.run('escaped[0]'),0);
});
