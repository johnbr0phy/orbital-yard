const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
const {Attitude:Q}=require('../../armada-battle-ai-new.js');
const Replay=require('../../armada-replay-new.js');

function scene(){const b=loadBattle();b.run(`
  function hull(id,x=0,y=0,z=0){return {id,x,y,z,yaw:0,roll:0,pitch:0,v:100,vx:100,vy:0,vz:0,spd:100,spdMax:160,bodyTurn:2,turn:1,seed:123+id,race:6,side:id%2,slen:20,exL:10,exY:3,exZ:5,rad:12,hp:100,hpMax:100,hulls:0,squad:-1,arr:true,vao:true,dead:false,grace:false,brUntil:0};}
  ships=[hull(0)];wrecks=[];worldBodies=[];fieldBodies=[];
`);return b;}

test('player body axes complete rotations while inertial drift keeps the trajectory',()=>{
  for(const key of ['arrowup','d','e']){
    const b=scene(),r=b.run(`(()=>{const s=ships[0];s.pilotThrottle=1;keys.add('z');keys.add('${key}');let inverted=false,vertical=false,sideways=false;for(let i=0;i<180;i++){pilotStep(s,i/30,1/30);const f=battleAI.bodyDirection(s,[1,0,0]),u=battleAI.bodyDirection(s,[0,1,0]);inverted||=u[1]<-.9;vertical||=Math.abs(f[1])>.9;sideways||=f[0]<-.9;}const f=battleAI.bodyDirection(s,[1,0,0]),mount=V.norm(V.sub(gunWorld(s,[10,0,0],6,true),[s.x,s.y,s.z])),box=trafficBox(s,6);return {inverted,vertical,sideways,x:s.x,y:s.y,z:s.z,vx:s.vx,vz:s.vz,n:Math.hypot(...s.bodyQ),mountDot:V.dot(f,mount),hullDot:V.dot(f,box.axes[0])};})()`);
    assert.ok(Math.abs(r.x-600)<1e-6&&Math.abs(r.y)<1e-6&&Math.abs(r.z)<1e-6,`${key} changed the drift trajectory`);
    assert.equal(r.vx,100);assert.equal(r.vz,0);assert.ok(Math.abs(r.n-1)<1e-10);
    assert.ok(r.mountDot>.999999&&r.hullDot>.999999,'hull, weapon mount and flight attitude agree');
    if(key==='arrowup')assert.ok(r.vertical&&r.inverted&&r.sideways,'pitch passes through both verticals and inversion');
    if(key==='d')assert.ok(r.sideways,'yaw can face against the flight path');
    if(key==='e')assert.ok(r.inverted,'roll can invert the deck');
  }
});

test('thrust redirects existing momentum over time after a body-axis turn',()=>{
  const b=scene(),r=b.run(`(()=>{const s=ships[0];s.bodyQ=ArmadaBattleAI.Attitude.fromAngles(Math.PI/2);s.pilotThrottle=1;pilotStep(s,0,1/30);const first=[s.vx,s.vz];for(let i=1;i<90;i++)pilotStep(s,i/30,1/30);return {first,last:[s.vx,s.vz]};})()`);
  assert.ok(r.first[0]>90&&r.first[1]>0&&r.first[1]<20,'the turn does not rotate momentum instantly');
  assert.ok(r.last[0]<5&&r.last[1]>150,'engines eventually establish the new trajectory');
});

test('a capital can track a fresh contact while its course carries it sideways',()=>{
  const b=scene(),r=b.run(`(()=>{const s=ships[0];Object.assign(s,{hulls:10,slen:600,spd:60,spdMax:90,turn:.12,bodyTurn:.7,v:60,vx:60});battleAI.seedShip(s);battleAI.destination=()=>({goal:[10000,0,0],mode:'ATTACK',boost:1,target:1});for(let i=0;i<240;i++){const now=i/30;s.ai.contacts.set(1,{id:1,x:-600,y:300,z:1600,seen:now,direct:true});battleAI.moveCapital(s,now,1/30);}const aim=V.norm([-600-s.x,300-s.y,1600-s.z]),f=battleAI.bodyDirection(s,[1,0,0]);return {dot:V.dot(f,aim),x:s.x,vx:s.vx,yaw:s.yaw,f};})()`);
  assert.ok(r.dot>.99);assert.ok(r.x>300&&r.vx>40);assert.ok(Math.abs(r.yaw)<.01&&r.f[0]<-.4);
});

