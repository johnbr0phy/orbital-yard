const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function scene(race=9,distance=3400){
  const b=loadBattle();
  b.run(`
    battleTime=4;warT0=0;intro=null;winner=null;counts=[5,5];
    ships=[];beams=[];tracers=[];plasmas=[];missiles=[];flashes=[];wrecks=[];debrisQueue=[];
    ionNext=[Infinity,Infinity];squads=[];
    function craft(id,side,race,x,L){
      const s={id,side,race,seed:421+id,x,y:0,z:0,yaw:side?Math.PI:0,v:0,vx:0,vy:0,vz:0,
        spd:0,spdMax:0,turn:.1,slen:L,exL:L/2,exY:25,exZ:45,rad:L*.32,hulls:10,
        hp:1000,hpMax:1000,vao:{},arr:true,grace:false,delay:-1,shed:0,dead:false,squad:-1,
        meta:{klass:'ARTILLERY CRUISER',desig:'TEST '+id},guns:[[L/2,0,0]],turrets:[],lances:[],
        cool:10000,secondaryAt:10000,artilleryAt:10000,batScan:10000,batFoes:[],stn:[x,0,0]};
      ships.push(s);equipArsenal(s);battleAI.equip(s);s.spd=s.spdMax=0;return s;
    }
    var gun=craft(0,0,${race},0,600),target=craft(1,1,5,${distance},400);
    battleAI.reset(42);battleAI.equip(gun);battleAI.equip(target);battleAI.index(ships,4,[],[]);battleAI.scan(gun,4);
    for(const s of ships)s.hp=s.hpMax=1000;
    foeCache[0]=[gun];foeCache[1]=[target];
  `);
  return b;
}

test('all 23 fleets carry layered class loadouts, with distinct payload families',()=>{
  const b=scene();
  const rows=JSON.parse(b.run(`JSON.stringify(RACE_DEFS.map((r,race)=>{
    const s={...gun,race,arsenal:null,weaponHardware:null};const a=equipArsenal(s);
    return {race,primary:a.primary.kind,secondary:a.secondary.kind,artillery:a.artillery?.kind,
      reach:s.artilleryRange,role:s.weaponRole};
  }))`));
  assert.equal(rows.length,23);
  assert.ok(rows.every(r=>r.primary&&r.secondary));
  assert.ok(new Set(rows.map(r=>r.secondary)).size>=8,'fleets need different mechanics, not only different bolt colours');
  assert.ok(rows.filter(r=>r.race!==17).every(r=>r.role==='artillery'&&r.reach>=3600));
  assert.equal(rows[17].artillery,undefined,'ancients retain their own charged main discharge');
  b.run(`var tie={...gun,race:5,hulls:0,slen:8,meta:{klass:'TIE FIGHTER'}};
    var bomber={...tie,meta:{klass:'TIE BOMBER'}};
    var tiny={...gun,race:10,hulls:0,slen:12,meta:{klass:'TYPE-9 SHUTTLE'}};`);
  assert.equal(b.run('equipArsenal(tie).secondary'),null);
  assert.equal(b.run('equipArsenal(tiny).artillery'),null);
  assert.equal(b.run('equipArsenal(bomber).secondary.kind'),'missile');
});

test('a ship can fire a signature primary and its secondary on independent clocks',()=>{
  const b=scene(10,900);
  b.run('raceFire(gun,target,4,0,0,0);var main=beams.length;gun.cool=123;gun.secondaryAt=0;layeredFire(gun,4);');
  assert.ok(b.run('main>0'),'Federation primary remains a coherent phaser');
  assert.ok(b.run('missiles.some(m=>m.payload==="torpedo"&&m.secondary&&!m.artillery)'));
  assert.equal(b.run('gun.cool'),123);
  assert.ok(b.run('gun.secondaryAt>4&&gun.weaponFired.secondary===1'));
});

test('artillery acquires a real distant contact, launches physical rounds, and hits after flight time',()=>{
  const b=scene();
  assert.ok(b.run('gapTo(gun,target)>2000&&battleAI.fireable(gun,target,4)'));
  assert.equal(b.run('launchPayload(gun,target,4,gun.arsenal.artillery,true)'),true);
  assert.equal(b.run('target.hp'),1000,'launching a rail shell cannot apply hitscan damage');
  assert.ok(b.run('tracers.some(t=>t.artillery&&t.kinetic&&!t.energy&&t.payload==="rail")'));
  b.run('gun.abandoned=target.abandoned=true;');
  b.step(.7);assert.equal(b.run('target.hp'),1000,'shell has not crossed the gap yet');
  b.step(1.6);assert.ok(b.run('target.hp<1000'),'the swept physical round reaches the hull');
});

