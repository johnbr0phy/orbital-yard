const test=require('node:test');
const assert=require('node:assert/strict');
const AI=require('../../armada-battle-ai-new.js');

function scene(lengths=Array(8).fill(560)){
  const m=new AI.FleetMinds(AI.PROFILES.map(()=>({hold:620,doct:{SCREEN:5}})));
  const ship=(id,x,z,slen=560)=>({id,side:id===1?1:0,race:id===1?11:10,seed:770+id,
    x,y:0,z,v:0,vx:0,vy:0,vz:0,yaw:0,spd:55,spdMax:70,turn:.2,slen,exL:slen/2,
    hp:100,hpMax:100,squad:-1,arr:true});
  const ally=ship(0,0,0),foe=ship(1,1500,0);
  ally.hurtT=.9;ally.lastHit=foe.id;
  const escorts=lengths.map((l,i)=>ship(i+2,-100,(i-(lengths.length-1)/2)*340,l));
  const ships=[ally,foe,...escorts];
  m.index(ships,1,[]);
  for(const s of escorts)m.scan(s,1);
  const plan=(s,t=1)=>m.destination(s,t,s.slen>=300);
  return {m,ally,foe,escorts,ships,plan};
}

function clearGoals(ships,plans){
  for(let i=0;i<plans.length;i++)for(let j=0;j<i;j++){
    const d=Math.hypot(...plans[i].goal.map((v,k)=>v-plans[j].goal[k]));
    assert.ok(d>ships[i].exL+ships[j].exL,`ships ${i} and ${j} are only ${d} m apart`);
  }
}

test('six cruisers cover one hit, the rest keep their attack leg and a replacement fills a vacancy',()=>{
  const {m,escorts,ships,plan}=scene();
  const first=escorts.map(s=>plan(s));
  const guard=escorts.filter((s,i)=>first[i].tactic==='shield');
  const rest=escorts.filter((s,i)=>first[i].tactic!=='shield');
  assert.equal(guard.length,6);
  assert.ok(rest.every(s=>s.ai.plan.leg));
  clearGoals(guard,guard.map(s=>s.ai.plan));
  const [lost,...remaining]=guard,original=remaining.map(s=>s.ai.plan.goal);
  lost.dead=true;m.index(ships,1.2,[]);
  const replacement=plan(rest[0],1.2);
  assert.equal(replacement.tactic,'shield');
  assert.deepEqual(replacement.goal,lost.ai.plan.goal);
  assert.deepEqual(remaining.map(s=>plan(s,1.2).goal),original);
  assert.ok(rest.slice(1).every(s=>plan(s,1.2).leg));
});

test('the screen and passing cruisers stay apart through 35 seconds of flight without collision corrections',()=>{
  const {m,ally,ships,escorts}=scene(Array(8).fill(340));
  for(const [i,s] of escorts.entries()){
    Object.assign(s,{x:-1200,y:i%2?250:-250,z:(i-3.5)*350,v:60,vx:60,
      artilleryRange:4500,trafficScan:0});
    s.ai.nextScan=0;
  }
  let closest=Infinity;
  for(let tick=0;tick<=35*30;tick++){
    const now=1+tick/30;
    ally.hurtT=now;
    m.index(ships,now,[]);
    for(const s of escorts)m.moveCapital(s,now,1/30);
    for(const a of escorts)for(const b of escorts){
      if(a.id<b.id)closest=Math.min(closest,Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z));
    }
  }
  assert.ok(closest>340,`closest approach was ${closest} m`);
  assert.ok(escorts.every(s=>s.x>0),'all cruisers made the crossing');
  assert.equal(escorts.filter(s=>s.ai.plan.tactic==='shield').length,6);
});

test('guard, rescue, cover and free escorts share hull-sized berths through a change in bearing',()=>{
  const {m,ally,foe,escorts,plan}=scene([560,100,150,370,220,640,450,330,470]);
  const orders=[null,'GUARD','RESCUE','COVER'];
  for(const [i,s] of escorts.entries()){
    const kind=orders[i%orders.length];
    Object.assign(s.ai,{nextThink:Infinity,nextScan:Infinity,target:foe.id,weak:ally,action:i?'ESCORT':'ATTACK',
      orderKind:kind,order:kind?{kind,anchor:ally.id,until:10}:null});
  }
  const first=escorts.map(s=>plan(s));
  assert.equal(first[0].tactic,'shield');
  assert.ok(first.slice(1).every(p=>p.mode==='ESCORT'));
  clearGoals(escorts,first);
  ally.vx=30;foe.x=0;foe.z=1500;
  const turn=escorts.map(s=>{
    s.ai.contacts.set(foe.id,m.snapshot(foe,2));
    return plan(s,2);
  });
  clearGoals(escorts,turn);
  for(let i=0;i<turn.length;i++){
    const [x,y,z]=first[i].goal;
    assert.deepEqual(turn[i].goal,[30*8-z,y,x]);
  }
});

test('independent cruisers retain their deployment lanes until close and stay inside the capture zone',()=>{
  const {m,ally,foe,escorts,ships,plan}=scene([130,520]);
  ally.hurtT=-20;foe.x=7000;m.index(ships,2,[]);
  for(const s of escorts)s.ai.contacts.clear();
  for(const [i,s] of escorts.entries()){
    s.stn=[s.x,200,(i?1:-1)*3900];
    const far=plan(s,2);
    assert.equal(far.mode,'SEARCH');
    assert.deepEqual(far.goal.slice(1),s.stn.slice(1));
    s.x=foe.x-600;
    assert.ok(Math.abs(plan(s,2.1).goal[2])<1000);
    Object.assign(s.ai,{orderKind:'HOLD',order:{kind:'HOLD',until:5,point:[0,0,0],spread:400}});
    const hold=plan(s,2.2);
    assert.equal(hold.mode,'HOLD');
    assert.ok(Math.hypot(...hold.goal)<2600);
    assert.ok(hold.goal[2]*s.stn[2]>0);
  }
});

test('a flight cannot be sent to protect its own leader',()=>{
  const {m,ally,foe,escorts:[lead,wing],ships}=scene([320,100]);
  const q={id:0,mem:[lead.id,wing.id],side:0,state:'steady',role:'screen',cx:lead.x,cy:0,cz:lead.z};
  m.index(ships,2,[q]);
  m.story.sides[0].center=ally;m.story.sides[1].center=foe;
  m.story.sides[0].plan={kind:'SIEGE',state:'forming',since:1};
  m.story.planOrders(2,[q]);
  assert.equal(lead.ai.order.anchor,ally.id);
  assert.equal(wing.ai.order.anchor,ally.id);
  lead.hp=36;lead.hurtT=2;
  m.story.capitalCrisis(lead,2);
  assert.ok(!q.rescue);
});
