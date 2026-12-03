const test=require('node:test'),assert=require('node:assert/strict');
const AI=require('../../armada-battle-ai-new.js');
const M=require('../../scripts/motion-lib.cjs');
const {loadBattle}=require('./headless-battle.cjs');
const Q=AI.Attitude;
const ship=(extra={})=>({id:0,side:0,race:6,seed:123,x:0,y:0,z:0,yaw:0,pitch:0,roll:0,v:0,vx:0,vy:0,vz:0,
  spd:100,spdMax:160,turn:1.2,slen:20,hp:10,hpMax:10,squad:-1,arr:true,bodyQ:Q.fromAngles(),...extra});
const mind=()=>new AI.FleetMinds(AI.PROFILES.map(()=>({hold:500,doct:{CHARGE:3}})));
const norm=v=>Math.hypot(...v);
const delta=(a,b)=>a.map((v,i)=>v-b[i]);

test('attitude jets spool, counter-fire before alignment and settle without discarding angular momentum',()=>{
  const m=mind(),s=ship({yaw:Math.PI/2}),lim=m.bodyLimits(s),dt=1/60;
  let previous=[0,0,0],previousA=[0,0,0],largestRate=0,braked=false,first;
  for(let i=0;i<600;i++){
    m.helmAttitude(s,i*dt,dt,{mode:'SEARCH'});
    if(!i)first=Q.angle(Q.fromAngles(),s.bodyQ);
    assert.ok(norm(delta(s.bodyOmega,previous))<=lim.acceleration*dt+1e-9,'angular acceleration is bounded');
    assert.ok(norm(delta(s.bodyAlpha,previousA))<=lim.jerk*dt+1e-9,'thruster changes obey their slew limit');
    if(norm(s.bodyOmega)<largestRate*.65&&Q.angle(s.bodyQ,Q.fromAngles(Math.PI/2))>.03)braked=true;
    largestRate=Math.max(largestRate,norm(s.bodyOmega));previous=s.bodyOmega.slice();previousA=s.bodyAlpha.slice();
  }
  assert.ok(first<.001,'a new target cannot start a full-rate turn on its first frame');
  assert.ok(largestRate>.6&&braked,'the hull builds rotation and brakes before alignment');
  assert.ok(Q.angle(s.bodyQ,Q.fromAngles(Math.PI/2))<.01&&norm(s.bodyOmega)<.01,'counter-thrust settles on the target');
});

test('releasing and reversing the pilot stick counter-thrusts instead of stopping or reversing the hull instantly',()=>{
  const m=mind(),s=ship(),dt=1/60;
  for(let i=0;i<90;i++)m.spinBody(s,1.5,0,0,dt);
  const before=s.bodyOmega[0],q=s.bodyQ;
  m.spinBody(s,-1.5,0,0,dt);
  assert.ok(s.bodyOmega[0]>before*.95&&Q.angle(q,s.bodyQ)>.01,'a reversed command initially retains its old spin');
  for(let i=0;i<180;i++)m.spinBody(s,0,0,0,dt);
  assert.ok(norm(s.bodyOmega)<.005&&norm(s.bodyAlpha)<.01,'neutral input finishes the counter-burn');
});

test('small craft answer a rotational command faster than heavy hulls',()=>{
  const m=mind(),fighter=ship(),capital=ship({slen:1800,hulls:10});
  for(let i=0;i<60;i++)for(const s of [fighter,capital])m.spinBody(s,0,1.5,0,1/60);
  const light=Q.angle(Q.fromAngles(),fighter.bodyQ),heavy=Q.angle(Q.fromAngles(),capital.bodyQ);
  assert.ok(light>.4&&heavy<.03&&light>heavy*20,{light,heavy});
  assert.ok(norm(capital.bodyAlpha)<=m.bodyLimits(capital).acceleration+1e-9);
});