test('artillery keeps a rear station and stops siege fire inside its minimum range',()=>{
  const b=scene();
  b.run(`gun.ai.target=target.id;gun.ai.state='ATTACK';gun.ai.stateUntil=100;gun.ai.nextThink=100;
    gun.ai.order=null;var plan=battleAI.destination(gun,4,true);`);
  const stand=b.run('Math.hypot(plan.goal[0]-target.x,plan.goal[1]-target.y,plan.goal[2]-target.z)');
  assert.ok(stand>b.run('gun.artilleryRange*.6'),`rear station separation ${stand}`);
  b.run('target.x=750;gun.ai.nextScan=0;battleAI.index(ships,5,[],[]);battleAI.scan(gun,5);');
  assert.equal(b.run('launchPayload(gun,target,5,gun.arsenal.artillery,true)'),false);
  assert.equal(b.run('tracers.length'),0);
  assert.equal(b.run('launchPayload(gun,target,5,gun.arsenal.secondary,false)'),true,'the close secondary remains available');
});

test('a slow artillery payload can finish laying its barrel on a crossing target',()=>{
  const b=scene(21);
  b.run(`target.vz=110;var fired=false;
    for(let i=0;i<75&&!fired;i++){
      const now=4+i/30;target.z+=target.vz/30;
      battleAI.index(ships,now,[],[]);battleAI.scan(gun,now);trackBarrels(now);
      fired=launchPayload(gun,target,now,gun.arsenal.artillery,true);
    }`);
  assert.equal(b.run('fired'),true,'the primary lead must not keep overwriting the slower artillery lead');
  assert.ok(b.run('plasmas.some(p=>p.artillery&&p.seek===target.id)'));
});

test('guided torpedoes strike a swept hull, not a sphere as wide as a capital is long',()=>{
  const b=scene(10,1200);
  b.run(`target.slen=4000;target.exL=2000;target.exY=8;target.exZ=20;target.yaw=0;target.bodyQ=null;
    gun.abandoned=target.abandoned=true;
    missiles=[{x:target.x,y:200,z:-350,vx:0,vy:0,vz:400,spd:400,side:0,race:10,from:0,tgt:1,t0:4,
      life:8,trackRange:4000,dead:false,payload:'torpedo',damage:2,width:2}];`);
  b.step(1/30);
  assert.equal(b.run('target.hp'),1000,'a torpedo 200 m above an 8 m hull does not detonate on its bounding sphere');
  assert.equal(b.run('missiles.length'),1);
});

test('a guided warhead can be stopped by intervening wreckage',()=>{
  const b=scene(10,1600);
  b.run(`gun.abandoned=target.abandoned=true;
    var obstacle={uid:77,src:99,x:800,y:0,z:0,vx:0,vy:0,vz:0,yaw:0,rad:70,extents:[45,45,45],
      ax:[0,1,0],ang:0,spin:0,t0:0,integ:8,vao:{},life:60};wrecks=[obstacle];
    missiles=[{x:700,y:0,z:0,vx:600,vy:0,vz:0,spd:600,side:0,race:10,from:0,tgt:1,t0:4,
      life:8,trackRange:4000,dead:false,payload:'torpedo',damage:2,width:2}];`);
  b.step(.35);
  assert.equal(b.run('target.hp'),1000);
  assert.ok(b.run('obstacle.integ<8'));
  assert.equal(b.run('missiles.length'),0);
});

test('close defences use kinetic flak, organic spores, and energy pulses',()=>{
  const b=scene(14,950);
  b.run('gun.batScan=0;gun.batAcc=4;batteryFire(gun,4,1);');
  assert.ok(b.run('tracers.length>0&&tracers.every(t=>t.battery&&!t.energy)'));
  b.run('gun.race=21;equipArsenal(gun);tracers=[];gun.batAcc=4;batteryFire(gun,4,1);');
  assert.ok(b.run('plasmas.length>0&&plasmas.every(p=>p.battery&&p.kind==="spore")'));
  b.run('gun.race=9;equipArsenal(gun);plasmas=[];gun.batAcc=4;batteryFire(gun,4,1);');
  assert.ok(b.run('tracers.length>0&&tracers.every(t=>t.battery&&t.energy)'));
});