test('autopilot recovers momentum opposite its intended course without a velocity snap',()=>{
  const b=scene(),r=b.run(`(()=>{const s=ships[0];s.vx=-100;let largest=0;for(let i=0;i<180;i++){const old=trafficVelocity(s);battleAI.moveShip(s,1/30,{speed:100});largest=Math.max(largest,V.len(V.sub(trafficVelocity(s),old)));}return {vx:s.vx,speed:s.v,largest};})()`);
  assert.ok(r.vx>99&&Math.abs(r.speed-100)<.1);assert.ok(r.largest<6,'the engines cancel the old momentum before establishing the new course');
});

test('continuous hull contact catches a rotating tip even when both endpoint boxes are clear',()=>{
  const b=scene(),r=b.run(`(()=>{const a=ships[0],b=hull(1,70,70,0);ships.push(b);Object.assign(a,{hulls:10,slen:200,exL:100,exY:3,exZ:3,v:0,vx:0,rad:101});Object.assign(b,{v:0,vx:0,exL:4,exY:4,exZ:4,rad:7});prepareTraffic(0);a.bodyQ=ArmadaBattleAI.Attitude.fromAngles(0,Math.PI/2);const endpointsClear=!trafficContact(trafficBox(a,1),trafficBox(b,1));collide(1);const f=battleAI.bodyDirection(a,[1,0,0]);return {endpointsClear,stopped:f[0]>.5&&f[1]>.2,clear:!trafficContact(trafficBox(a,1),trafficBox(b,1)),health:a.hp+b.hp};})()`);
  assert.ok(r.endpointsClear&&r.stopped&&r.clear);assert.equal(r.health,200);
});

test('rotating grazes preserve both ships’ travel along the contact plane',()=>{
  const b=scene(),r=b.run(`(()=>{
    const a=ships[0],b=hull(1,0,6.05);ships.push(b);
    a.vx=90;b.vx=60;a.vy=6;b.vy=-6;
    let clear=true;
    for(let i=0;i<3;i++){
      const now=1+i/30;
      prepareTraffic(now);
      for(const s of ships){s.x+=s.vx/30;s.y+=s.vy/30;}
      a.bodyQ=ArmadaBattleAI.Attitude.fromAngles(0,0,.05);
      collide(now);
      clear&&=!trafficContact(trafficBox(a,now),trafficBox(b,now));
    }
    return {clear,ax:a.x,bx:b.x,closing:a.vy-b.vy};
  })()`);
  assert.ok(r.clear&&r.closing<=1e-8);
  assert.ok(Math.abs(r.ax-9)<1e-8&&Math.abs(r.bx-6)<1e-8);
});

test('hull contact preserves tangential momentum and shares the normal impulse',()=>{
  const b=scene(),r=b.run(`(()=>{const a=ships[0],b=hull(1,15,0,0);ships.push(b);a.vx=10;a.vz=5;b.vx=-10;b.vz=-3;collide(1);return {ax:a.vx,bx:b.vx,az:a.vz,bz:b.vz,clear:!trafficContact(trafficBox(a,1),trafficBox(b,1))};})()`);
  assert.ok(Math.abs(r.ax)<1e-9&&Math.abs(r.bx)<1e-9);assert.equal(r.az,5);assert.equal(r.bz,-3);assert.ok(r.clear);
});

