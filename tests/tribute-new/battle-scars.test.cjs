const test=require('node:test'), assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function fixture(coarse=false){
  const b=loadBattle({coarse});
  b.run(`
    warT0=0;cam.ex=cam.ey=0;cam.ez=500;rtH=540;sphereVis=()=>true;
    const ship={id:0,arr:true,vao:true,delay:0,x:1,y:3,z:5,yaw:.43,roll:-.22,pitch:.16,race:6,
      hpMax:100,hp:100,spd:25,spdMax:35,slen:240,v:20,exY:15,exZ:20,
      exhaust:[[-115,2,-13,6],[-115,2,13,6]]};
    ships=[ship];
    function strike(local,at,hp){
      impactFlourish(ship,gunWorld(ship,local,at),at,[0,-1,0],true);
      wound(ship,ship.hp-hp,null,at);
    }
  `);
  return b;
}

test('hits seat on the closest remaining triangle and stay attached through a roll',()=>{
  const b=fixture();
  const r=b.run(`(()=>{
    const s=ship;
    s.fireHull={v:[-30,5,0, 30,5,0, 0,5,25, -30,8,0, 30,8,0, 0,8,25],i:[0,1,2,3,4,5],
      root:{lo:[-30,5,0],hi:[30,8,25],left:{lo:[-30,5,0],hi:[30,5,25],ids:[0]},right:{lo:[-30,8,0],hi:[30,8,25],ids:[1]}}};
    const top=scarSeat(s,[2,15,11],6);
    s.shearSkin={panels:[],shed:[{start:3,count:3}]};
    strike([2,15,11],6,62);
    const mark=s.scars[0];
    s.roll=1.24;s.yaw=-2;s.pitch=.62;s.x=67;
    const v=weaponLocal(s,gunWorld(s,mark.local,10),10);
    paintScars(s,5);const future=scarData[3];
    paintScars(s,60);const late=scarData.slice(0,4);
    return {top,error:V.len(V.sub(v,[2,5,11])),future,late,glow:scarHeat[0]};
  })()`);
  assert.deepEqual([...r.top].map(Math.round),[2,8,11]);
  assert.ok(r.error<1e-7);
  assert.equal(r.future,0);
  assert.ok(Math.abs(r.late[1]*240-5)<1e-5 && r.late[3]>.05 && r.glow>.3);
});

test('closely spaced strikes share a scar, with bounded storage and no combat dice',()=>{
  const b=fixture();
  const r=b.run(`(()=>{
    combatRandom=debrisRandom=Math.random=()=>{throw Error('cosmetic damage consumed randomness')};
    for(let i=0;i<50;i++){
      const t=1+i*.3;
      ship.lastImpact={at:t,local:[i<3?0:((i%5)-2)*39,14,0]};
      updateHullDamage(ship,t);updateHullDamage(ship,t);
      if(i===2&&ship.scars.length!==1)throw Error('overlapping scars');
    }
    paintScars(ship,20);
    return [ship.scars.length,scarData.every(Number.isFinite),ship.spd];
  })()`);
  assert.deepEqual([...r],[5,true,25]);
});

test('a strike on one bank makes that outlet sputter, then lose glow and thrust',()=>{
  const b=fixture();
  const r=b.run(`(()=>{
    const [healthy,hit]=ship.exhaust;
    strike([-100,5,10],6,62);
    const pulse=Array.from({length:14},(_,i)=>outletPower(ship,hit,6+i*.1));
    strike([-90,4,-12],8,21);
    const glows=appendEngineBurns(12,[],0);
    const jets=capitalJets(trailVertices,0,12,[],.001);
    return {pulse,before:outletPower(ship,hit,4),dead:outletPower(ship,hit,12),
      other:outletPower(ship,healthy,12),glows,jets,
      error:V.len(V.sub(flPool,gunWorld(ship,healthy,12)))};
  })()`);
  assert.ok(Math.max(...r.pulse)-Math.min(...r.pulse)>.2);
  assert.equal(r.before,1);assert.equal(r.dead,0);assert.ok(r.other>.5&&r.other<1);
  assert.equal(r.glows,3);assert.equal(r.jets,32);assert.ok(r.error<1e-4);
});

test('phone flames respect the shared buffer, pause, cockpit, cloak and replay time',()=>{
  const b=fixture(true);
  const r=b.run(`(()=>{
    strike([50,12,17],6,23);
    const count=appendHullFires(10,[],0),frame=flPool.slice(0,count*7);
    appendHullFires(10,[],0);
    const paused=frame.every((v,k)=>v===flPool[k]),early=appendHullFires(5,[],0);
    pilotId=0;const cockpit=appendHullFires(10,[],0);pilotId=null;
    ships=[{...ship,cloaked:true},{...ship,dead:true},{...ship,grace:true}];
    const hidden=appendHullFires(10,[],0);
    ships=Array(80).fill(ship);
    const cap=appendHullFires(10,[],0),end=appendHullFires(10,[],flPool.length/7-1);
    return {count,paused,early,cockpit,hidden,cap,end};
  })()`);
  assert.equal(r.count,2);assert.ok(r.paused);
  assert.equal(r.early+r.cockpit+r.hidden,0);
  assert.equal(r.cap,24);assert.equal(r.end,1600);
});

test('a moving gravity ring carries its own scars through rotation and hull bank',()=>{
  const b=fixture();
  const error=b.run(`(()=>{
    const s=ship;Object.assign(s,{race:9,ringX:12,ringW:3});
    const p=[12,9,-11];
    strike(p,6,68);
    s.roll=1.2;s.yaw=.83;
    return V.len(V.sub(gunWorld(s,p,11),gunWorld(s,s.scars[0].local,11)));
  })()`);
  assert.ok(error<1e-5);
});

for(const coarse of [false,true])test('each breach stays lit during a volley and reheats in place '+(coarse?'on mobile':'on desktop'),()=>{
  const b=fixture(coarse);
  const r=b.run(`(()=>{
    for(let i=0;i<8;i++)strike([-98+28*i,12,17],6+i*.42,99-i);
    const first=ship.scars[0],vents=appendHullFires(20,[],0);
    paintScars(ship,20);const cool=scarHeat[0];
    strike([-98,12,17],21,90);paintScars(ship,21.1);
    const hot=scarHeat[0];
    strike([-98,12,17],21.36,89);paintScars(ship,21.35);
    return {n:ship.scars.length,stable:first===ship.scars[0],vents,cool,hot,between:scarHeat[0]};
  })()`);
  assert.equal(r.n,8);assert.ok(r.stable);assert.ok(r.vents>=8);
  assert.ok(r.cool>.42&&r.hot>.98&&r.between>.9);
});

test('a saturated hull never trades a burning hole for a new impact',()=>{
  const b=fixture();
  const r=b.run(`(()=>{
    for(let i=0;i<16;i++)strike([(i%8-3.5)*28,i<8?-11:11,0],5+i*.33,99-i);
    const anchors=ship.scars.map(m=>m.local.slice());
    for(let i=0;i<30;i++)strike([i*3,0,22],11+i*.33,83-i*.05);
    paintScars(ship,22);
    const stable=ship.scars.every((m,i)=>V.len(V.sub(m.local,anchors[i]))<1e-5);
    return [ship.scars.length,stable,scarHeat.every(h=>h>.42)];
  })()`);
  assert.deepEqual([...r],[16,true,true]);
});