test('payload overload respects shared projectile budgets',()=>{
  const b=scene(10,900);
  b.run('missiles=Array.from({length:PAYLOAD_LIMITS.missiles},()=>({}));');
  assert.equal(b.run('launchPayload(gun,target,4,gun.arsenal.secondary,false)'),false);
  assert.equal(b.run('missiles.length'),b.run('PAYLOAD_LIMITS.missiles'));
});

test('capital deaths have distinct reactor signatures, directed vents, and delayed ruptures within budgets',()=>{
  const b=scene(10);
  b.run('gun.dvx=90;gun.dvy=12;gun.dvz=-25;deathFlourish(gun,4);');
  assert.equal(b.run('gun.ruptureStyle'),'reactor');
  assert.ok(b.run('flashes.some(f=>f.c===11)&&flashes.some(f=>f.c===2)'));
  assert.ok(b.run('flashes.some(f=>f.t0>7)&&flashes.some(f=>Math.hypot((f.vx||0)-90,(f.vy||0)-12,(f.vz||0)+25)>50)'));
  assert.ok(b.run('flashes.every(f=>f.c!==30)&&flashes.length<=MAX_FLASHES&&beams.length<=2400'));
  b.run('gun.race=21;flashes=[];deathFlourish(gun,4);');
  assert.equal(b.run('gun.ruptureStyle'),'organic');
  assert.ok(b.run('flashes.some(f=>f.c===13)'));
});

test('every fleet has a distinct signature and flag transfer changes cadence without resetting reload',()=>{
  const b=scene(10,900);
  assert.equal(b.run('new Set(FLEET_SIGNATURES.map(row=>row[0])).size'),23);
  b.run('battleAI.story={sides:[{flag:0},{flag:1}]};gun.secondaryAt=0;layeredFire(gun,4);var ready=gun.secondaryAt;');
  assert.ok(b.run('gun.arsenal.signature.flagship&&missiles.length===3&&missiles.every(m=>m.style==="salvo")'));
  b.run('battleAI.story.sides[0].flag=99;layeredFire(gun,4.1);');
  assert.ok(b.run('!gun.arsenal.signature.flagship&&gun.secondaryAt===ready'));
});

test('corona charges before release, can be interrupted, and still needs a contact',()=>{
  const b=scene(5,900);
  b.run('gun.secondaryAt=0;layeredFire(gun,4);');
  assert.ok(b.run('gun.chargeUntil===4.75&&tracers.length===0'));
  b.run('gun.stunT=4.6;layeredFire(gun,4.3);');
  assert.ok(b.run('!gun.chargeUntil&&tracers.length===0'));
  b.run('battleAI.index(ships,4.75,[],[]);battleAI.scan(gun,4.75);layeredFire(gun,4.75)');
  assert.ok(b.run('gun.chargeUntil===5.5&&tracers.length===0'));
  b.run('battleAI.index(ships,5.5,[],[]);battleAI.scan(gun,5.5);layeredFire(gun,5.5)');
  assert.ok(b.run('!gun.chargeUntil&&tracers.length===2&&tracers.every(p=>p.style==="ion")'));
});

test('close sweep uses the ordinary secondary clock and fans out from live mounts',()=>{
  const b=scene(7,750);
  b.run('gun.secondaryAt=0;layeredFire(gun,4);');
  assert.ok(b.run('plasmas.length===3&&plasmas.every(p=>p.style==="sweep")&&gun.secondaryAt>8'));
  b.run('prepareProjectileLaunches(plasmas,4.3,6);');
  assert.ok(b.run('plasmas.every(p=>!p.pending)&&plasmas[0].vz*plasmas[2].vz<0'));
});

test('dense battle scans rotate the sampled third',()=>{
  const b=scene(9,950);
  b.run('foeCache[1]=Array(162).fill({...target,x:50000});foeCache[1][2]=target;gun.batScan=0;batteryFire(gun,4,0);');
  assert.equal(b.run('gun.batFoes.length'),0);
  b.run('batteryFire(gun,5,0);batteryFire(gun,6,0);');
  assert.ok(b.run('gun.batFoes.includes(target)'));
});
