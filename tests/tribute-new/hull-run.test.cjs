const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function encounter(){
  const b=loadBattle();
  b.start(5,6,42,24); b.run(`
    endIntro();fieldBodies=[];worldBodies=[];wrecks=[];warT0=0;battleTime=20;intro=null;ionNext=[Infinity,Infinity];
    var wing=ships.slice(8,11),cap=ships[25],beats=[],shots=[];
    function warBeat(kind,s,t,now,point){beats.push([kind,s.id,t.id,now,point]);}
    for(const s of ships)s.trafficPrevious=null,s.dead=s!==cap&&!wing.includes(s);
    Object.assign(cap,{x:0,y:0,z:0,v:20,vx:20,vy:0,vz:0,yaw:0,roll:0,pitch:0,arr:true,delay:0,grace:false,abandoned:true,bodyQ:null});
    for(const [i,s] of wing.entries()){
      Object.assign(s,{x:-430-i*64,y:cap.exY+100+i*16,z:cap.exZ+(i===0?0:i===1?56:-56),
        v:195,vx:195,vy:0,vz:0,yaw:0,roll:0,pitch:0,arr:true,delay:0,grace:false,cool:0,thrustA:[0,0,0],bodyQ:null,secondaryAt:1000});
      s.ai.plan={goal:[0,0,0],boost:1,mode:'ATTACK',target:cap.id};
    }
    battleAI.moveCapital=(s,now,dt)=>{s.x+=s.vx*dt;};
    battleAI.destination=(s,now)=>{battleAI.scan(s,now);return s.ai.plan};
    const baseFire=fireBeam;fireBeam=(s,...args)=>{const ok=baseFire(s,...args);if(ok)shots.push([s.id,battleTime]);return ok;};
  `);
  return b;
}

test('three fighters follow a moving deck, hit one station and break clear on thrust',()=>{
  const b=encounter();
  const q=b.run(`(()=>{
    const start=cap.hp,rate=batteryRate(cap),lead=wing[0];
    let group,run=0,escaping=0,peak=0,near=Infinity,firstHit=false,flame=false;
    for(let i=0;i<255;i++){
      const v=trafficVelocity(lead);battleTime+=1/30;simStep(battleTime,1/30);
      group??=lead.strafe?.group;
      peak=Math.max(peak,30*V.len(V.sub(trafficVelocity(lead),v)));
      run=Math.max(run,wing.filter(s=>s.strafe?.phase==='run').length);
      escaping=Math.max(escaping,wing.filter(s=>s.strafe?.phase==='escape').length);
      if(group)near=Math.min(near,V.len(V.sub(gunWorld(cap,group.site.m,battleTime),[lead.x,lead.y,lead.z])));
      if(shots.length&&!firstHit)firstHit=cap.hp===start;
      if(group?.site.burst)flame||=flashes.some(f=>f.t0>group.site.burst&&f.spill>2);
    }
    return {run,escaping,peak,near,firstHit,flame,beat:beats.length,kind:beats[0]?.[0],shots:shots.length,
      survivors:wing.filter(s=>!s.dead&&!s.strafe).length,loss:cap.lostMounts?.size,damage:start-cap.hp,
      silent:group&&cap.lostMounts?.has(group.site.key)&&!mountFaces(cap,lead,group.site.m,battleTime)&&batteryRate(cap)<rate};
  })()`);
  assert.equal(q.run,3,JSON.stringify(q));
  assert.ok(q.escaping>=2&&q.survivors===3&&q.peak<310&&q.near<185,JSON.stringify(q));
  assert.ok(q.beat===1&&q.kind==='strafe'&&q.shots>0&&q.firstHit&&q.damage>0&&q.flame,JSON.stringify(q));
  assert.ok(q.loss===1&&q.silent);
});

test('a dry pass causes no damage and the player and retreat orders take priority',()=>{
  const b=encounter();
  const result=b.run(`(()=>{
    const hp=cap.hp;
    for(const f of wing)f.cool=1000;
    for(let i=0;i<200;i++){
      battleTime+=1/30;simStep(battleTime,1/30);
      if(i===3){
        pilotId=wing[1].id;flyStrafe(wing[1],squads[0],wing[1].ai.plan,battleTime);pilotId=null;
        flyStrafe(wing[2],squads[0],{mode:'RETREAT'},battleTime);
        if(wing[1].strafe||wing[2].strafe)return false;
      }
    }
    return beats.length===1&&cap.hp===hp&&!cap.lostMounts&&!shots.length;
  })()`);
  assert.ok(result);
});

test('a protruding station catches a swept round and the hull masks the far station',()=>{
  const b=loadBattle();
  const result=b.run(`(()=>{
    const cap={x:0,y:0,z:0,yaw:0,race:5,slen:1200,exL:600,exY:85,exZ:140,hulls:10,
      meta:{klass:'TEST'},guns:[[320,85,0],[-320,-85,0]]};
    fitExposedStations(cap);
    const top=weaponSegmentHit([320,200,0],[320,-200,0],cap,0);
    const bottom=weaponSegmentHit([320,-200,0],[320,200,0],cap,0);
    const miss=weaponSegmentHit([200,140,0],[440,140,0],cap,0);
    return {topY:200-top*400,bottomY:-200+bottom*400,miss};
  })()`);
  assert.ok(result.topY>85&&result.bottomY<0);
  assert.equal(result.miss,null);
});
