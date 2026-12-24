const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function setup(renderer){
  const b=loadBattle({renderer});b.start(5,6,42,8);
  b.run(`window.audioCalls={shots:[],ships:[],beams:[],cockpit:null,ordnance:[]};
    window.ArmadaAudio={};
    bc.audio={unlocked:true,hasSamples:false,range:()=>1e6,
      shot:(...x)=>audioCalls.shots.push(x),ships:x=>audioCalls.ships=x,
      beams:x=>audioCalls.beams=x,cockpit:x=>audioCalls.cockpit=x,damage(){},
      ordnance:(...x)=>audioCalls.ordnance.push(x),impact(){},whizz(){return false;},
      setListener(){},setSlowMo(){},setIntensity(){},setDistant(){},update(){}};
    bc.ear=[0,0,0];beams=[];tracers=[];plasmas=[];missiles=[];wrecks=[];
  `);
  return b;
}
function contactSetup(renderer){
  const b=setup(renderer);
  b.run(`battleTime=4;warT0=0;intro=null;winner=null;counts=[3,3];squads=[];
    beams=[];tracers=[];plasmas=[];missiles=[];flashes=[];wrecks=[];debrisQueue=[];ionNext=[Infinity,Infinity];
    function craft(id,side,x){return {id,side,x,y:0,z:0,race:side?6:5,seed:421+id,yaw:0,v:0,vx:0,vy:0,vz:0,
      spd:0,spdMax:0,turn:.1,slen:20,exL:10,exY:3,exZ:5,rad:8,hulls:0,hp:1000,hpMax:1000,
      vao:{},arr:true,grace:false,delay:-1,shed:0,dead:false,squad:-1,meta:{klass:side?'X-WING':'TIE FIGHTER'},
      guns:[[10,0,0]],turrets:[],lances:[],damagePods:[],cool:10000,secondaryAt:10000,artilleryAt:10000,
      batScan:10000,batFoes:[],stn:[x,0,0]};}
    var gun=craft(0,0,0),target=craft(1,1,400);ships=[gun,target];
    battleAI.reset(42);battleAI.equip(gun);battleAI.equip(target);battleAI.index(ships,4,[],[]);battleAI.scan(gun,4);
    for(const s of ships){s.hp=s.hpMax=1000;s.abandoned=true;}
    foeCache[0]=[gun];foeCache[1]=[target];
    audioCalls.order=[];
    bc.audio.shot=(...x)=>{audioCalls.shots.push(x);audioCalls.order.push({type:'shot',hp:target.hp,x:x[1]});};
    bc.audio.ordnance=(...x)=>{audioCalls.ordnance.push(x);audioCalls.order.push({type:'ordnance',hp:target.hp,x:x[1]});};
  `);
  return b;
}
for(const renderer of ['native','three']){
  test(renderer+': near contacts in every projectile pool retain one launch sound before damage',()=>{
    const b=contactSetup(renderer),results=JSON.parse(b.run(`JSON.stringify((()=>{
      const results=[];let now=4;
      for(const overlap of [false,true])for(const family of ['tracer','plasma','missile']){
        tracers=[];plasmas=[];missiles=[];beams=[];audioCalls.order=[];audioCalls.shots=[];audioCalls.ordnance=[];
        target.x=400;target.y=target.z=0;target.hp=1000;target.impactFxAt=0;now+=.1;
        const start=overlap?400:375,t0=overlap?now:now-1/60;
        const round={x:start,y:0,z:0,vx:1000,vy:0,vz:0,t0,life:6,side:0,race:5,from:0,width:.5,damage:.2};
        if(family==='tracer')tracers.push({...round,energy:true,col:[1,0,0]});
        else if(family==='plasma')plasmas.push({...round,kind:'spore',ph:0});
        else missiles.push({...round,spd:1000,tgt:1,trackRange:3000,payload:'torpedo'});
        battleTime=now;simStep(now,1/30);audioShots(now);
        results.push({family,overlap,start,launches:audioCalls.order.slice(),damaged:target.hp<1000,
          retired:tracers.length+plasmas.length+missiles.length===0});
      }
      return results;
    })())`));
    assert.ok(results.every(r=>r.damaged&&r.retired),JSON.stringify(results));
    assert.deepEqual(results.map(r=>r.launches.length),[1,1,1,1,1,1],JSON.stringify(results));
    assert.ok(results.every(r=>r.launches[0].hp===1000&&r.launches[0].x===r.start),
      'admission must happen at launch, before damage or impact position replaces the origin');
  });
  test(renderer+': due kinetic and payload launches are voiced once at the current barrel',()=>{
    const b=contactSetup(renderer),r=b.run(`(()=>{
      gun.x=100;target.x=2000;
      const base={x:10,y:0,z:0,vx:1000,vy:0,vz:0,t0:4.05,life:6,side:0,race:5,from:0,muz:[10,0,0],width:.5,damage:.2};
      tracers.push({...base,launch:true,speed:1000,target:1,spread:[0,0]},
        {...base,pending:true,launchSpeed:1000,payload:'pulse',energy:true});
      plasmas.push({...base,pending:true,launchSpeed:1000,payload:'bio',kind:'spore',ph:0});
      missiles.push({...base,pending:true,launchSpeed:1000,payload:'torpedo',spd:1000,tgt:1,trackRange:3000});
      battleTime=4.1;simStep(4.1,.1);audioShots(4.1);
      return {shots:audioCalls.shots.length,ordnance:audioCalls.ordnance.length,positions:audioCalls.order.map(s=>s.x),
        muzzle:weaponMuzzle(gun,[10,0,0],4.1)[0],ready:[...tracers,...plasmas,...missiles].every(p=>!p.pending&&!p.launch)};
    })()`);
    assert.equal(r.shots,1);assert.equal(r.ordnance,3);assert.equal(r.ready,true);
    assert.ok(r.positions.every(x=>Math.abs(x-r.muzzle)<1e-9)&&r.muzzle>100);
  });
  test(renderer+': future, expired, canceled and unresolved payloads cannot enter the launch mix',()=>{
    const b=contactSetup(renderer),r=b.run(`(()=>{
      const base={x:800,y:0,z:0,vx:1000,vy:0,vz:0,t0:4,life:1,side:0,race:5,from:0,muz:[10,0,0],width:.5,damage:.2};
      for(const pool of [tracers,plasmas,missiles]){
        const type=pool===missiles?'torpedo':pool===plasmas?'bio':'pulse';
        pool.push({...base,payload:type,t0:8}, {...base,payload:type,t0:0},
          {...base,payload:type,pending:true,launchSpeed:1000,from:999},
          {...base,payload:type,dead:true});
      }
      audioShots(4);const before=audioCalls.order.length;
      battleTime=4.1;simStep(4.1,.1);audioShots(4.1);
      return {before,total:audioCalls.order.length,remaining:[...tracers,...plasmas,...missiles].map(p=>p.t0)};
    })()`);
    assert.equal(r.before,0);assert.equal(r.total,0);
    assert.deepEqual(Array.from(r.remaining),[8,8,8]);
  });
  test(renderer+': launch sounds follow actual weapon categories and ignore spent/quiet/pending visuals',()=>{
    const b=setup(renderer),r=b.run(`(()=>{
      const base={x:1,y:0,z:0,vx:1000,vy:0,vz:0,t0:battleTime,from:0,race:10};
      tracers.push({...base,energy:true},{...base,energy:true,quiet:true},{...base,launch:true},{...base,pending:true});
      plasmas.push({...base,kind:'spore'},{...base,kind:'mortar'});
      beams.push({a:[1,0,0],b:[3,0,0],race:10,from:0,t0:battleTime,coherent:true,spent:true});
      audioShots(battleTime);audioShots(battleTime);
      audioEmitters(bc.audio,battleTime);
      return {styles:audioCalls.shots.map(x=>x[0]),options:audioCalls.shots.map(x=>x[7]),beams:audioCalls.beams.length};
    })()`);
    assert.deepEqual(Array.from(r.styles),['pulse','organic','kinetic']);
    assert.equal(r.beams,0);assert.ok(r.options.every(x=>x.ship===0&&x.category));
  });
  test(renderer+': engines and cockpit get thrust during missing-asset fallback',()=>{
    const b=setup(renderer),r=b.run(`(()=>{
      for(const s of ships){s.dead=false;s.arr=true;s.engineBurn=.6;s.engineBrake=.2;s.engineBoost=.4;s.bodyThrust=.3;}
      updateAudio(1,1/60);const world=audioCalls.ships.map(s=>({throttle:s.throttle,boost:s.boost,braking:s.braking}));
      pilotId=ships[0].id;updateAudio(2,1/60);return {world,cockpit:audioCalls.cockpit};
    })()`);
    assert.ok(r.world.length>0);
    for(const s of r.world)assert.deepEqual(JSON.parse(JSON.stringify(s)),{throttle:.6,boost:.4,braking:.2});
    assert.equal(r.cockpit.throttle,.6);assert.equal(r.cockpit.boost,.4);assert.equal(r.cockpit.braking,.2);
  });
  test(renderer+': each fixed step admits launches without waiting for a render',()=>{
    const b=setup(renderer),r=b.run(`(()=>{
      for(const s of ships){s.cool=999;s.secondaryAt=s.artilleryAt=999;}
      const t={x:80000,y:80000,z:80000,vx:1600,vy:0,vz:0,t0:battleTime+1/30,life:10,side:0,race:5,from:0,energy:true,width:1};
      tracers.push(t);battleTime+=1/30;simStep(battleTime,1/30);
      const first=audioCalls.shots.filter(s=>s[1]===80000).length;
      t.dead=true;battleTime+=1/30;simStep(battleTime,1/30);
      return {first,total:audioCalls.shots.filter(s=>s[1]===80000).length,retired:!tracers.includes(t)};
    })()`);
    assert.equal(r.first,1);assert.equal(r.total,1);assert.equal(r.retired,true);
  });
}

