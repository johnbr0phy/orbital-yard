const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function field(){
  const b=loadBattle();b.start(5,6,42,16);
  b.run(`
    endIntro();warT0=0;battleTime=20;
    var fighter=ships.find(s=>!s.hulls&&s.slen<13&&s.side===0),opponent=ships.find(s=>s.slen<20&&s.side===1);
    for(const s of ships)s.dead=s!==fighter&&s!==opponent;
    for(const [s,x] of [[fighter,-410],[opponent,1800]]){
      Object.assign(s,{x,y:0,z:0,v:155,vx:155,vy:0,vz:0,yaw:0,roll:0,pitch:0,arr:true,delay:0,grace:false,cool:1000,squad:-1,thrustA:[0,0,0]});
    }
    function section(uid,z){
      const extents=[68,185,43];return {uid,src:1,x:0,y:0,z,yaw:.07,extents,rad:Math.hypot(...extents),paintLength:1300,
        vx:9,vy:3,vz:7,ang:0,spin:.009,ax:[0,1,0],bax:[0,1,0],bang:0,t0:16,breach:[0,0,0],vao:true,integ:30};
    }
    wrecks=[section(50,-47),section(51,155)];
    battleAI.destination=s=>({goal:[s.x+1800,0,0],boost:1,mode:'ATTACK',target:s===fighter?opponent.id:fighter.id});
    prepareTraffic(20);
    function pass(){
      const p=battleAI.destination(fighter);
      return wreckPass(fighter,p,p.goal,battleTime);
    }
  `);
  return b;
}

test('a fighter banks through two tumbling sections on thrust and uses their shadow against fire',()=>{
  const b=field();
  const r=b.run(`(()=>{
    const s=fighter;
    let peakMove=0,peakAccel=0,peakRoll=0,crossed=false,shielded=false,contact=false;
    const pass=planWreckRun(s,[1600,0,0],battleTime);
    for(let i=0;i<145;i++){
      const p=[s.x,s.y,s.z],v=trafficVelocity(s);
      battleTime+=1/30;simStep(battleTime,1/30);
      const pos=[s.x,s.y,s.z];
      peakMove=Math.max(peakMove,V.len(V.sub(pos,p)));
      peakAccel=Math.max(peakAccel,30*V.len(V.sub(trafficVelocity(s),v)));
      peakRoll=Math.max(peakRoll,Math.abs(s.roll));
      for(const w of wrecks)if(trafficContact(trafficBox(s,battleTime),trafficBox(w,battleTime)))contact=true;
      if(Math.abs(s.x-wrecks[0].x)<4){
        crossed=s.wreckRun?.partner!=null&&s.z>50&&s.z<100;
        shielded=firstDebrisHit([s.x,0,-350],pos,battleTime)?.w.uid===50;
      }
    }
    return {crossed,shielded,contact,peakMove,peakAccel,peakRoll,alive:!s.dead,cleared:s.x>230&&!s.wreckRun,at:pass.at};
  })()`);
  assert.ok(r.crossed&&r.shielded&&r.alive&&r.cleared&&!r.contact,JSON.stringify(r));
  assert.ok(r.peakMove<8&&r.peakAccel<240&&r.peakRoll>.03&&Math.abs(r.at-22.8)<.1,JSON.stringify(r));
});

test('closing debris, changes of orders, hot wrecks and manual control take priority over cover',()=>{
  const b=field();
  assert.ok(b.run('pass()?.partner!=null'));
  assert.equal(b.run('wrecks[0].entry={heat:.7};pass()'),null);
  assert.equal(b.run('wrecks[0].entry=null;fighter.wreckScan=0;pilotId=fighter.id;pass()'),null);
  assert.equal(b.run('pilotId=null;fighter.deckRun={};pass()'),null);
  assert.equal(b.run('fighter.deckRun=null;fighter.breakaway={};pass()'),null);
  assert.ok(b.run('fighter.breakaway=null;pass()'));
  assert.ok(b.run('wreckPass(fighter,{mode:"SEARCH",slot:{}},[1,0,0],20)'));
  assert.equal(b.run('wreckPass(fighter,{mode:"RETREAT"},[1,0,0],20)'),null);
  assert.equal(b.run('fighter.wreckScan=0;wreckPass(fighter,{mode:"SEARCH",slot:{}},[1,0,0],20)'),null);
  // A descending wall closes the centre. The far side is still reachable.
  const alternate=b.run(`
    fighter.wreckScan=0;
    wrecks.push({...section(77,70),x:50,y:280,vy:-100,extents:[80,130,210],rad:265});
    prepareTraffic(20);pass()`);
  assert.ok(alternate.partner==null&&alternate.velocity[2]<-75);
  // A wider wall closes that escape route too.
  assert.equal(b.run(`
    fighter.wreckRun=null;fighter.wreckScan=0;
    Object.assign(wrecks[2],{extents:[80,320,420],rad:535});
    prepareTraffic(20);pass()`),null);
});

test('the pilot can find a gap in the actual ruptured destroyer mesh',()=>{
  const b=field();
  const result=b.run(`(()=>{
    const cap=ships.find(s=>s.slen>900&&s.slen<2000),mesh=shipMeshQ(buildImperialMega(42,10),.32);
    const parts=fractureMesh([{v:mesh.t,i:Uint32Array.from({length:mesh.t.length/3},(_,i)=>i),ox:0,oy:0,oz:0}],32);
    lineBreaks(parts);wrecks=[];debrisQueue=[];
    spawnBreakup({...cap,x:0,y:0,z:0,yaw:0,dax:[0,1,0],dang:0,dvx:0,dvy:0,dvz:0,destruction:'catastrophic',fragReady:true,fragData:parts},16);
    for(let j=0;j<8;j++)stepBattleWrecks(20,0);
    Object.assign(fighter,{x:-500,y:0,z:-450,vx:0,vz:155,yaw:Math.PI*.5});
    prepareTraffic(20);
    const run=planWreckRun(fighter,[-500,0,1400],20);
    return run&&run.partner!=null&&run.src===cap.id&&Math.abs(run.velocity[1])>10;
  })()`);
  assert.ok(result);
});
