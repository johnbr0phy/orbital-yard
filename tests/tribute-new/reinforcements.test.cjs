const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { loadBattle } = require('./headless-battle.cjs');

function call(ally = 20, size = 150, original = 6) {
  const b = loadBattle();
  b.start(original, 5, 42, 24, [ally, -1]);
  b.run(`
    battleTime=30; perFleet=currentDeal.size=${size};
    for(const s of ships){s.arr=true;s.grace=false;s.delay=-1;}
    var oldCount=ships.length;
    const own=ships.filter(s=>s.side===0);
    for(const s of own.slice(0,-2)){s.dead=true;counts[0]--;}
    var originalPositions=JSON.stringify(ships.map(s=>[s.x,s.y,s.z,s.yaw]));
    maybeCallAlly(battleTime);
  `);
  assert.equal(b.run('reliefBatches.length'), 1);
  return b;
}
function place(b) {
  b.flush();
  b.run(`for(let i=0;i<300&&reliefBatches[0].phase!=='launched';i++)advanceReliefPlans(30+i/30);`);
  assert.equal(b.run('reliefBatches[0].phase'), 'launched');
}

test('only a weakened, losing side calls; opted-out allies remain absent', () => {
  const b = loadBattle(); b.start(6, 5, 42, 24, [20, -1]);
  b.run(`battleTime=30;for(const s of ships){s.arr=true;s.grace=false;s.delay=-1;}maybeCallAlly(30);`);
  assert.equal(b.run('reliefBatches.length'), 0);
  b.run(`for(const s of ships.filter(s=>s.side===1).slice(0,-1)){s.dead=true;counts[1]--;}maybeCallAlly(31);`);
  assert.equal(b.run('reliefBatches.length'), 0);
  const losing = call();
  losing.run('maybeCallAlly(31);maybeCallAlly(32);');
  assert.equal(losing.run('reliefBatches.length'), 1);
});

test('unforged recruits cannot arrive or become action-camera subjects', () => {
  const b = call();
  const r = b.run(`(()=>{
    const incoming=ships.slice(oldCount);
    for(const s of incoming.slice(0,3))s.vao={}; // one worker finishes first
    for(let i=0;i<3;i++)simStep(40+i/30,1/30);
    updateActionCamera(40,.1);
    return {waiting:incoming.every(s=>!s.arr&&s.grace&&s.delay===Infinity),
      noCamera:actionCamera==null||actionCamera.subject<oldCount};
  })()`);
  assert.ok(r.waiting && r.noCamera, JSON.stringify(r));
});

test('commander covers the outmatched wing and responds to a rear breakthrough using fresh reports', () => {
  const b=loadBattle();
  b.run(`
    ships=[];warT0=0;
    for(let i=0;i<4;i++)ships.push({id:i,side:0,x:0,y:0,z:i<2?-900:900,
      hp:i<2?25:8,hpMax:25,slen:50,vao:{},delay:0,ai:{contacts:new Map()}});
    for(let i=4;i<8;i++)ships.push({id:i,side:1,x:600,y:0,z:i===4?-900:900,
      hp:25,hpMax:25,slen:50,hulls:i===4?0:10,vao:{},delay:0});
    for(const s of ships.slice(0,4))for(const t of ships.slice(4))s.ai.contacts.set(t.id,battleAI.snapshot(t,30));
  `);
  const wing=b.run(`(()=>{const p=reliefPicture(0,30);return {priority:p.priority,z:p.orders.relief.p[2],flank:p.orders.flank.p[2],goal:p.orders.relief.goal[2]};})()`);
  assert.equal(wing.priority, 'relief'); assert.ok(wing.z>0&&wing.goal>0&&wing.flank<0,JSON.stringify(wing));
  const rear=b.run(`(()=>{const t={id:8,side:1,x:-900,y:0,z:900,hp:100,hpMax:100,slen:300,hulls:10,vao:{},delay:0};ships.push(t);for(const s of ships.slice(0,4))s.ai.contacts.set(t.id,battleAI.snapshot(t,31));const p=reliefPicture(0,31);return {priority:p.priority,target:p.orders.intercept.target,goal:p.orders.intercept.goal[0],stale:reliefPicture(0,50).foes.length};})()`);
  assert.equal(rear.priority,'intercept');assert.equal(rear.target,8);assert.equal(rear.goal,-900);assert.equal(rear.stale,0);
});

