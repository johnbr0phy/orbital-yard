const test=require('node:test');
const assert=require('node:assert/strict');
const AI=require('../../armada-battle-ai-new.js');
const {loadBattle}=require('./headless-battle.cjs');

function cruiser(id,side,x,over={}){
  return {id,side,x,y:0,z:0,yaw:0,pitch:0,roll:0,slen:600,exL:300,exZ:70,rad:260,hulls:10,
    vx:65,vy:0,vz:0,v:65,spd:65,spdMax:90,turn:.13,bodyTurn:.18,hp:100,hpMax:100,
    race:9,seed:777+id,arr:true,squad:-1,trafficScan:0,...over};
}
function command(ship){
  const m=new AI.FleetMinds(AI.PROFILES.map(()=>({hold:500})));
  m.reset(73);
  // Control just the incoming sensor reports and orders. Exercise the
  // game's destination selection, thrusters and rendered attitude together.
  const a=m.seedShip(ship);
  Object.assign(a,{nextThink:Infinity,nextScan:Infinity,action:'ATTACK'});
  return m;
}

test('a cruiser passes abeam of a peer even while the guns track a fighter astern',()=>{
  const s=cruiser(0,0,0),m=command(s);
  const enemy=cruiser(1,1,2500,{vx:0,v:0});
  const fighter=cruiser(2,1,-350,{slen:15,exL:8,rad:8,hulls:0});
  s.ai.target=fighter.id;
  let side,minGap=Infinity,abeam=0;
  for(let tick=0;tick<60*30;tick++){
    const t=tick/30;
    fighter.x=s.x-350;fighter.z=s.z+250*Math.sin(t);
    for(const c of [fighter,enemy])s.ai.contacts.set(c.id,m.snapshot(c,t));
    m.moveCapital(s,t,1/30);
    const f=m.bodyDirection(s,[1,0,0]),dx=enemy.x-s.x,dz=enemy.z-s.z;
    const gap=Math.hypot(dx,dz);
    minGap=Math.min(gap,minGap);
    if(gap<1600&&Math.abs(dx*f[0]+dz*f[2])<gap*.45&&s.v>40)abeam++;
    assert.equal(s.mark,fighter.id);
    assert.equal(s.ai.plan.leg.target,enemy.id);
    side??=s.ai.plan.leg.side;
    assert.equal(s.ai.plan.leg.side,side);
    assert.ok(f[0]*s.vx+f[2]*s.vz>s.v*.8,'bow follows the course through the turn');
  }
  assert.ok(minGap>600&&minGap<1450,'close without touching hulls, gap '+minGap);
  assert.ok(abeam>240,'sustain a moving broadside for eight seconds, ticks '+abeam);
  assert.ok(s.x>enemy.x,'the cruiser carries through the pass');
});

test('a guard projects its ally’s course, drops stale tracks and respects a hold order',()=>{
  const s=cruiser(0,0,0),ally=cruiser(1,0,0),enemy=cruiser(2,1,2800);
  const m=command(s),a=s.ai;
  m.index([s,ally,enemy],0);
  a.contacts.set(enemy.id,m.snapshot(enemy,0));
  assert.equal(m.destination(s,0,true).leg.target,enemy.id);
  assert.ok(!m.destination(s,6,true).leg);
  a.orderKind='GUARD';a.order={kind:'GUARD',anchor:ally.id,until:80};
  const p=m.destination(s,7,true);
  assert.equal(p.mode,'ESCORT');
  assert.ok(p.goal[0]>900&&Math.abs(p.goal[2])>300,'ahead on the protected flank');
  s.x=ally.x+=650;
  const next=m.destination(s,17,true);
  assert.equal(next.goal[0]-p.goal[0],650);
  assert.equal(next.goal[2],p.goal[2]);
  a.orderKind='HOLD';a.order={kind:'HOLD',point:[s.x,0,0],until:100};
  m.moveCapital(s,18,1/30);
  assert.equal(s.throttleWant,0);
  assert.ok(s.v>64,'stopping still takes a counter-burn');
});

test('a flagship can turn toward a sector off its beam from rest',()=>{
  const b=loadBattle();b.start(5,6,42,12);
  const r=b.run(`(()=>{
    const s=ships.filter(s=>!s.side&&fightsAsCrown(s)).sort((a,b)=>b.slen-a.slen)[0];
    Object.assign(s,{x:0,y:0,z:0,yaw:0,pitch:0,roll:0,v:0,vx:0,vy:0,vz:0,yawV:0,bodyQ:null,squad:-1,trafficScan:0});
    battleAI.destination=()=>({goal:[0,0,6500],boost:1.3,mode:'SEARCH',target:-1});
    let rate=0,acc=0;
    for(let i=0;i<1800;i++){
      const q=battleAI.bodyQuaternion(s),v=s.v;
      battleAI.moveCapital(s,i/30,1/30);
      rate=Math.max(rate,ArmadaBattleAI.Attitude.angle(q,s.bodyQ)*30);
      acc=Math.max(acc,(s.v-v)*30/(s.fullBurn/30));
    }
    return {length:s.slen,remaining:Math.hypot(s.x,6500-s.z),rate,limit:s.bodyTurn,acc};
  })()`);
  assert.ok(r.length>10000&&r.remaining<4000,JSON.stringify(r));
  assert.ok(r.rate<=r.limit+.00001&&r.acc<1.01,JSON.stringify(r));
});

test('the fighter yields on a crossing while a disabled craft still gets clearance',()=>{
  const b=loadBattle();
  b.run(`ships=${JSON.stringify([cruiser(0,0,0),cruiser(1,1,800,{slen:16,hulls:0,rad:10,exL:8,exY:4,exZ:6,vx:-80,v:80,yaw:Math.PI})])};
    wrecks=[];for(const s of ships){s.vao=true;s.exY??=35;s.grace=false;}
    prepareTraffic(4);for(const s of ships)trafficPilot(s,4);`);
  assert.ok(b.run('!ships[0].trafficGoal&&!!ships[1].trafficGoal'));
  b.run('ships[1].stunT=20;prepareTraffic(5);trafficPilot(ships[0],5)');
  assert.ok(b.run('!!ships[0].trafficGoal&&ships[0].trafficBrake<1'));
});

test('two capitals coming from separate crossings cannot both keep diving underneath',()=>{
  const b=loadBattle();
  b.run(`ships=${JSON.stringify([cruiser(0,0,0),cruiser(1,0,1100,{vx:-65,yaw:Math.PI})])};
    wrecks=[];for(const s of ships)Object.assign(s,{exY:35,vao:true,grace:false,
      trafficHand:-1,trafficHandUntil:8,trafficKey:'s'+(s.id+5),trafficUntil:5,trafficGoal:[0,-1500,0]});
    prepareTraffic(4);for(const s of ships)trafficPilot(s,4);`);
  assert.ok(b.run('ships[0].trafficHand===1&&ships[1].trafficHand===-1'));
  assert.ok(b.run('ships[0].trafficGoal[1]>0&&ships[1].trafficGoal[1]<0'));
  // The pair maintain their choice despite a small change in altitude.
  b.run('ships[0].y=-15;prepareTraffic(4.4);for(const s of ships)trafficPilot(s,4.4)');
  assert.ok(b.run('ships[0].trafficHand===1&&ships[1].trafficHand===-1'));
});
