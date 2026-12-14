const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function ambush(){
  const b=loadBattle({width:390,height:844});
  b.run(`
    watchMode='action';warT0=0;battleTime=20;
    const craft={vao:{},slen:26,hp:2,hpMax:3,race:3,x:0,y:0,z:0,yaw:0,arr:true,side:0};
    const caller={...craft,id:0,hurtT:19.9},enemy={...craft,id:1,side:1,x:1400};
    ships.push(caller,enemy);updateActionCamera(20,0);
    const a=actionCamera;
    cinemaStart(a,{kind:'chase',subject:0,partner:1},ships,20);
    a.started=-2;
    const lead={...craft,id:2,x:600,z:-80,y:110,slen:200,delay:21,arr:false,reliefBatch:0};
    const wave={ids:[2],side:0,id:0,phase:'launched'};
    ships.push(lead);reliefBatches.push(wave);
    function advance(t){battleTime=t;updateActionCamera(t,.1);}
  `);
  return b;
}

for(const killed of [false,true])test('relief stays on screen through the jump and carries the arriving ship into the counterattack, caller '+(killed?'lost':'alive'),()=>{
  const b=ambush();
  b.run('advance(20.1)');
  assert.ok(b.run("a.battleShot?.kind==='relief'&&a.subject===0&&a.partner===2"));
  if(killed)b.run('caller.dead=true;caller.vao=null;advance(20.4)');
  assert.ok(b.run('a.subject===2||a.partner===2'));
  b.run(`
    lead.arr=true;wave.arrivedAt=lead.reliefArrivedAt=21;
    enemy.ai={turnOnArrival:{id:2,until:25}};
    for(let i=0;i<18;i++)advance(21+i*.1);
  `);
  assert.ok(b.run("a.subject===2&&a.partner===1&&a.battleShot?.kind==='counter'"));
  assert.ok(b.run('[cam.ex,cam.ey,cam.ez,cam.yaw,cam.pitch].every(Number.isFinite)'));
  assert.equal(b.run('cinemaRelief(a,21.1)'),undefined);
});
test('visits, selection and manual flight cannot be interrupted by event cameras',()=>{
  const b=ambush();
  for(const flag of ['a.visit=true','a.aboard=true','pilotId=0','sel=0']){
    b.run('a.visit=a.aboard=false;sel=pilotId=null;'+flag+';warBeat("stand",caller,enemy,20)');
    assert.ok(b.run('!a.battlePending&&!cinemaBattleShot(a,20,.03)&&!a.seenRelief'));
  }
});

test('a delayed berth hands the shot to a real intercept in the same wave',()=>{
  const b=ambush();
  b.run(`
    advance(20.1);caller.dead=true;advance(20.5);
    wave.arrivedAt=21;lead.delay=24;
    const wing={...lead,id:3,delay:21,arr:true,reliefArrivedAt:21};
    ships.push(wing);wave.ids.push(3);
    enemy.ai={turnOnArrival:{id:3,until:25}};
    advance(23.3);
  `);
  assert.ok(b.run("a.battleShot?.kind==='counter'&&a.subject===3&&a.partner===1"));
});