test('native deflector sounds follow the actual hull including unshielded Imperial fighters',()=>{
 const b=setup('native');
 const results=b.run(`(()=>{
  const hits=[];bc.audio.impact=kind=>hits.push(kind);
  for(const s of [{race:5,slen:9},{race:5,slen:9,hero:true},{race:5,slen:900},{race:6,slen:17},{race:21,slen:70}]){
   audioHit(s,[0,0,0],false);
  }
  return hits;
 })()`);
 assert.deepEqual(Array.from(results),['hull','shield-crackle','shield-crackle','shield-ring','hull']);
});

test('ancient audio follows the hunter, strike point and clock without opening sound during replay',()=>{
 const b=setup('native');
 const r=b.run(`(()=>{
   const s=ships[0],calls=[];bc.audio.ancient=(...args)=>calls.push(args);
   actionCamera={subject:s.id};watchMode='action';warClock.rate=2;
   foAudio(s,0,'charge',[s.x,s.y,s.z]);foAudio(s,0,'release',[110,120,130]);
   replayState={};foAudio(s,0,'chain',[220,220,220]);foAudio(s,0,'cancel');
   return calls.length===3&&calls[0][3]===s.x&&calls[0][6]===FO_WEAPONS[0][2]/2&&
     calls[1].slice(3,6).join(',')==='110,120,130'&&calls[1][7]&&calls[2][2]==='cancel';
 })()`);
 assert.ok(r);
});

