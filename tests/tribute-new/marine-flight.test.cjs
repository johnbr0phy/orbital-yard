const test=require('node:test');
const assert=require('node:assert/strict');
const AI=require('../../armada-battle-ai-new.js');
const {loadBattle}=require('./headless-battle.cjs');

test('Marine command ships and cruisers carry their arrival burn into normal flight',()=>{
  for(const side of [0,1]){
    const b=loadBattle();
    b.start(side?14:20,side?20:14,42,24);
    const line=b.run('ships.filter(s=>s.race===20&&s.steadyCapital)');
    assert.ok(line.some(s=>s.hero)&&line.some(s=>s.hulls===50));
    const emerged=new Set(),forward=side?-1:1;
    for(let tick=0;tick<240&&emerged.size<line.length;tick++){
      b.step(1/30);
      for(const s of line){
        if(!s.arr||s.grace||emerged.has(s))continue;
        emerged.add(s);
        assert.ok(s.vx*forward>s.spd*.6,'still accelerating from rest: '+s.meta.klass);
        assert.ok((s.x-s.stn[0])*forward>s.spd*.55,'jump exit made no headway');
        assert.ok(Math.abs(s.speed3d-Math.hypot(s.vx,s.vy,s.vz))<1e-5);
      }
    }
    assert.equal(emerged.size,line.length);
  }
});

test('both Marine lines keep their berths through a screen and break into a broadside at contact',()=>{
  for(const side of [0,1]){
    const m=new AI.FleetMinds(AI.PROFILES.map(()=>({hold:500})));
    const f=side?-1:1;
    const s={id:0,race:20,side,seed:57,arr:true,steadyCapital:true,squad:-1,
      x:-2400*f,y:580,z:410,yaw:side?Math.PI:0,roll:0,pitch:0,hp:100,hpMax:100,
      slen:1400,exL:700,exZ:410,v:95,vx:f*95,vy:0,vz:0,spd:95,spdMax:120,turn:.1};
    s.stn=[s.x,s.y,s.z];
    const a=m.seedShip(s);
    Object.assign(a,{nextThink:Infinity,nextScan:Infinity,action:'ATTACK',orderKind:'HOLD',
      order:{kind:'HOLD',point:[-2500*f,0,0],spread:500,posture:true,until:2}});
    const hold=m.destination(s,1,true);
    assert.ok((hold.goal[0]-s.x)*f>0&&hold.goal[1]===s.y&&hold.goal[2]===s.z);
    a.order=null;
    const fighter={id:1,race:14,side:1-side,x:s.x-200*f,y:0,z:0,v:0,yaw:0,slen:18,hp:10,hpMax:10};
    a.contacts.set(1,m.snapshot(fighter,3));
    const screen=m.capitalLeg(s,3,false);
    assert.equal(screen.target,-1);
    assert.ok((screen.goal[0]-s.x)*f>1000&&screen.goal[2]===s.z);
    const peer={...fighter,id:2,slen:800,exL:400,x:s.x+1250*f,z:s.z};
    a.contacts.set(2,m.snapshot(peer,4));
    const pass=m.capitalLeg(s,4,false);
    assert.equal(pass.target,2);
    assert.ok(Math.abs(pass.goal[2]-s.z)>600,'start the crossing turn');
    assert.equal(pass.goal[1],s.y,'keep clearance from the next deck');
    a.order={kind:'HOLD',point:[100,200,300],until:10};
    assert.deepEqual(m.destination(s,5,true).goal,a.order.point,'an explicit station still overrides the pass');
  }
});
