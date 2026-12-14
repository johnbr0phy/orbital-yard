const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function scene(){
  const b=loadBattle();
  b.run(`
    battleTime=4;warT0=0;winner=null;counts=[1,1];ionNext=[Infinity,Infinity];
    const shooter={id:1,side:0,race:5,seed:12,x:0,y:0,z:0,yaw:0,v:0,vx:0,vy:0,vz:0,
      slen:20,exL:10,exY:3,exZ:5,rad:8,hp:100,hpMax:100,arr:true,vao:{},delay:-1,
      grace:false,dead:false,squad:-1,spd:60,spdMax:90,turn:1,stn:[0,0,0],
      guns:[[10,0,-2],[10,0,2]],meta:{klass:'TIE FIGHTER'}};
    const foe={...shooter,id:0,side:1,race:6,seed:23,x:150,stn:[150,0,0],
      guns:[[10,0,0]],meta:{klass:'X-WING'}};
    ships=[foe,shooter];foeCache[0]=[shooter];foeCache[1]=[foe];
    battleAI.reset(42);for(const s of ships)battleAI.equip(s);
    battleAI.index(ships,4);battleAI.scan(shooter,4);
    shooter.mark=-1;
  `);
  return b;
}

test('both linked bolts and free-flying plasma identify the intended ship, including id zero',()=>{
  const b=scene();
  assert.ok(b.run('fireBeam(shooter,foe,4,0,0,0,1,false)'));
  b.run("plasmaShot(shooter,foe,4,weaponSolution(shooter,foe,4),380,'caster')");
  assert.equal(b.run('tracers.length'),2);
  assert.equal(b.run('plasmas.length'),1);
  assert.ok(b.run(`[...tracers,...plasmas].every(p=>p.from===1&&p.cameraTarget===0&&
    p.target==null&&p.seek==null&&p.tgt==null)`));
});

test('delayed rounds retain the original aim independently of a later squad order',()=>{
  const b=scene();
  for(const kind of ['rail','plasma']){
    assert.ok(b.run(`launchPayload(shooter,foe,4,{kind:'${kind}',range:900,minRange:0,
      speed:450,rounds:2,interval:.1,damage:1},true)`));
  }
  assert.ok(b.run('[tracers,plasmas].every(pool=>pool.length===2&&!pool[0].pending&&pool[1].pending)'));
  b.run(`shooter.mark=1;prepareProjectileLaunches(tracers,4.12,8);
    prepareProjectileLaunches(plasmas,4.12,8)`);
  assert.ok(b.run(`[...tracers,...plasmas].every(p=>!p.dead&&!p.pending&&p.cameraTarget===0&&
    p.target==null&&p.seek==null&&p.tgt==null)`));
});

test('close defences use their own contact, while manual fire has no implied opponent',()=>{
  const b=scene();
  b.run('shooter.pilotTarget=0');
  assert.ok(b.run('pilotFire(shooter,4)'));
  assert.ok(b.run('tracers.length===1&&tracers[0].cameraTarget==null'));
  b.run(`tracers=[];shooter.slen=80;shooter.batAcc=2;shooter.batScan=10;shooter.batFoes=[foe];
    batteryFire(shooter,4,1/30);`);
  assert.ok(b.run('tracers.length>0&&tracers.every(p=>p.battery&&p.cameraTarget===0)'));
});

test('deleting camera metadata leaves flight, damage and combat randomness unchanged',()=>{
  function run(strip){
    const b=scene();
    assert.ok(b.run('fireBeam(shooter,foe,4,0,0,0,1,false)'));
    b.run('shooter.abandoned=foe.abandoned=true');
    if(strip)b.run('for(const p of tracers)delete p.cameraTarget');
    const before=b.run('foe.hp');
    b.step(1/30);
    assert.ok(b.run('tracers.length>0'));
    const flight=b.run('JSON.stringify(tracers.map(p=>[p.x,p.y,p.z,p.vx,p.vy,p.vz]))');
    b.step(.5);
    assert.ok(b.run('foe.hp')<before);
    return [flight,b.run('foe.hp'),b.run('combatRandom()')];
  }
  assert.deepEqual(run(false),run(true));
});

test('the recorded opponent can still evade an unguided shot',()=>{
  const b=scene();
  assert.ok(b.run('fireBeam(shooter,foe,4,0,0,0,1,false)'));
  b.run('shooter.abandoned=foe.abandoned=true;foe.z=120');
  const before=b.run('foe.hp');
  b.step(.5);
  assert.equal(b.run('foe.hp'),before);
});