test('Tribute New holds both ion charges independently through a strike and a lost lock',()=>{
  const b=setup('native');
  const result=b.run(`(()=>{
    const calls=[],canceled=[];
    bc.audio.weapon=(style,x,y,z,g,race,size,duration)=>{
      calls.push([style,duration]);
      return {cancel(){canceled.push(x);}};
    };
    warClock.rate=2;
    for(const side of [0,1]){
      ionState[side]={};
      audioForEvent({type:'ionCharge',side,t:3,until:7+side,x:side,y:0,z:0});
    }
    updateAudio(1,1/60);const before=canceled.length;
    audioForEvent({type:'ionStrike',side:1,x:0,y:0,z:0});
    ionState[1]=null;updateAudio(2,1/60);const after=canceled.slice();
    ionState[0]=null;updateAudio(3,1/60);updateAudio(4,1/60);
    return JSON.stringify({before,after,calls,canceled});
  })()`);
  assert.deepEqual(JSON.parse(result),{
    before:0,after:[1],calls:[['ion-charge',2],['ion-charge',2.5],['ion-fire',null]],canceled:[1,0]});
});

test('the filmed cockpit owns its guns, launches and beams and hears only incoming rounds pass',()=>{
  const b=setup('native');
  const result=b.run(`(()=>{
    watchMode='action';sel=pilotId=null;actionCamera={kind:'cockpit',subject:0};
    let passes=0;bc.audio.whizz=()=>{passes++;return true;};
    for(const from of [0,1]){
      const round={from,race:5,t0:battleTime,x:-120,y:0,z:0,vx:600,vy:0,vz:0};
      tracers.push({...round,energy:true});missiles.push({...round,payload:'missile'});
      beams.push({...round,coherent:true,a:[-120,0,0],b:[10,0,0]});
    }
    audioShots(battleTime);audioEmitters(bc.audio,battleTime);
    return JSON.stringify([audioCalls.shots.map(x=>x[7].own),audioCalls.ordnance.map(x=>x[7]),
      audioCalls.beams.map(x=>x.own),passes,tracers[0].whz??false]);
  })()`);
  assert.deepEqual(JSON.parse(result),[[true,false],[true,false],[true,false],1,false]);
});

test('a gesture unlocks immediately and loads the deferred Tribute bank exactly once',async()=>{
  const b=loadBattle({modules:true,interactive:true,coarse:true});
  b.run(`bc.audio=null;document.readyState='interactive';
    window.loads=[];window.ArmadaScore={};
    window.ArmadaAudio={create(opts){
      window.audioOptions=opts;
      return {unlocked:false,running:false,volumes:()=>({master:.8}),
        unlock(){this.unlocked=this.running=true;},loadSamples(bank){loads.push(bank);}};
    }};`);
  b.dispatch('pointerdown',{});
  assert.equal(b.run('bc.audio.running'),true);
  assert.ok(b.run('audioOptions.tribute&&audioOptions.battleBed&&audioOptions.score===ArmadaScore'));
  assert.equal(b.run('loads.length'),0);
  b.run('window.TributeSounds={files:{}};document.readyState="complete"');
  b.dispatch('load');await new Promise(resolve=>setImmediate(resolve));b.dispatch('touchend',{});
  assert.equal(b.run('loads.length'),1);
  assert.equal(b.run('loads[0]===TributeSounds'),true);
});
