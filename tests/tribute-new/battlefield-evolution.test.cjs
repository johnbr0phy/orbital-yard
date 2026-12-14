const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function field(options={}){
  const b=loadBattle(options);
  b.run(`
    warT0=0;battleTime=20;
    function piece(uid,x,z){
      return {uid,src:22,t0:15,x,y:0,z,vx:0,vy:0,vz:0,rad:50,extents:[32,26,29],
        paintLength:340,yaw:0,ax:[0,1,0],ang:0,spin:.02,vao:{},integ:5,life:80};
    }
    function craft(hp){
      return {id:0,seed:11,race:6,side:0,slen:20,exL:10,exY:3,exZ:4,vao:{},arr:true,
        x:0,y:0,z:0,yaw:0,pitch:0,roll:0,vx:100,vy:0,vz:0,v:100,spd:100,spdMax:150,
        hp,hpMax:100,exhaust:[[-8,0,2,1],[-8,0,-2,1]],faultPort:[-8,0,2,1]};
    }
    var s=craft(100);ships=[s];battleAI.equip(s);
    s.ai.plan={goal:[3200,0,0],mode:'SEARCH'};
  `);
  return b;
}

test('a concentration causes an early detour that respects drift, clearing, helm and a committed cover run',()=>{
  const b=field();
  b.run(`
    wrecks=[piece(0,700,0)];
    function chart(){
      battleTime+=1;prepareTraffic(battleTime);debrisPilot(s,battleTime);
      return s.debrisGoal?.[2]||0;
    }
  `);
  assert.equal(b.run('chart()'),0);
  const side=b.run('wrecks.push(piece(1,610,36),piece(2,550,-25));chart()');
  assert.ok(Math.abs(side)>130,side);
  assert.equal(b.run('s.wreckRun={};chart()'),0);
  assert.equal(b.run('s.wreckRun=null;pilotId=s.id;chart()'),0);
  assert.equal(b.run('pilotId=null;for(const w of wrecks)w.vz=140;chart()'),0);
  assert.ok(b.run('for(const w of wrecks)w.vz=0;chart()'));
  assert.equal(b.run('for(const w of wrecks)damageDebris(w,30,battleTime,[w.x,w.y,w.z]);chart()'),0);
});

test('a relief flight changes its approach bearing around a moving wreck field and keeps its assignment',()=>{
  const b=field();
  b.run(`
    s.delay=0;
    var enemy=Object.assign(craft(100),{id:1,side:1,x:1300,z:50});ships.push(enemy);
    s.ai.contacts.set(1,battleAI.snapshot(enemy,20));
    var clear=reliefPicture(0,20).orders.relief;
    const f=[Math.cos(clear.yaw),0,Math.sin(clear.yaw)];
    wrecks=[400,600,800].map((distance,i)=>piece(i,clear.p[0]-distance*f[0],clear.p[2]-distance*f[2]));
    var around=reliefPicture(0,20).orders.relief;
  `);
  assert.ok(b.run('around.target===clear.target&&V.len(V.sub(around.goal,clear.goal))===0&&Math.abs(around.yaw-clear.yaw)>.2'));
  assert.ok(b.run('for(const w of wrecks)w.dustT=20;reliefPicture(0,20).orders.relief.yaw===clear.yaw'));
});

test('bank failure, relight and loss of lift are continuous and depend on the local world',()=>{
  const b=field();
  const result=b.run(`(()=>{
    const home={center:[0,-1052000,0],radius:1000000,atmoK:1};
    worldBodies=[home];
    const simulate=(hp)=>{
      const o=craft(hp);battleAI.equip(o);o.hp=o.hpMax*hp/100;
      let peak=0,minY=0,maxStep=0;
      for(let i=0;i<390;i++){
        const now=i/30,dt=1/30,q=battleAI.bodyQuaternion(o);
        orbitalControl(o,now);
        battleAI.moveShip(o,dt,{speed:100,vertical:0});
        battleAI.helmAttitude(o,now,dt);
        applyAtmosphere(o,now,dt);
        maxStep=Math.max(maxStep,ArmadaBattleAI.Attitude.angle(o.bodyQ,q));
        peak=Math.max(peak,Math.abs(ArmadaBattleAI.Attitude.angles(o.bodyQ).roll));
        minY=Math.min(minY,o.y);
      }
      return {peak,minY,maxStep,vy:o.vy,cap:battleAI.bodyLimits(o).rate/30,relit:o.liftRestored,failed:!!o.orbitalLoss};
    };
    const stable=simulate(95),relit=simulate(23),lost=simulate(8);
    worldBodies=[{...home,center:[0,-1160000,0]}];const high=simulate(8);
    worldBodies=[home];pilotId=0;const helm=simulate(8);
    return {stable,relit,lost,high,helm};
  })()`);
  const {stable,relit,lost,high,helm}=result;
  assert.equal(stable.minY+high.minY+helm.minY,0);
  assert.ok(relit.relit&&!relit.failed&&relit.minY<-25&&Math.abs(relit.vy)<1,JSON.stringify(result));
  assert.ok(lost.failed&&lost.vy<-65&&lost.minY<-400&&lost.peak>.6,JSON.stringify(result));
  assert.ok(lost.maxStep<=lost.cap+1e-6);
});

