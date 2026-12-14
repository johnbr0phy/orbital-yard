const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');

function battle() {
  const b = loadBattle({modules:true});
  b.start(5,6,1101,48);
  b.step(1/30);
  assert.equal(b.run('flightDecks.length'),2);
  return b;
}

test('a forged wing launches from a moving carrier and holds its second wave in reserve',()=>{
  const b=battle();
  const r=b.run(`(()=>{
    const c=flightDecks[0],h=c.hangar,wing=h.queue.map(q=>q.s),first=wing[0];
    const count=ships.length,initial=counts.slice();
    let opening=false,blocked=false,overlaps=0,poses=0,maxStep=0;
    for(let i=0;i<13*30;i++){
      capturePrevious();
      battleTime+=1/30;simStep(battleTime,1/30);
      if(h.door>0&&h.door<1&&!first.arr)opening=true;
      if(first.arr&&h.door<1&&first.deckRun)blocked=true;
      for(const s of wing)if(s.deckRun?.mode==='launch'){
        const box=trafficBox(s,battleTime);
        for(const o of ships)if(o!==s&&o.arr&&!o.dead&&trafficContact(box,trafficBox(o,battleTime)))overlaps++;
        maxStep=Math.max(maxStep,Math.hypot(s.x-s.px,s.y-s.py,s.z-s.pz));poses++;
      }
    }
    return {opening,blocked,overlaps,poses,maxStep,departures:h.sorties,reserves:h.queue.length,
      sameBudget:ships.length===count&&initial.every((n,i)=>spawned[i]===n),
      active:first.arr&&!first.grace&&first.embarked==null&&first.ai.equipped,
      reserve:h.queue.every(q=>q.wave===2&&!q.s.arr&&q.s.grace&&q.s.embarked===c.id&&q.s.delay===Infinity)};
  })()`);
  assert.ok(r.opening&&!r.blocked&&r.sameBudget&&r.active&&r.reserve,JSON.stringify(r));
  assert.equal(r.departures,4);assert.equal(r.reserves,4);
  assert.ok(r.poses>100&&r.maxStep<20&&r.overlaps===0,JSON.stringify(r));
});

test('emergency approaches leave player control alone, recover and relaunch the same pilot, and account for a lost deck',()=>{
  const b=battle();
  const r=b.run(`(()=>{
    const c=flightDecks[0],h=c.hangar;
    // Isolate the deck and a wounded pilot to keep hostile fire out of
    // the approach. All hulls and flight controls are from the actual deal.
    const s=ships.find(t=>t.side===0&&t.band===0&&!t.hero&&t.embarked==null&&Math.max(t.exL*2.8,t.exZ*3,t.exY*5)<h.width);
    const foe=ships.find(t=>t.side===1&&t.band===0&&!t.hero);
    c.arr=s.arr=true;c.grace=s.grace=false;c.vx=c.vy=c.vz=0;
    h.queue.forEach(q=>q.ready+=35);
    [s.x,s.y,s.z]=deckPoint(c,0,200);s.hp=s.hpMax*.45;s.vx=s.vy=s.vz=0;
    pilotId=s.id;stepFlightDecks(2,1/30);const untouched=!s.deckRun;pilotId=null;
    let aboard=false;
    for(let i=61;i<551;i++){
      battleTime=i/30;stepFlightDecks(battleTime,1/30);
      if(s.embarked===c.id&&!s.arr&&s.grace)aboard=true;
    }
    const repaired=s.hp/s.hpMax,active=s.arr&&!s.grace,slot=h.queue[0].s;
    foe.arr=true;foe.grace=false;[foe.x,foe.y,foe.z]=deckPoint(c,battleTime,70);foe.vx=foe.vy=foe.vz=0;
    const blocked=!deckClear(c,slot,battleTime),before=counts[0],queued=h.queue.length;
    kill(c,battleTime);
    const accounted=counts[0]===ships.filter(t=>!t.dead&&t.side===0).length&&h.queue.every(q=>q.s.dead);
    const lost=before-counts[0];
    for(const t of ships)if(t.side===0&&!t.dead)kill(t,battleTime);
    return {attempts:h.attempts,landings:h.landings,sorties:h.sorties,repaired,active,aboard,untouched,blocked,lost,queued,accounted,winner};
  })()`);
  assert.ok(r.untouched&&r.blocked&&r.aboard&&r.repaired>=.78&&r.active,JSON.stringify(r));
  assert.equal(r.attempts,1);assert.equal(r.landings,1);assert.equal(r.sorties,1);
  assert.ok(r.accounted&&r.lost===r.queued+1,JSON.stringify(r));assert.equal(r.winner,1);
});
