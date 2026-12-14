const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function scene(w,scenario){
  const b=loadBattle();
  return JSON.parse(b.run(`JSON.stringify((()=>{
    ships.length=0;battleTime=10;
    const s={id:0,fo:${w},x:0,y:0,z:0,arr:true,side:0,hp:100,hpMax:100,
      yaw:0,pitch:0,slen:1000,race:17,hulls:10,meta:{desig:'Ancient',fo:${w}}};
    ships.push(s);
    function add(x,z=0,fields={}){
      const t={id:ships.length,arr:true,x,y:0,z,yaw:0,pitch:0,slen:16,
        race:5,hp:100,hpMax:100,side:1,...fields};
      ships.push(t);return t;
    }
    const hits=[];
    wound=(t,d)=>{hits.push(t.id);t.hp-=d;if(t.hp<=0)t.dead=true;};
    ${scenario}
  })())`));
}

test('two hunters reserve different predicted groups, including a formation still converging',()=>{
  const r=scene(0,`
    add(1250);add(1250,60);
    for(let i=-2;i<=2;i++)add(4500,i*1200,{vz:-i*675});
    const lead=foPick(s,FO_REACH);
    s.foCharge={target:lead.id,at:8};
    const other=add(0,40,{...s,id:ships.length,foCharge:null});
    const next=foPick(other,FO_REACH);
    return [lead.x,next.x];
  `);
  assert.deepEqual(r,[4500,1250]);
});

test('convergence bends small hulls in three dimensions and leaves pilot and deck crews alone',()=>{
  const r=scene(3,`
    const mark=add(2200),free=add(2200,700),pilot=add(2200,710),
      ally=add(2200,750,{side:0}),deck=add(2200,770,{deckRun:{}}),large=add(2200,780,{slen:500});
    pilotId=pilot.id;
    for(let i=0;i<18;i++)foField(s,mark,3,.55,1/30,10+i/30,i===0);
    return {z:free.z,vz:free.vz,vy:free.vy,others:[pilot,ally,deck,large].every(t=>t.vz==null),
      ribbons:beams.length,untouched:!hits.length};
  `);
  assert.equal(r.z,700);assert.ok(r.vz<0&&Math.abs(r.vy)>0,r);
  assert.ok(r.others&&r.untouched&&r.ribbons===2);
});

test('a returned volley turns in flight once, leaves damage alone, and respects launch time and range',()=>{
  const r=scene(1,`
    const shooter=add(1700);
    const round={x:200,y:10,z:0,from:shooter.id,tgt:s.id,t0:9,spd:800,vx:-800,vy:0,vz:0,damage:20,side:1};
    missiles.push({...round,pending:true},{...round,t0:15},{...round,x:1600},
      ...Array.from({length:4},()=>({...round})));
    foTurnVolley(s,10,1);foTurnVolley(s,10.5,1);
    const a=missiles[3];
    foTurnVolley(shooter,11,1);
    return [missiles.map(m=>m.tgt),a.from,a.side,a.damage,a.vx,hits.length];
  `);
  assert.deepEqual(r,[[0,0,0,1,1,1,0],0,0,20,-800,0]);
});

test('living lightning jumps in sequence, skips spent hulls, and loses a target that gets clear',()=>{
  const r=scene(6,`
    const main=add(2200,0,{slen:400}),second=add(2200,1300),third=add(2200,2350),escape=add(2200,3100);
    add(2200,1200,{side:0});add(2200,1150,{cloaked:true});add(2200,1350,{grace:true});
    s.foCharge={at:8,target:main.id};foRelease(s,[2200,0,0],10,6);s.foCharge=null;
    foRelay(s,10.2,6);const initial=hits.slice();
    foRelay(s,10.32,6);foRelay(s,10.62,6);escape.z=8000;foRelay(s,10.92,6);
    return {initial,hits,done:s.foChain==null};
  `);
  assert.deepEqual(r,{initial:[1],hits:[1,2,3],done:true});
});

test('First light forks from the far side and fires no more than three secondary lances',()=>{
  const r=scene(5,`
    const main=add(2800);for(let i=0;i<5;i++)add(2800,1950+i*200);
    s.foCharge={at:7,target:main.id};foRelease(s,[2800,0,0],10,5);s.foCharge=null;
    for(let i=1;i<=5;i++)foRelay(s,10+i*.4,5);
    const columns=beams.filter(b=>b.foColumn===5);
    s.y=950;pinBeams(12);
    return [hits,columns.length,columns[0].a[1],columns.slice(2).every(b=>b.a[0]>2800&&b.a[1]===0&&b.b[0]<2800)];
  `);
  assert.deepEqual(r,[[1,2,3,4],5,950,true]);
});

test('a visible lock tracks the moving hull and expires on cloak with no phantom hit',()=>{
  const r=scene(0,`
    const t=add(2900);
    foSpeak(s,10,4);foSpeak(s,11,.1);
    const glow=beams.find(b=>b.foWindup===0);
    s.y=330;t.y=-780;pinBeams(11.1);
    t.cloaked=true;foSpeak(s,11.12,.02);pinBeams(11.12);
    return [glow.a[1],glow.b[1],!Number.isFinite(glow.t0),s.foCharge,hits.length];
  `);
  assert.deepEqual(r,[330,-780,true,null,0]);
});

test('a ready second hunter waits for the first impact even in the same simulation step',()=>{
  const r=scene(2,`
    const a=add(2800,0,{hulls:10}),b=add(2800,3500,{hulls:10});
    const other=add(0,3500,{...s,id:ships.length});
    s.foCharge={target:a.id,at:1,drawAt:20};
    other.foCharge={target:b.id,at:2,drawAt:20};
    foSpeak(other,10,.02);foSpeak(s,10,.02);
    foSpeak(other,10.3,.02);const before=hits.slice();
    foSpeak(other,13.5,.02);
    return [before,hits];
  `);
  assert.deepEqual(r,[[1],[1,2]]);
});

test('a fresh hunter with prey in reach gets a turn before a repeat volley',()=>{
  const r=scene(0,`
    const prey=add(2800),fresh=add(0,2300,{...s,id:ships.length,fo:4,foCool:-1,foFlight:{target:prey.id}});
    s.foEvent={at:2};
    const waits=foBusy(s,12),ready=foBusy(fresh,12);
    prey.cloaked=true;
    return [waits,ready,foBusy(s,12)];
  `);
  assert.deepEqual(r,[true,false,false]);
});
