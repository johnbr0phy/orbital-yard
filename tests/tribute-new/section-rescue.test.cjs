const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
const {collect}=require('../../assets/tribute/lifeboats.js');

function scene(){
  const b=loadBattle({modules:true});
  b.start(5,6,1101,20);
  b.run(`endIntro();battleTime=10;warT0=0;const cap=ships.find(s=>s.slen>800&&s.slen<2500&&s.fragData?.[0].section);
    for(const s of ships)Object.assign(s,{arr:true,grace:false,delay:0,x:10000+1000*s.id,y:0,z:0});
    Object.assign(cap,{x:0,y:0,z:0,roll:0,pitch:0,vx:77,vy:22,vz:-44,destroyMode:'catastrophic'});
    kill(cap,10);
    const sections=debrisQueue.filter(w=>w.boats);
  `);
  return b;
}

test('lifeboats leave the moving skin in waves and shattering a deck cancels its launches',()=>{
  const b=scene();
  const r=b.run(`(()=>{
    const lost=sections[0].uid;sections[0].shatter=true;
    let count=0,first,last;
    for(let j=1;j<100;j++){
      const now=10+j/30;stepBattleWrecks(now,1/30);
      for(const p of pods.slice(count)){
        const w=wrecks.find(w=>w.uid===p.boat.uid);
        if(!w||Math.hypot(...V.sub(p.boat.carry,[w.vx,w.vy,w.vz]))>1e-6)throw Error('lost section velocity');
        const q=weaponLocal({...w,debris:w},p.boat.start,now);
        let d=Infinity;for(let i=0;i<w.v.length;i+=3)d=Math.min(d,Math.hypot(q[0]-w.v[i],q[1]-w.v[i+1],q[2]-w.v[i+2]));
        if(d>4.01||d<3.98)throw Error('unattached launch '+d);
        first??=now;last=now;
      }
      count=pods.length;
    }
    return {count,deckCount:sections.length,lost:pods.some(p=>p.boat.uid===lost),duration:last-first,reported:cap.boatReport};
  })()`);
  assert.equal(r.deckCount,4);
  assert.ok(!r.lost&&r.count>=3&&r.count<=6&&r.duration>.65&&r.reported,JSON.stringify(r));
});

test('recovery respects helm and retreat orders and never assigns one boat to two ships',()=>{
  const b=scene();
  const result=b.run(`(()=>{
    const w=sections.at(-1);launchBoat(w,11);launchBoat(w,12);
    const p=pods[0],q=pods[1],pos=boatPose(p,14).position;
    const [a,b,r]=ships.filter(s=>s!==cap&&s.side===cap.side&&!s.hulls).slice(0,3);
    for(const s of [a,b,r])Object.assign(s,{slen:60,x:pos[0]+240,y:pos[1],z:pos[2],ai:{...s.ai,order:null},arr:true,grace:false});
    pilotId=a.id;b.routing=true;podStep(14,1/30);
    const assigned=p.rescuer===r.id&&!a.ai.order&&!b.ai.order&&r.ai.order.kind==='RECOVER';
    podStep(14+14/30,1/30);
    const unique=q.rescuer!==r.id;
    [r.x,r.y,r.z]=boatPose(p,14.5).position;podStep(14.5,1/30);podStep(15,1/30);
    return {assigned,unique,saved:r.boatsSaved,state:p.state,at:p.resolvedAt};
  })()`);
  assert.deepEqual({...result},{assigned:true,unique:true,saved:1,state:'saved',at:14.5});
});

test('a picked up boat reappears at its recorded position when rewound, with no cosmetic duplicates',()=>{
  const b=scene();
  const ctx=b.run(`(()=>{launchBoat(sections.at(-1),11);const p=pods[0];
    p.state='saved';p.resolvedAt=13;
    return {boats:pods,ships:[cap],boatPose,expected:boatPose(p,12).position,colors:RACE_DEFS,sideRace};
  })()`);
  const data=new Float32Array(12*256);
  const frame={...ctx,pods:ctx.boats,height:800,eye:ctx.expected,now:12,liveTime:15,sphereVis:()=>true};
  assert.equal(collect(frame,data).total,0);
  assert.equal(collect({...frame,replay:{}},data).total,1);
  assert.ok(ctx.expected.every((v,i)=>Math.abs(v-data[i])<.001));
  assert.equal(collect({...frame,replay:{},now:13},data).total,0);
  assert.equal(collect({...frame,replay:{clip:{ids:[]}}},data).total,0);
});
