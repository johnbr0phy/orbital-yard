const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function scene(size){
  const b=loadBattle({modules:true,cores:1});
  b.start(5,6,42,size);
  b.run('endIntro();fieldBodies=[];worldBodies=[];wrecks=[];warT0=0;battleTime=20;intro=null;ionNext=[Infinity,Infinity];');
  return b;
}

test('traffic predicts first contact when a scan ends inside a cruiser',()=>{
  const b=loadBattle();
  const r=b.run(`(()=>{
    const hull={y:0,z:0,yaw:0,roll:0,pitch:0,vy:0,arr:true,vao:true,race:5,exY:5,exZ:5};
    const f={...hull,id:0,x:0,slen:20,exL:10,v:200};
    const cruiser={...hull,id:1,x:1250,slen:700,exL:350,v:0,hulls:10};
    ships=[f,cruiser];wrecks=[];prepareTraffic(4);trafficPilot(f,4);
    return {time:f.trafficHitAt-4,brake:f.trafficBrake};
  })()`);
  assert.ok(Math.abs(r.time-4.35)<1e-6,JSON.stringify(r));
  assert.ok(r.brake>.8);
});

test('head-on fighters bank and split in three dimensions without stopping or teleporting',()=>{
  const b=scene(12);
  b.run(`
    var pair=[0,1].map(side=>ships.find(s=>s.side===side&&s.slen<30&&weaponProfile(s).fixed));
    for(const q of ships)q.dead=!pair.includes(q);
    for(const [i,f] of pair.entries()){
      Object.assign(f,{x:i?285:-285,y:0,z:0,v:235,vx:i?-235:235,vy:0,vz:0,yaw:i?Math.PI:0,
        roll:0,pitch:0,arr:true,delay:0,grace:false,cool:999,thrustA:[0,0,0],bodyQ:null,secondaryAt:1000,squad:-1});
    }
    battleAI.destination=(f,now)=>{
      battleAI.scan(f,now);
      return f.ai.plan={goal:[0,0,0],boost:1,mode:'ATTACK',target:pair[1-f.side].id};
    };`);
  const result=b.run(`(()=>{
    let slow=Infinity,peakStep=0,bank=0,nearest=Infinity;
    const [a,b]=pair;
    for(let i=0;i<60;i++){
      battleTime+=1/30;simStep(battleTime,1/30);
      nearest=Math.min(nearest,Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z));
      for(const f of pair){
        slow=Math.min(slow,f.speed3d);bank=Math.max(bank,Math.abs(f.roll));
        peakStep=Math.max(peakStep,V.len(V.sub([f.x,f.y,f.z],f.trafficPrevious)));
      }
    }
    return {slow,bank,peakStep,nearest,crossed:a.x>b.x,split:a.y*b.y<0&&a.z*b.z<0};
  })()`);
  assert.ok(result.crossed&&result.split&&result.nearest>40,JSON.stringify(result));
  assert.ok(result.slow>125&&result.bank>.3&&result.peakStep<14,JSON.stringify(result));
});

test('a lone fighter sweeps across a moving deck, rounds the end and clears it on thrust',()=>{
  const b=scene(24);
  b.run(`
    var f=ships.find(s=>s.side===0&&s.slen<30&&weaponProfile(s).fixed),cap=ships[25];
    for(const q of ships)q.dead=q!==f&&q!==cap;
    Object.assign(cap,{x:0,y:0,z:0,v:20,vx:20,vy:0,vz:0,yaw:0,roll:0,pitch:0,arr:true,
      delay:0,grace:false,abandoned:true,bodyQ:null,exL:460,exY:70,exZ:170,slen:920});
    Object.assign(f,{x:-380,y:200,z:40,v:195,vx:195,vy:0,vz:0,yaw:0,roll:0,pitch:0,arr:true,
      delay:0,grace:false,cool:999,thrustA:[0,0,0],bodyQ:null,secondaryAt:1000});
    battleAI.moveCapital=(c,now,dt)=>{c.x+=c.vx*dt;};
    battleAI.destination=(s,now)=>{
      battleAI.scan(s,now);
      return s.ai.plan={goal:[cap.x,cap.y,cap.z],boost:1,mode:'ATTACK',target:cap.id};
    };`);
  const r=b.run(`(()=>{
    let closest=Infinity,slow=Infinity,round=false,contacts=0,cruise=0;
    const resolve=resolveTraffic;
    resolveTraffic=(...args)=>{const hit=resolve(...args);if(hit)contacts++;return hit;};
    for(let i=0;i<210;i++){
      battleTime+=1/30;simStep(battleTime,1/30);
      if(!f.flyby)continue;
      if(f.flyby.gap<150)cruise++;
      closest=Math.min(closest,f.flyby.gap);slow=Math.min(slow,f.speed3d);
      if(f.flyby.clearAt&&f.x>cap.x+cap.exL&&f.vy<-60)round=true;
    }
    return {closest,slow,round,contacts,cruise,clear:!f.dead&&!f.flyby&&f.x>cap.x+cap.exL};
  })()`);
  assert.ok(r.closest>15&&r.cruise>45&&r.slow>125,JSON.stringify(r));
  assert.ok(r.round&&r.clear&&r.contacts===0,JSON.stringify(r));
});

test('a slow formation slot cannot pin a fighter against an overtaking friendly hull',()=>{
  const b=loadBattle();
  const speed=b.run(`(()=>{
    const shared={y:0,z:0,yaw:0,roll:0,pitch:0,vy:0,arr:true,vao:true,race:9,exY:12,exZ:20,form:true,squad:2};
    const f={...shared,id:0,x:190,slen:15,exL:8,v:87,spdMax:355};
    const cap={...shared,id:1,x:0,slen:258,exL:129,v:190,hulls:1};
    ships=[f,cap];wrecks=[];prepareTraffic(4);trafficPilot(f,4);
    const lane=skimClearance(f,trafficBodies.get(f.nearDeck),87,null);
    return lane[0];
  })()`);
  assert.ok(speed>190&&speed<=355,'must be able to pull clear under its own power');
});

test('the director can join a deck pass in chase and skips one that is already leaving',()=>{
  const b=loadBattle({interactive:true});
  b.run(`
    warT0=0;battleTime=20;fieldBodies=[];worldBodies=[];
    const active={arr:true,vao:true,y:0,z:0,yaw:0,pitch:0,roll:0,v:160,hp:10,hpMax:10};
    ships=[{...active,id:0,x:0,side:0,slen:14,ai:{target:1},flyby:{target:1,gap:220,until:25}},
           {...active,id:1,x:650,side:1,slen:700,hulls:10}];
    function choose(){return cinemaPickFlight({battleJoined:true,subject:1,clock:30,started:25,kind:'capital'},20);}
  `);
  const shot=b.run('choose()');
  assert.ok(shot&&shot.id===0&&shot.other===1&&shot.ride&&shot.outAt===0);
  assert.equal(b.run('ships[0].flyby.clearAt=21;choose()'),null);
});