test('an ordinary attack never starts a scheduled body roll, while a real evasion is finite',()=>{
  const m=mind(),s=ship();let maxRoll=0;
  for(let i=0;i<3600;i++){
    m.helmAttitude(s,i/30,1/30,{mode:'ATTACK'});
    maxRoll=Math.max(maxRoll,Q.angle(Q.fromAngles(),s.bodyQ));
  }
  assert.ok(maxRoll<1e-8&&!s.bodyManeuver,'elapsed time alone is not a reason to roll');
  let bank=0;
  for(let i=0;i<450;i++){
    m.helmAttitude(s,120+i/30,1/30,{mode:i<90?'EVADE':'ATTACK'});
    bank=Math.max(bank,Q.angle(Q.fromAngles(),s.bodyQ));
  }
  assert.ok(bank>.4&&bank<Math.PI,'the dodge banks through the shared physical controller');
  assert.ok(!s.bodyManeuver&&Q.angle(Q.fromAngles(),s.bodyQ)<.02,'the hull returns to its flight attitude');
});

test('main engines spool from rest and braking preserves momentum on the first frame',()=>{
  const m=mind(),s=ship(),dt=1/60,acc=s.spdMax/1.5;let previousA=[0,0,0],first;
  for(let i=0;i<240;i++){
    m.moveShip(s,dt,{speed:160});
    if(!i)first=s.vx;
    assert.ok(norm(delta(s.thrustA,previousA))<=acc/.24*dt+1e-8,'engine acceleration does not jump');
    assert.ok(norm(s.thrustA)<=acc+1e-8,'a forward burn stays inside the drive rating');
    previousA=s.thrustA.slice();
  }
  assert.ok(first<.2&&s.vx>159&&s.vx<=160.1,'dash is earned through the burn');
  const before=s.vx;m.moveShip(s,dt,{velocity:[0,0,0],brake:true,pilot:true});
  assert.ok(s.vx>before*.995,'brake cannot delete existing speed in one frame');
  for(let i=0;i<180;i++)m.moveShip(s,dt,{velocity:[0,0,0],brake:true,pilot:true});
  assert.ok(s.speed3d<1,'counter-thrust brings the ship to rest');
});

test('a new course brakes and redirects the existing velocity without renormalizing it',()=>{
  const m=mind(),s=ship({vx:-100,v:100}),dt=1/30;let largest=0,slowest=100;
  for(let i=0;i<180;i++){
    const before=[s.vx,s.vy,s.vz];m.moveShip(s,dt,{speed:100});
    largest=Math.max(largest,norm(delta([s.vx,s.vy,s.vz],before)));slowest=Math.min(slowest,s.speed3d);
    if(!i)assert.ok(s.vx< -99,'the initial momentum is retained');
  }
  assert.ok(s.vx>99&&largest<6&&slowest<3,'the engines cancel the old momentum before building the opposite course');
});

test('engine output represents thrust rather than speed and scales the spool by hull size',()=>{
  const m=mind(),coasting=ship({v:100,vx:100}),fighter=ship(),capital=ship({slen:1800,hulls:10});
  m.moveShip(coasting,1/30,{speed:100});assert.equal(coasting.engineBurn,0,'steady inertial speed does not sound like full thrust');
  for(let i=0;i<30;i++)for(const s of [fighter,capital])m.moveShip(s,1/30,{speed:160});
  assert.ok(fighter.vx>70&&capital.vx<8&&fighter.vx>capital.vx*10,'capital engines build speed gradually');
  assert.ok(fighter.engineBurn>.8&&fighter.engineBoost>.8,'boost sound follows actual drive output');
  for(let i=0;i<30;i++)m.moveShip(fighter,1/30,{speed:0});
  assert.ok(fighter.engineBrake>.1,'braking is exposed as a counter-burn');
});

test('stern-engine output follows body-forward thrust while sideways correction uses maneuvering jets',()=>{
  const m=mind(),s=ship({bodyQ:Q.fromAngles(Math.PI/2)});
  for(let i=0;i<30;i++)m.moveShip(s,1/30,{velocity:[160,0,0]});
  assert.ok(s.engineBurn<1e-8&&s.engineManeuver>.8,'side thrust cannot light the aft main engines');
  for(let i=0;i<60;i++)m.moveShip(s,1/30,{velocity:[s.vx,0,160]});
  assert.ok(s.engineBurn>.1,'a real forward burn lights the correctly oriented stern engines');
});

