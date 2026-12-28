const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');

// Eight real First Ones with staggered arrival times. The last two callers
// die while the workers still hold the orders for the incoming ships.
function callRelief() {
  const b=loadBattle({modules:true,cores:3});
  b.start(6,5,42,24,[17,-1]);
  b.run(`
    endIntro();battleTime=30;warT0=0;
    for(const s of ships){s.arr=true;s.grace=false;s.delay=-1;}
    const own=ships.filter(s=>s.side===0);
    for(const s of own.slice(0,-2)){s.dead=true;counts[0]--;}
    maybeCallAlly(battleTime);
    const wave=reliefBatches[0],inbound=wave.ids.map(id=>ships[id]);
    for(const s of own.slice(-2))kill(s,battleTime);
  `);
  assert.equal(b.run('counts[0]'),8);
  assert.equal(b.run('winner'),null);
  return b;
}

function checkResult(b,reason) {
  assert.equal(b.run('winner'),1);
  assert.equal(b.run('winReason'),'annihilation');
  assert.equal(b.run('counts[0]'),0);
  assert.equal(b.run('scoreCounts().allyInbound[0]'),0);
  assert.ok(b.run(`inbound.every(s=>s.reliefCancelled==='${reason}'&&!s.arr&&!s.jumped&&!s.vao)`));
  assert.ok(b.run(`(()=>{const result=battleSummary();return result.lost[0]===own.length&&
    result.spawned[0]===own.length&&result.alive[0]===0&&result.escaped[0]===0;})()`));
  assert.equal(b.run("bc.log.events.filter(e=>e.type==='victory').length"),1);
}

test('permanent obstruction exhausts the entry retries and finishes the battle without phantom losses',()=>{
  const b=callRelief();b.flush();
  b.run('reliefWorldClear=()=>false;');
  b.step(10);
  assert.equal(b.run('winner'),null,'the late wave gets its own retry window');
  assert.ok(b.run('inbound.every(s=>s.reliefWait>0&&!s.arr)'));
  b.step(12);
  assert.ok(b.run('inbound.every(s=>s.reliefWait===RELIEF_ENTRY_RETRIES)'));
  assert.equal(b.run('wave.reserved.length'),0);
  assert.ok(b.run('inbound.every(s=>squads[s.squad].size0===0)'),'no phantom squadron losses');
  checkResult(b,'blocked');
  assert.equal(b.run('clearReliefEntry(inbound[0],battleTime)'),false);
  assert.equal(b.run('counts[0]'),0,'no double release');
});

test('a late ship can still enter on the final clearance attempt',()=>{
  const b=callRelief();b.flush();
  b.run(`
    advanceReliefPlans(battleTime);
    const late=inbound.reduce((a,b)=>a.delay>b.delay?a:b);
    reliefWorldClear=()=>false;
    for(let i=0;i<RELIEF_ENTRY_RETRIES;i++)clearReliefEntry(late,warT0+late.delay);
    reliefWorldClear=()=>true;
  `);
  assert.ok(b.run('!late.dead&&clearReliefEntry(late,warT0+late.delay)'));
  assert.equal(b.run('counts[0]'),8);
  assert.equal(b.run('winner'),null);
});

test('a stalled forge expires once and late worker replies cannot resurrect the fleet',()=>{
  const b=callRelief();
  b.run('advanceReliefPlans(wave.calledAt+RELIEF_FORGE_STALL-.1)');
  assert.equal(b.run('winner'),null);
  b.run('battleTime=wave.calledAt+RELIEF_FORGE_STALL;advanceReliefPlans(battleTime)');
  assert.equal(b.run('wave.phase'),'cancelled');
  b.flush();
  assert.ok(b.run('wave.remaining===0&&forged===total'));
  checkResult(b,'forge-timeout');
});

test('forge progress resets the stall timer and completed hulls still launch when one worker fails',()=>{
  const b=callRelief();
  b.run(`
    const held=[];
    workers[0].onmessage=e=>held.push(e);
    battleTime=wave.calledAt+RELIEF_FORGE_STALL-1;
  `);
  b.flush();
  assert.ok(b.run('wave.remaining>0&&wave.remaining<inbound.length'));
  b.run('advanceReliefPlans(battleTime+2)');
  assert.equal(b.run('wave.phase'),'forging');
  b.run(`
    // Even if planning uses the entire 3 ms budget, berth placement must advance.
    let clock=0;performance.now=()=>clock+=4;
    battleTime+=RELIEF_FORGE_STALL;
    for(let i=0;i<inbound.length;i++)advanceReliefPlans(battleTime+i/30);
    for(const e of held)onWorkerMsg(e);
  `);
  assert.equal(b.run('wave.phase'),'launched');
  assert.ok(b.run('wave.ids.every(id=>ships[id].vao&&Number.isFinite(ships[id].delay))'));
  assert.ok(b.run('inbound.some(s=>s.reliefCancelled&&!s.vao)&&counts[0]===wave.ids.length'));
  assert.ok(b.run('wave.remaining===0&&forged===total'));
  assert.equal(b.run('winner'),null);
});
