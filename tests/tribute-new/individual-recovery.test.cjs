const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');

function scene() {
  const b = loadBattle();
  b.run(`
    warT0=0;battleTime=30;intro=null;winner=null;counts=[2,1];ionNext=[Infinity,Infinity];
    function fighter(id,side,x){
      const s={id,side,race:5+side,squad:side?-1:0,seed:id+31,x,y:0,z:0,yaw:0,yawV:0,pitch:0,roll:0,
        v:0,vx:0,vy:0,vz:0,spd:140,spdMax:210,turn:1.3,slen:12,exL:6,exY:3,exZ:5,rad:8,hulls:0,
        hp:100,hpMax:100,vao:{},arr:true,grace:false,delay:-1,shed:0,dead:false,
        meta:{klass:'FIGHTER'},guns:[[6,0,0]],turrets:[],lances:[],cool:1e4,secondaryAt:1e4,batScan:1e4,batFoes:[]};
      battleAI.seedShip(s);s.ai.nextThink=1e4;s.ai.nextScan=1e4;return s;
    }
    var stuck=fighter(0,0,0),wing=fighter(1,0,5000),enemy=fighter(2,1,5600);
    ships=[stuck,wing,enemy];
    squads=[{id:0,side:0,mem:[0,1],cx:2500,cy:0,cz:0,wp:[5500,0,0],state:'steady',aiUntil:1e4}];
    battleAI.index(ships,battleTime,squads,[]);
  `);
  return b;
}

test('an isolated fighter breaks clear under thrust despite continuous squadron exchanges', () => {
  const b=scene();
  const result=b.run(`(()=>{
    // A blind approach to a broad, solid face. Keep it outside the
    // forecast grid so the real swept contact solver must stop the ship
    // until the individual helm can find its way around the edge.
    stuck.ai.vertical=stuck.ai.lane=stuck.crab=0;
    const wall={...fighter(3,0,15),slen:20,exL:8,exY:65,exZ:150,rad:165};
    const normalCount=counts[0];
    let first,maxStep=0,diverted=0,hits=0,crossedInside=false;
    for(let i=0;i<450;i++){
      const prev=[stuck.x,stuck.y,stuck.z];
      battleTime+=1/30;battleAI.story.exchange(wing,enemy,battleTime);
      simStep(battleTime,1/30);
      if(resolveTraffic(trafficBox(stuck,battleTime),trafficBox(wall,battleTime),battleTime))hits++;
      if(stuck.ai.plan.freeing){first??=battleTime;diverted++;}
      if(stuck.x>wall.x&&Math.abs(stuck.y)<wall.exY&&Math.abs(stuck.z)<wall.exZ)crossedInside=true;
      maxStep=Math.max(maxStep,Math.hypot(stuck.x-prev[0],stuck.y-prev[1],stuck.z-prev[2]));
    }
    return {first,diverted,hits,maxStep,crossedInside,clear:stuck.x>wall.x+wall.exL,
      resumed:!stuck.ai.plan.freeing,active:!stuck.dead&&!stuck.jumped&&counts[0]===normalCount,
      squadRecovered:!!squads[0].recovery};
  })()`);
  assert.ok(result.first>=39&&result.first<=40,'detect a trapped fighter in ten seconds');
  assert.equal(result.squadRecovered,false);
  assert.ok(result.hits>20);
  assert.ok(result.diverted>=115&&result.diverted<=121);
  assert.ok(result.maxStep<=8&&result.clear&&!result.crossedInside,JSON.stringify(result));
  assert.ok(result.active&&result.resumed);
});

test('a stalled line capital takes a slower escape burn, and a new order cancels it', () => {
  const b=scene();
  const result=b.run(`(()=>{
    const s=stuck;
    Object.assign(s,{hulls:10,slen:420,exL:210,exY:25,exZ:40,rad:220,spd:40,spdMax:55,turn:.1,squad:-1});
    let first;
    for(let i=0;i<=40;i++){
      battleTime=30+i*.5;
      if(battleAI.destination(s,battleTime,true).freeing){first=battleTime;break;}
    }
    let maxSpeed=0;
    for(let i=0;i<240;i++){
      battleTime+=1/30;battleAI.moveCapital(s,battleTime,1/30);
      maxSpeed=Math.max(maxSpeed,Math.hypot(s.vx,s.vy,s.vz));
    }
    const active=s.ai.plan.freeing;
    s.ai.order={kind:'HOLD',point:[s.x,s.y,s.z],until:battleTime+10};s.ai.orderKind='HOLD';
    const plan=battleAI.destination(s,battleTime,true);
    return {first,maxSpeed,y:s.y,active,stopped:!plan.freeing&&plan.mode==='HOLD'&&!s.ai.bypass};
  })()`);
  assert.ok(result.first>=48&&result.first<=49,JSON.stringify(result));
  assert.ok(result.active&&result.stopped);
  assert.ok(Math.abs(result.y)>10&&result.maxSpeed>5&&result.maxSpeed<=55,JSON.stringify(result));
});

test('movement, stationary orders, artillery, arrival and disabled helms are not treated as traps', () => {
  const b=scene();
  const falseAlarms=b.run(`(()=>{
    const alarms=[],course={goal:[6000,0,0],mode:'SEARCH',target:-1};
    const cases={
      travelling:(s,i)=>{s.x=45*i;},
      circle:(s,i)=>{s.x=400*Math.cos(i*.2);s.z=400*Math.sin(i*.2);},
      artillery:s=>{s.weaponRole='artillery';},
      arrival:s=>{s.arr=false;},
      grace:s=>{s.grace=true;},
      dock:s=>{s.deckRun={mode:'landing'};},
      disabled:s=>{s.helmLoss={until:100};},
      guard:s=>{s.ai.order={kind:'GUARD',until:100};},
      player:s=>{pilotId=s.id;},
      fire:s=>{s.lastFire=battleTime;},
      parked:s=>{s.spd=0;}
    };
    for(const [name,update] of Object.entries(cases)){
      pilotId=-1;const s=fighter(8,0,0);
      for(let i=0;i<=50;i++){
        battleTime=30+i*.5;update(s,i);
        if(battleAI.checkCourse(s,battleTime,false,course).freeing){alarms.push(name);break;}
      }
    }
    return alarms.join(',');
  })()`);
  assert.equal(falseAlarms,'');
});

test('a second obstruction changes the exit side and paused control cannot resurrect a burn', () => {
  const b=scene();
  const result=b.run(`(()=>{
    stuck.ai.vertical=stuck.ai.lane=0;
    let first,second;
    for(let i=0;i<60;i++){
      battleTime=30+i*.5;
      const p=battleAI.destination(stuck,battleTime);
      if(!p.freeing)continue;
      if(!first)first=p;
      else if(p!==first){second=p;break;}
    }
    const resumed=battleAI.destination(stuck,battleTime+1.5);
    return {alternates:first?.goal[2]*second?.goal[2]<0,resumed:!resumed.freeing};
  })()`);
  assert.ok(result.alternates&&result.resumed);
});
