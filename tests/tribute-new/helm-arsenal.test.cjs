const test=require('node:test');
const assert=require('node:assert/strict');
const runtimes={native:require('./headless-battle.cjs'),three:require('../three/engine-harness.cjs')};

function scene(runtime){
  const b=runtime.loadBattle();
  b.run(`
    battleTime=4;warT0=0;intro=null;winner=null;counts=[5,5];
    ships=[];beams=[];tracers=[];plasmas=[];missiles=[];flashes=[];wrecks=[];
    worldBodies=[];fieldBodies=[];ionState=[null,null];squads=[];
    function craft(id,side,race,x,L){
      const s={id,side,race,seed:421+id,x,y:0,z:0,yaw:side?Math.PI:0,roll:0,pitch:0,
        v:0,vx:0,vy:0,vz:0,spd:0,spdMax:0,turn:.1,slen:L,exL:L/2,exY:25,exZ:45,
        rad:L*.32,hulls:10,hp:1000,hpMax:1000,vao:{},arr:true,grace:false,delay:-1,
        shed:0,dead:false,squad:-1,meta:{klass:'ARTILLERY CRUISER',desig:'TEST '+id},
        guns:[[L/2,0,0]],turrets:[],lances:[],cool:10000,secondaryAt:0,artilleryAt:0,
        batScan:0,batAcc:0,batFoes:[],stn:[x,0,0],pilotThrottle:0};
      ships.push(s);equipArsenal(s);battleAI.equip(s);s.spd=s.spdMax=0;return s;
    }
    var gun=craft(0,0,10,0,600),target=craft(1,1,5,3200,400);
    battleAI.reset(42);battleAI.equip(gun);battleAI.equip(target);
    for(const s of ships){s.hp=s.hpMax=1000;s.spd=s.spdMax=0;}
    foeCache[0]=[gun];foeCache[1]=[target];pilotId=0;sel=0;watchMode='fly';
    function helmTicks(n){for(let i=0;i<n;i++){
      battleTime+=1/30;target.z+=(target.vz||0)/30;
      battleAI.index(ships,battleTime,[],[]);trackBarrels(battleTime);pilotStep(gun,battleTime,1/30);
    }}
  `);
  return b;
}

for(const [name,runtime] of Object.entries(runtimes)){
  test(name+': Space controls independent auxiliary reloads at the helm',()=>{
    const b=scene(runtime);
    b.run('helmTicks(30)');
    assert.equal(b.run('missiles.length'),0,'auxiliary weapons stay silent without Space');
    b.run("target.vz=90;keys.add(' ');helmTicks(120)");
    assert.ok(b.run('beams.some(b=>b.manual&&b.from===gun.id)'),'manual primary still fires');
    assert.ok(b.run('missiles.some(m=>m.artillery&&m.payload==="torpedo")'),'artillery can finish tracking a distant crossing target');
    assert.equal(b.run('gun.weaponFired.secondary||0'),0,'shorter range secondary cannot reach this target');
    b.run('var artilleryCount=gun.weaponFired.artillery;target.x=1200;target.z=target.vz=0;gun.weaponTracks=new Map();gun.secondaryAt=0;gun.artilleryAt=0;helmTicks(60)');
    assert.ok(b.run('missiles.some(m=>m.secondary&&m.payload==="torpedo")'),'secondary remains available inside artillery minimum range');
    assert.equal(b.run('gun.weaponFired.artillery'),b.run('artilleryCount'));
    assert.ok(b.run('tracers.some(t=>t.battery)'),'close defense crews remain active while piloting');
    b.run("var beforeRelease=missiles.length;keys.delete(' ');gun.secondaryAt=gun.artilleryAt=0;helmTicks(60)");
    assert.equal(b.run('missiles.length'),b.run('beforeRelease'),'releasing Space prevents ready auxiliaries from launching');
  });

  test(name+': pilot auxiliaries respect target selection and hull obstruction',()=>{
    const b=scene(runtime);
    b.run(`
      gun.fireHull={v:[340,-100,-100,340,100,-100,340,100,100,340,-100,100],
        i:[0,1,2,0,2,3],root:{lo:[340,-100,-100],hi:[340,100,100],ids:[0,1]}};
      keys.add(' ');helmTicks(90);
    `);
    assert.equal(b.run('missiles.length'),0,'auxiliary muzzles cannot fire through superstructure');
    b.run(`
      gun.fireHull=null;target.x=1200;target.z=target.vz=0;
      var other={...target,id:2,x:1400,z:100,seed:900,ai:null};ships.push(other);foeCache[1].push(other);
      gun.pilotTarget=other.id;gun.secondaryAt=0;helmTicks(90);
    `);
    assert.ok(b.run('missiles.some(m=>m.secondary&&m.tgt===other.id)'),'auxiliaries use the selected contact');
    assert.ok(b.run('missiles.every(m=>m.tgt===other.id)'),'they do not choose an unrelated nearer enemy');
  });
}
