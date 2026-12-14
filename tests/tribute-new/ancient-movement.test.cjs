const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('all eight hulls bank out of the jump before their first discharge',()=>{
  const b=loadBattle({cores:1});
  b.start(17,5,1101,20);
  // Keep the actual forged hulls and berths. Start their clocks together so
  // each gets exactly three seconds of flight with the same visible foe.
  b.run(`
    endIntro();warT0=battleTime=0;ionNext=[Infinity,Infinity];
    fieldBodies=[];worldBodies=[];battleAI.setField(null);battleAI.story.ready=false;
    const host=ships.filter(s=>s.race===17),lure=ships.find(t=>t.side===1&&!t.hulls);
    for(const s of ships){
      if(s.race===17){s.delay=0;s.arr=false;s.start=[s.x,s.y,s.z];}
      else if(s===lure)Object.assign(s,{delay:-1,arr:true,grace:false,x:3500,y:0,z:0,squad:-1});
      else s.dead=true;
    }
  `);
  b.step(3);
  const rows=b.run(`host.map(s=>({id:s.fo,d:V.len(V.sub(s.start,[s.x,s.y,s.z])),vy:s.vy,
    bank:s.roll,hunting:s.foFlight?.target===lure.id,fired:!!s.foEvent,bumped:s.bumpT!=null}))`);
  assert.equal(rows.length,8);
  for(const r of rows){
    assert.ok(r.hunting&&!r.fired&&!r.bumped,JSON.stringify(r));
    assert.ok(r.d>600&&Math.abs(r.bank)>.25,JSON.stringify(r));
  }
  assert.ok(rows.some(r=>r.vy>150)&&rows.some(r=>r.vy<-150),'split above and below the approach');
  assert.ok(rows.some(r=>r.bank>.6)&&rows.some(r=>r.bank<-.6),'opposite banks');
  b.run('pilotId=host[0].id;keys.add("z")');
  b.step(.1);
  assert.equal(b.run('host[0].mood'),'PLAYER');
});

// Isolate a single pass so a victim cannot die halfway through it.
function encounter(){
  const b=loadBattle();
  b.run(`
    const drive=FO_FLIGHT[4],hunter={id:0,seed:84,race:17,fo:4,hulls:30,side:0,
      x:0,y:0,z:0,yaw:0,roll:0,pitch:0,v:0,vy:0,slen:3400,exL:1700,exY:57,exZ:863,
      spd:drive.speed*.58,spdMax:drive.speed,bodyTurn:drive.turn,turn:.1,hp:800,hpMax:800,
      squad:-1,arr:true,vao:true,dead:false,hurtT:-50};
    const quarry={id:1,race:0,side:1,x:4900,y:0,z:0,yaw:Math.PI,vx:0,vy:0,vz:0,
      v:0,slen:50,arr:true,vao:true,hp:30,hpMax:30,dead:false};
    ships=[hunter,quarry];battleTime=warT0=0;
    let maxMove=0,maxAngle=0,maxDeltaV=0;
    function fly(seconds){
      const h=hunter;
      for(let i=0;i<Math.round(seconds*30);i++){
        const p=[h.x,h.y,h.z],q=battleAI.bodyQuaternion(h),v=trafficVelocity(h);
        quarry.x+=quarry.vx/30;battleTime+=1/30;
        battleAI.index(ships,battleTime,[],[]);foMove(h,battleTime,1/30);
        maxMove=Math.max(maxMove,V.len(V.sub([h.x,h.y,h.z],p)));
        maxAngle=Math.max(maxAngle,ArmadaBattleAI.Attitude.angle(q,h.bodyQ));
        maxDeltaV=Math.max(maxDeltaV,V.len(V.sub(trafficVelocity(h),v)));
      }
      const n=V.norm([quarry.x-h.x,quarry.y-h.y,quarry.z-h.z]);
      return {phase:h.foFlight.phase,target:h.foFlight.target,closing:V.dot(n,trafficVelocity(h)),
        cross:V.len(V.cross(n,trafficVelocity(h))),y:h.y,maxMove,maxAngle,maxDeltaV};
    }
  `);
  return b;
}

test('a pursuer draws a real feint, followed by an inclined flanking pass',()=>{
  const run=vx=>encounter().run(`(()=>{
    fly(2.1);
    Object.assign(quarry,{x:hunter.x+4400,y:hunter.y,z:hunter.z,vx:${vx}});
    return [fly(1.65),fly(2.8),fly(1)];
  })()`);
  const [bait,cross,orbit]=run(-140);
  assert.notEqual(run(140)[0].phase,'feint','no bait for a fleeing ship');
  assert.equal(bait.phase,'feint');
  assert.ok(bait.closing<-150&&bait.cross>300,JSON.stringify(bait));
  assert.equal(cross.phase,'surge');
  assert.ok(cross.closing>150&&cross.cross>550&&Math.abs(cross.y-bait.y)>800,JSON.stringify(cross));
  assert.equal(orbit.phase,'circle');
  assert.ok(orbit.maxMove<40&&orbit.maxAngle<.05&&orbit.maxDeltaV<45,JSON.stringify(orbit));
});

test('a charge redirects the hunt and the ship banks away from a dead mark without snapping',()=>{
  const r=encounter().run(`(()=>{
    fly(1);
    ships.push({...quarry,id:2,x:5200,z:1800},{...quarry,id:3,x:600,cloaked:true});
    hunter.foCharge={target:2,at:battleTime};
    const charge=fly(1.6);
    ships[2].dead=true;hunter.foCharge=null;
    hunter.foEvent={target:2,point:[5200,0,1800],at:battleTime,until:battleTime+2.6};
    const peel=fly(2.4);
    return {charge,peel};
  })()`);
  assert.equal(r.charge.phase,'charge');
  assert.equal(r.charge.target,2);
  assert.equal(r.peel.phase,'peel');
  assert.equal(r.peel.target,1,'reacquires a visible enemy');
  assert.ok(r.peel.maxMove<40&&r.peel.maxAngle<.05&&r.peel.maxDeltaV<45,JSON.stringify(r));
});

test('turn clearance preserves sideways flight and keeps the swept collision solver active',()=>{
  const b=encounter();
  const r=b.run(`(()=>{
    const other={...quarry,x:2600,slen:800,exL:400,exY:100,exZ:200};
    ships[1]=other;prepareTraffic(0);
    const want=foGiveRoom(hunter,[800,0,400],hunter.spdMax);
    other.x=2000;other.vx=-30;hunter.vx=60;
    collide(.1);
    return {want,touch:trafficContact(trafficBox(hunter,.1),trafficBox(other,.1))};
  })()`);
  assert.ok(r.want[0]<200&&r.want[2]===400);
  assert.equal(r.touch,null,'an overlapping pair is separated by the ordinary solver');
});
