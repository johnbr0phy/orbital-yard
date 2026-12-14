const test = require('node:test');
const assert = require('node:assert/strict');
const { loadBattle } = require('./headless-battle.cjs');

// Keep the real ships, armour, death and breakup code. Set up known hull
// envelopes and clear the terrain. The full simulation still flies the escorts.
function formation(allowSever=false){
  const b=loadBattle();
  b.start(5,6,42,12);
  b.run(`
    const capital=ships[1],escort=ships[3],near=ships[4],next=ships[5],clear=ships[6];
    for(const s of ships)s.dead=![capital,escort,near,next,clear].includes(s);
    function place(s,x,y,z,vx,exL=8,exY=5,exZ=5){
      Object.assign(s,{x,y,z,vx,vy:0,vz:0,v:vx,yaw:0,pitch:0,roll:0,exL,exY,exZ,
        slen:exL*2,rad:Math.hypot(exL,exY,exZ),bodyQ:[0,0,0,1],arr:true,grace:false,delay:0,shed:1});
    }
    place(capital,0,0,0,63,200,24,65);
    place(escort,242,0,-25,27,40,10,14);
    place(near,216,0,25,0);
    place(next,301,0,-25,0);
    place(clear,216,45,0,0);
    // Isolate impacts with an intact bow, then re-run the same formation
    // with a real breakaway section to check the shortened contact box.
    if(!${allowSever})capital.fragReady=false;
    capital.hp=capital.hpMax*.20;
    const impacts=[];
    warBeat=(kind,s,t,time,p)=>{if(kind==='collision')impacts.push({kind,a:s.id,b:t.id,time,p});};
    battleTime=10;
    fieldBodies=[];worldBodies=[];
  `);
  return b;
}

test('a crippled capital ploughs through a formation and a displaced escort strikes another ship',()=>{
  const b=formation();
  b.step(10/30);
  const impacts=b.run('impacts');
  assert.deepEqual(Array.from(impacts,e=>[e.kind,e.a,e.b]),[
    ['collision',1,3],['collision',1,4],['collision',3,5]
  ]);
  assert.ok(impacts[0].p[0]>200&&impacts[0].p[0]<210);
  assert.ok(impacts[0].time<impacts[2].time);
  assert.ok(b.run('near.dead&&next.dead&&near.dvx>55&&next.dvx>55'));
  assert.ok(b.run('!capital.dead&&capital.vx>60&&capital.hp<capital.hpMax*.20'));
  assert.ok(b.run('!escort.dead&&escort.hp<escort.hpMax*.5&&escort.vx>60'));
  assert.ok(b.run('clear.hp===clear.hpMax&&!clear.knocked'));
  assert.ok(b.run('beams.some(b=>b.ejecta)&&flashes.some(f=>f.hull===escort.id)&&dusts.length'));
});

test('when the first impact takes the bow, its old contact surface cannot crush another fighter',()=>{
  const b=formation(true);
  b.step(10/30);
  assert.equal(b.run('capital.sever?.end'),'bow');
  assert.deepEqual(Array.from(b.run('impacts'),e=>[e.a,e.b]),[[1,3],[3,5]]);
  assert.ok(b.run('!near.dead&&!near.knocked&&next.dead'));
});

test('failed helm preserves 3D momentum, rolls within limits and restarts without a second outage',()=>{
  const b=formation();
  b.run(`
    capital.vy=14;capital.vz=-23;capital.faultPort=[0,0,-9];
    capital.trafficGoal=[100,100,100];capital.trafficUntil=100;
    const dt=1/30,limit=battleAI.bodyLimits(capital).rate*dt;
    let largest=0;
    for(let i=0;i<60;i++){
      const q=capital.bodyQ;
      coastAfterDamage(capital,10+i*dt,dt);
      largest=Math.max(largest,ArmadaBattleAI.Attitude.angle(q,capital.bodyQ));
    }
  `);
  assert.ok(b.run('Math.hypot(capital.x-126,capital.y-28,capital.z+46)<1e-8'));
  assert.ok(b.run('largest<=limit+1e-8&&capital.bodyQ[0]<-.01&&!capital.engineBurn&&!capital.trafficGoal'));
  assert.match(b.run('thoughtLine(capital,12)'),/Helm offline/);
  assert.equal(b.run('coastAfterDamage(capital,capital.helmLoss.until+1,dt)'),false);
  assert.equal(b.run('coastAfterDamage(capital,50,dt)'),false);
});

test('player, ram, launch and orbital flight retain their existing helm',()=>{
  const b=formation();
  for(const [key,set] of Object.entries({
    pilot:'pilotId=capital.id',ram:'capital.ramming=near.id',
    deck:'capital.deckRun={}',planet:'capital.orbitalLoss={failure:.5}'
  })){
    b.run('pilotId=null;capital.ramming=capital.deckRun=capital.orbitalLoss=null;'+set);
    assert.equal(b.run('coastAfterDamage(capital,10,1/30)||!!capital.helmLoss'),false,key);
  }
});

test('starting inside, grazing fast, easing into contact and ordinary traffic never trigger a cascade',()=>{
  const b=formation();
  b.run(`
    function contact(start,vx,vy,failed){
      place(capital,0,0,0,vx,200,24,65);capital.vy=vy;
      place(near,start,0,0,0);
      capital.helmLoss=failed?{until:20}:null;
      prepareTraffic(10);
      capital.x+=vx/30;capital.y+=vy/30;
      return resolveTraffic(trafficBox(capital,10),trafficBox(near,10),10);
    }
  `);
  for(const args of ['205,90,0,true','208.2,35,180,true','208.2,12,0,true','209,80,0,false']){
    assert.ok(b.run('contact('+args+')'),args);
    assert.ok(b.run('!impacts.length&&near.hp===near.hpMax&&!near.knocked'),args);
  }
});

test('a hard contact transfers momentum once per pair, independent of solver passes',()=>{
  const b=formation();
  b.run(`
    const momentum=()=>debrisMass(capital)*capital.vx+debrisMass(escort)*escort.vx;
    const before=momentum();
    function approach(){
      place(capital,0,0,0,63,200,24,65);
      place(escort,240.5,0,0,27,40,10,14);
      capital.helmLoss={until:20};
      prepareTraffic(10);capital.x+=63/30;escort.x+=27/30;
      return resolveTraffic(trafficBox(capital,10),trafficBox(escort,10),10);
    }
  `);
  assert.ok(b.run('approach()&&impacts.length===1&&Math.abs(before-momentum())<1e-6'));
  assert.ok(b.run('const health=escort.hp;approach()&&impacts.length===1&&escort.hp===health'));
});