test('cinematic interior stays beyond the pitched bow and hull blockers follow full attitude',()=>{
  const b=scene(),r=b.run(`(()=>{const s=ships[0];Object.assign(s,{slen:2000,exL:1000,exY:40,exZ:200,bodyQ:ArmadaBattleAI.Attitude.fromAngles(.8,Math.PI/3,.4)});warT0=0;s.delay=0;battleTime=10;const a={subject:0,kind:'cockpit'},layout=cinemaInteriorLayout(a,10,0,true),eye=weaponLocal(s,layout.eye,10);actionCamera=a;watchMode='action';sel=null;const basis=camBasis(),deck=battleAI.bodyDirection(s,[0,1,0]);s.bodyQ=ArmadaBattleAI.Attitude.fromAngles(0,Math.PI/2);return {eye,deckDot:V.dot(deck,basis[2]),hit:cinemaBlocked([-1000,600,0],[1000,600,0],-1,-1,[s]),miss:cinemaBlocked([600,0,-1000],[600,0,1000],-1,-1,[s])};})()`);
  assert.ok(r.eye[0]>1000&&Math.abs(r.eye[1])<1e-6&&Math.abs(r.eye[2])<1e-6);
  assert.ok(r.deckDot>.999999);assert.equal(r.hit,true);assert.equal(r.miss,false);
});

test('instant replay retains body attitude and interpolates a pitch flip through the pole',()=>{
  const ring=Replay.createRing({seconds:2,hz:10,maxShips:1}),s={id:0,x:0,y:0,z:0,yaw:0,hp:1,hpMax:1},out=[];
  s.bodyQ=Q.fromAngles(.3,Math.PI/2-.1,.7);ring.record(0,[s],()=>true,[]);
  s.bodyQ=Q.fromAngles(.3,Math.PI/2+.1,.7);ring.record(.1,[s],()=>true,[]);
  assert.ok(ring.sample(.05,0,out));
  const actual=Q.fromAngles(out[3],out[5],out[4]),expected=Q.fromAngles(.3,Math.PI/2,.7);
  assert.ok(Q.angle(actual,expected)<.001);
});

test('cached hull transforms follow rotation, interpolation and translation', () => {
  const b=loadBattle();
  const state=b.run(`(()=>{
    const Q=ArmadaBattleAI.Attitude, mount=[13,-2,7];
    const s={id:0,race:5,x:8,y:7,z:6,yaw:.3,vao:{},slen:40};
    const check=()=>{
      const actual=gunWorld(s,mount,0,true);
      const rotated=Q.rotate(s.bodyQ,mount);
      const expected=[s.x+rotated[0],s.y+rotated[1],s.z+rotated[2]];
      return Math.max(V.len(V.sub(actual,expected)),V.len(V.sub(weaponLocal(s,actual,0),mount)));
    };
    ships=[s];s.bodyQ=Q.fromAngles(.3,-.1,.4);capturePrevious();
    let error=check();
    const first=trafficBox(s,0).axes;
    s.x+=20;
    const reused=first===trafficBox(s,0).axes;
    s.bodyQ=Q.fromAngles(-.5,1.1,.8);
    const current=s.bodyQ;
    error=Math.max(error,check());
    interpolateIn(.5);
    const midpoint=s.x===18&&s.bodyQ!==current;
    error=Math.max(error,check());
    interpolateIn(1);
    return {error:Math.max(error,check()),reused,midpoint,restored:s.x===28&&s.bodyQ===current};
  })()`);
  assert.ok(state.error<1e-9);
  assert.ok(state.reused&&state.midpoint&&state.restored);
});

test('a fast crossing that starts inside the turn padding cannot skip a thin hull',()=>{
  const b=scene();
  const result=b.run(`(()=>{
    const a=ships[0],b=hull(1);ships.push(b);
    Object.assign(a,{x:5,y:6.15,vx:-216,vy:-381,vz:12});
    b.vx=0;
    prepareTraffic(1);
    a.bodyQ=ArmadaBattleAI.Attitude.fromAngles(.009,.02,.023);
    a.x+=a.vx/30;a.y+=a.vy/30;a.z+=a.vz/30;
    collide(1+1/30);
    return {sameSide:a.y>b.y,clear:!trafficContact(trafficBox(a,2),trafficBox(b,2))};
  })()`);
  assert.ok(result.sameSide&&result.clear);
});