test('a capital finishes its transit counter-burn before returning to the combat drive rating',()=>{
  const m=mind(),s=ship({slen:600,hulls:10,spd:60,spdMax:90,v:92,vx:92,fullBurn:180,thrustA:[-24,0,0]}),dt=1/30,spool=11;
  m.seedShip(s);m.destination=()=>({goal:[10000,0,0],mode:'ATTACK',boost:1,target:-1});
  let retained=false;
  for(let i=0;i<900;i++){
    const before=s.v,drive=s.fullBurn;m.moveCapital(s,i*dt,dt);
    if(s.v<90&&s.fullBurn>90)retained=true;
    const dec=(before-s.v)/dt,limit=Math.max(drive,s.fullBurn)/spool*1.5;
    assert.ok(dec<=limit+1e-6,'a drive transition cannot exceed the active thrust rating');
  }
  assert.ok(retained&&s.fullBurn===90&&Math.abs(s.v-60)<.1,'the stronger counter-burn settles before combat cruise resumes');
});

test('capital motion limits measure total speed when a descending hull redirects its momentum',()=>{
  // This legal counter-burn slows a descent while increasing horizontal
  // speed. Treating horizontal speed alone as energy gain gives a false 1.14x.
  const n=12,S={n,flags:new Uint16Array(n).fill(M.FLAG.flying),U:new Float64Array(n),meta:{slen:218.35,spd:40,turn:.1},
    get:(k,f)=>f===6?9+6.62*k/30:f===7?-17.18+5.59*k/30:f===10||f===15?52.65:0};
  const limits=M.capitalLimits(S);
  assert.equal(limits.accRatio,0,'the ship is shedding speed throughout this turn');
  assert.ok(limits.decRatio>0&&limits.decRatio<1,'the counter-burn remains inside its drive rating');
});

test('flight and angular response stay consistent at 30 and 120 Hz, including reversal',()=>{
  const fly=hz=>{
    const m=mind(),s=ship(),dt=1/hz;
    for(let i=0;i<6*hz;i++){
      const first=i<2*hz;
      m.spinBody(s,first?.7:-.3,first?.5:-.4,first?.2:0,dt);
      m.moveShip(s,dt,{velocity:first?[160,0,0]:[0,40,160]});
    }
    return s;
  };
  const a=fly(30),b=fly(120);
  assert.ok(norm(delta([a.x,a.y,a.z],[b.x,b.y,b.z]))<2,'travel differs by less than two metres over six seconds');
  assert.ok(norm(delta([a.vx,a.vy,a.vz],[b.vx,b.vy,b.vz]))<.3,'velocity converges at both frame rates');
  assert.ok(Q.angle(a.bodyQ,b.bodyQ)<.025,'angular response does not depend on display refresh');
});

for(const renderer of ['native','three'])test(`${renderer}: pilot rotation retains drift and shares attitude with weapon and collision transforms`,()=>{
  const b=loadBattle({renderer});
  const result=b.run(`(()=>{
    const s=${JSON.stringify(ship({v:100,vx:100,exL:10,exY:3,exZ:5,rad:12,vao:true,brUntil:0}))};
    ships=[s];wrecks=[];worldBodies=[];fieldBodies=[];keys.add('z');keys.add('arrowup');
    let inverted=false;
    for(let i=0;i<240;i++){pilotStep(s,i/30,1/30);inverted||=battleAI.bodyDirection(s,[0,1,0])[1]<-.9;}
    const f=battleAI.bodyDirection(s,[1,0,0]),mount=V.norm(V.sub(gunWorld(s,[10,0,0],8,true),[s.x,s.y,s.z]));
    return {inverted,x:s.x,y:s.y,z:s.z,vx:s.vx,vy:s.vy,vz:s.vz,mount:V.dot(f,mount),hull:V.dot(f,trafficBox(s,8).axes[0]),burn:s.engineBurn};
  })()`);
  assert.ok(result.inverted&&Math.abs(result.x-800)<1e-6&&result.y===0&&result.z===0);
  assert.equal(result.vx,100);assert.equal(result.vy,0);assert.equal(result.vz,0);assert.equal(result.burn,0);
  assert.ok(result.mount>.99999&&result.hull>.99999,'visible hull, barrel and collider use one attitude');
});