test('fires follow actual scars on a rotating hulk, cool and stay within the sprite pool',()=>{
  const b=field({coarse:true});
  b.run(`
    sphereVis=()=>true;rtH=700;cam.ex=cam.ey=0;cam.ez=180;
    const mark=[12,9,2];s.scars=[{local:mark}];
    var w={...piece(3,40,10),disabled:true,src:0,ang:.77};wrecks=[w];
    function error(){
      const point=gunWorld(debrisProxy(w),mark,20,true);
      return appendWreckFires(20,[],0)===1&&V.len(V.sub(point,flPool))<.001;
    }
  `);
  assert.ok(b.run('error()&&appendWreckFires(14,[],0)===0'));
  assert.ok(b.run('w.x+=10;w.ang+=.58;error()&&appendWreckFires(60,[],0)===0'));
  assert.equal(b.run('wrecks=Array(60).fill(w);appendWreckFires(20,[],0)'),10);
  assert.ok(b.run('appendWreckFires(20,[],flPool.length/7-1)===flPool.length/7'));
  assert.equal(b.run('w.shatter=true;appendWreckFires(20,[],0)'),0);
});

test('headless battle flight clears a field on thrust and resumes the approach',()=>{
  const b=loadBattle(); b.start(5,6,42,16,[-1,-1]);
  const result=b.run(`(()=>{
    endIntro();warT0=0;battleTime=20;
    const s=ships.find(t=>!t.hulls&&t.slen<13&&t.side===0),enemy=ships.find(t=>t.slen<20&&t.side===1);
    for(const t of ships)t.dead=t!==s&&t!==enemy;
    for(const t of [s,enemy])Object.assign(t,{x:t===s?0:6000,y:0,z:0,yaw:0,roll:0,pitch:0,arr:true,
      delay:0,grace:false,cool:1000,squad:-1,v:120,vx:120,vy:0,vz:0,thrustA:[0,0,0]});
    worldBodies=[];fieldBodies=[];
    const goal=[4100,0,0];s.reliefGoal=goal;
    battleAI.destination=t=>t.ai.plan={goal,boost:1,mode:'SEARCH',target:-1};
    wrecks=[-60,0,60].map((z,i)=>({uid:i,src:42,x:890,y:0,z,vx:0,vy:0,vz:0,extents:[42,38,25],
      rad:64,paintLength:400,ang:0,yaw:0,ax:[0,1,0],spin:.005,t0:17,life:70,vao:{},integ:40}));
    let lateral=0,detour=false,step=0;
    for(let i=0;i<320&&!s.dead;i++){
      const p=[s.x,s.y,s.z];
      battleTime+=1/30;simStep(battleTime,1/30);
      step=Math.max(step,V.len(V.sub(p,[s.x,s.y,s.z])));
      lateral=Math.max(lateral,Math.abs(s.z));detour||=!!s.debrisGoal;
    }
    return {detour,lateral,step,x:s.x,alive:!s.dead,clear:!s.debrisGoal};
  })()`);
  assert.ok(result.alive&&result.detour&&result.clear&&result.lateral>80&&result.x>1100&&result.step<9,JSON.stringify(result));
});

test('a falling ship can graze an airless moon, but a hard radial impact ends the flight',()=>{
  const b=loadBattle();b.start(5,6,42,12,[-1,-1]);
  const result=b.run(`(()=>{
    endIntro();warT0=0;battleTime=18;fieldBodies=[];
    const s=ships.find(t=>t.slen<50&&!t.hero),foe=ships.find(t=>t.side!==s.side);
    const moon={radius:10000,center:[10000,0,0],kind:1,atmoK:0};
    worldBodies=[moon];
    Object.assign(s,{x:0,y:0,z:0,arr:true,grace:false,hp:s.hpMax*.08,vx:5,vy:130,vz:0,lastHit:foe.id});
    orbitalControl(s,17);orbitalControl(s,18);planetContacts();
    const skim=!s.dead&&s.vy===130&&Math.abs(s.vx)<1e-6&&s.x<0;
    s.x=0;s.vx=70;const kills=foe.kills;planetContacts();
    return {skim,lost:s.dead&&!s.hp,uncredited:foe.kills===kills};
  })()`);
  assert.ok(result.skim&&result.lost&&result.uncredited,JSON.stringify(result));
});