for (const [ally, size, original] of [[20,150,6],[5,600,6],[19,600,6],[12,150,12],[17,24,6]]) {
  test(`fleet ${ally}: true hulls and jump corridors do not overlap at scale ${size}`, () => {
    const b=call(ally,size,original);place(b);
    const r=b.run(`(()=>{
      const batch=reliefBatches[0],fresh=batch.ids.map(id=>ships[id]);let overlaps=0;
      const obstacles=reliefObstacles(batch,40);
      for(let i=0;i<batch.reserved.length;i++){
        const a=batch.reserved[i];
        if(!reliefWorldClear(a)||obstacles.some(o=>reliefOverlap(a,o)))overlaps++;
        for(let j=i+1;j<batch.reserved.length;j++)if(reliefOverlap(a,batch.reserved[j]))overlaps++;
      }
      return {overlaps,real:fresh.some(s=>s.slen>300)&&fresh.every(s=>s.ai?.equipped&&!s.reliefPending&&Number.isFinite(s.delay)),
        unchanged:originalPositions===JSON.stringify(ships.slice(0,oldCount).map(s=>[s.x,s.y,s.z,s.yaw])),
        roles:[...new Set(fresh.map(s=>s.reliefRole))],spread:Math.max(...fresh.map(s=>s.delay))-Math.min(...fresh.map(s=>s.delay))};
    })()`);
    assert.equal(r.overlaps,0,JSON.stringify(r));assert.ok(r.real&&r.unchanged,JSON.stringify(r));
    assert.ok(r.roles.length>=2&&r.spread>.5,JSON.stringify(r));
  });
}

test('planet obstruction moves the entry corridor, not the planet or battle fleet', () => {
  const b=call(20,48);
  b.run(`const p=reliefPicture(0,30).orders.relief.p;worldBodies=[{center:p.slice(),radius:2400}];`);
  place(b);
  assert.ok(b.run(`reliefBatches[0].reserved.every(reliefWorldClear)`));
});

test('traffic entering a booked corridor delays the jump and chooses a new clear berth', () => {
  const b=call(20,48);place(b);
  const r=b.run(`(()=>{
    const batch=reliefBatches[0],s=batch.ids.map(id=>ships[id]).find(s=>s.slen<100),t=ships.find(s=>s.side===1&&!s.dead);
    const old=[s.x,s.y,s.z];[t.x,t.y,t.z]=old;t.grace=false;t.arr=true;t.v=0;
    prepareTraffic(40);const blocked=!clearReliefEntry(s,40)&&!s.arr&&s.delay>40-warT0;
    clearReliefEntry(s,40.5);clearReliefEntry(s,41);
    return {blocked,moved:V.len(V.sub(old,[s.x,s.y,s.z]))>1,clear:clearReliefEntry(s,41.5),
      untouched:JSON.stringify(old)===JSON.stringify([t.x,t.y,t.z])};
  })()`);
  assert.ok(r.blocked&&r.moved&&r.clear&&r.untouched,JSON.stringify(r));
});

test('restart discards pending reinforcements and both renderers share tactics and berth planning', () => {
  const b=call();b.start(6,5,71,24);
  assert.equal(b.run('reliefBatches.length'),0);
  // Tribute New owns its worker timeout and blocked-entry policy.
  const block=file=>{
    const s=fs.readFileSync(file,'utf8');
    const planning=s.slice(s.indexOf('/* ===================== tactical reinforcements'),s.indexOf('\n}',s.indexOf('function launchRelief('))+2);
    const call=s.slice(s.indexOf('function maybeCallAlly('),s.indexOf('function simStep(now,dt){'));
    return planning+call;
  };
  assert.equal(block('armada-war-tribute-new.html'),block('armada-three-engine.js'));
});

test('placement reads the updated battle after forging, retaining the last order if the caller dies', () => {
  const b=call(20,48);
  const before=b.run('reliefBatches[0].callPicture.orders.relief.p.slice()');
  b.run('for(const s of ships.slice(0,oldCount))if(s.side===0&&!s.dead)s.z+=6000;');
  place(b);
  assert.ok(b.run('reliefBatches[0].picture.orders.relief.p[2]')>before[2]+5000);
  const lost=call(20,48);
  const requested=lost.run('JSON.stringify(reliefBatches[0].callPicture.orders)');
  lost.run('for(const s of ships.slice(0,oldCount))if(s.side===0)s.dead=true;');
  place(lost);
  assert.equal(lost.run('JSON.stringify(reliefBatches[0].picture.orders)'),requested);
});

test('late waves keep their assignment and arrive close to the fight even in a large battle',()=>{
  const b=call(20,600);
  b.run(`const caller=ships.find(s=>!s.dead&&s.side===0);
    const target=ships.find(s=>s.side===1&&s.slen<50);
    Object.assign(target,{x:caller.x+600,y:caller.y,z:caller.z});
    caller.ai.contacts.set(target.id,battleAI.snapshot(target,30));`);
  place(b);
  const r=b.run(`(()=>{
    const batch=reliefBatches[0],wave=batch.ids.map(id=>ships[id]);
    const range=wave.map(s=>V.len(V.sub([s.x,s.y,s.z],s.reliefGoal))).sort((a,b)=>a-b);
    return {median:range[range.length>>1],p90:range[Math.floor(range.length*.9)],
      spread:Math.max(...wave.map(s=>s.delay))-Math.min(...wave.map(s=>s.delay)),
      goals:wave.every(s=>s.mark===target.id&&s.mark===batch.picture.orders[s.reliefRole].target)};
  })()`);
  assert.ok(r.median<2000&&r.p90<3200&&r.goals&&r.spread>8,JSON.stringify(r));
});

test('an outlier eight kilometres above the approach cannot delay or displace a clear jump',()=>{
  const b=call(20,48);place(b);
  const r=b.run(`(()=>{
    const batch=reliefBatches[0],s=ships[batch.ids[0]],t=ships.find(t=>t.side===1&&!t.dead);
    Object.assign(t,{x:s.x-Math.cos(s.yaw)*1500,y:s.y+8000,z:s.z-Math.sin(s.yaw)*1500,arr:true,grace:false,v:0});
    prepareTraffic(50);
    const old=[s.x,s.y,s.z,s.delay],allowed=clearReliefEntry(s,50);
    return {allowed,unchanged:JSON.stringify(old)===JSON.stringify([s.x,s.y,s.z,s.delay])};
  })()`);
  assert.ok(r.allowed&&r.unchanged,JSON.stringify(r));
});

test('a moving scout descending into a booked lane is detected and the jump is redirected on the first check',()=>{
  const b=call(20,48);place(b);
  const r=b.run(`(()=>{
    const batch=reliefBatches[0],s=batch.ids.map(id=>ships[id]).find(s=>s.slen<70);
    const t=ships.find(t=>t.side===1&&t.slen<25),box=s.reliefEnvelope;
    Object.assign(t,{x:box.o.x,y:box.o.y+box.bounds[1]+80,z:box.o.z,vx:0,vy:-35,vz:0});
    prepareTraffic(40);
    const before=reliefOverlap(box,reliefEnvelope(t,40)),blocked=!clearReliefEntry(s,40);
    return {before,blocked,moved:box!==s.reliefEnvelope,clear:!reliefOverlap(s.reliefEnvelope,reliefEnvelope(t,40))};
  })()`);
  assert.ok(r.before&&r.blocked&&r.moved&&r.clear,JSON.stringify(r));
});

test('a distant earlier arrival cannot push later waves out, and sector guidance grants no targeting lock',()=>{
  const b=call(20,48);
  b.run('battleAI.sectors=[[],[{x:1040,y:-700,z:1550}]];');
  place(b);
  const r=b.run(`(()=>{
    const batch=reliefBatches[0],s=ships[batch.ids[0]],late=ships[batch.ids.at(-1)];
    const before=reliefFindBerth(late,batch,50,reliefObstacles(batch,50));
    s.arr=true;s.x+=100000;
    const after=reliefFindBerth(late,batch,51,reliefObstacles(batch,51));
    return {goal:late.reliefGoal,mark:late.mark,contacts:late.ai.contacts.size,drift:V.len(V.sub(before.p,after.p))};
  })()`);
  assert.deepEqual(Array.from(r.goal),[1040,-700,1550]);
  assert.equal(r.mark,-1);assert.equal(r.contacts,0);assert.equal(r.drift,0);
});
