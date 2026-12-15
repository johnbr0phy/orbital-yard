const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');
const Audio = require('../../armada-audio-new.js');

function portrait() {
  const b = loadBattle({modules:true, width:390, height:844, coarse:true});
  b.context.ArmadaAudio = Audio;
  b.run(`
    window.calls={resets:0, passes:0};
    bc.audio={
      unlocked:true, resetListenerMotion(){ calls.resets++; },
      range:ArmadaAudio.create().range,
      setListener(...v){ calls.listener=v; }, setSlowMo(){}, setIntensity(){},
      setDistant(v){ calls.distant=v; }, update(){},
      ships(v){ calls.ships=v; }, damage(){}, beams(){}, cockpit(){},
      flyby(){ calls.passes++; return true; }
    };
    window.listen=()=>{updateAudio(battleTime,1/30);return bc.ear;};
  `);
  return b;
}

for(const kind of ['arrival','formation'])test('portrait '+kind+' shots put the audible perspective near the flagship exhaust', () => {
  const b = portrait();
  b.start(5,6,77,50);
  const result = b.run(`(()=>{
    battleTime=warT0+4;
    for(const s of ships)s.arr=true;
    updateWatchCamera(battleTime,1/30);
    // Either side can win the opening shot. Frame the largest ship to
    // measure how the microphone handles its actual portrait camera.
    const flagship=ships.reduce((a,s)=>s.slen>a.slen?s:a);
    cinemaStart(actionCamera,{kind:'${kind}',subject:flagship.id,partner:null},ships,battleTime);
    updateWatchCamera(battleTime,1/30);
    const s=audioSubject(),f=battleAI.bodyDirection(s,[1,0,0]);
    const drive=[s.x,s.y,s.z].map((v,i)=>v-f[i]*s.slen*.45);
    function measure(){
      const ear=listen();
      return {kind:actionCamera.kind,length:s.slen,
        camera:Math.hypot(cam.ex-s.x,cam.ey-s.y,cam.ez-s.z),
        distance:Math.hypot(...drive.map((v,i)=>v-ear[i])),
        present:calls.ships.some(q=>q.id===s.id)};
    }
    const framed=measure();
    // The portrait orbit changes the framing distance. Also test the same
    // sightline from 50 km so a tighter shot never skips the far-field case.
    const scale=50000/framed.camera;
    cam.ex=s.x+(cam.ex-s.x)*scale;
    cam.ey=s.y+(cam.ey-s.y)*scale;
    cam.ez=s.z+(cam.ez-s.z)*scale;
    return [framed,measure()];
  })()`);
  assert.ok(result[0].camera>result[0].length*1.5,JSON.stringify(result));
  assert.ok(result[1].camera>40000,JSON.stringify(result));
  for(const shot of result){
    assert.equal(shot.kind,kind);
    assert.ok(shot.length>10000 && shot.present && shot.distance<450,JSON.stringify(shot));
  }
});

test('close perspectives stay with the camera and increasing distance compresses smoothly', () => {
  const b=portrait();
  const out=b.run(`(()=>{
    ships=[{id:0,x:0,y:0,z:0,slen:20}];
    actionCamera={kind:'duel',index:1,subject:0};
    cam.ey=cam.ez=0;
    const distances=[0,35,185,200,201,270,550,2000,100000];
    return distances.map(d=>{cam.ex=d; return listen()[0];});
  })()`);
  assert.deepEqual(Array.from(out.slice(0,4)),[0,35,185,200]);
  assert.ok(out[4]>200.9 && out[4]<201);
  assert.ok(out.every((v,i)=>!i || v>=out[i-1]-1e-7));
  assert.ok(out.at(-1)<350);
});

test('manual overviews hold a central exchange, while exploring follows the actual camera', () => {
  const b=portrait();
  const out=b.run(`(()=>{
    warT0=0;battleTime=8;bc.combat=4;bc.far=1;
    cam.ex=-90000;cam.ey=cam.ez=cam.yaw=cam.pitch=0;
    ships=[0,1,2].map(id=>({id,x:0,y:0,z:id===0?32000:id*10,arr:true,vao:{},slen:20}));
    ships[0].lastFire=ships[1].lastFire=battleTime;
    watchMode="all";const first=audioSubject().id,wide=listen()[0];
    battleTime+=2;ships[2].lastFire=battleTime;
    const held=audioSubject().id;
    watchMode="top";const top=audioSubject().id;
    watchMode="free";const free=listen()[0],remote=calls.distant;
    cam.ex=800;COSMOS={driving:true};const jumping=listen()[0],travel=calls.distant;
    COSMOS=null;const local=listen()[0];
    return {first,wide,held,top,free,remote,jumping,travel,local,back:calls.distant};
  })()`);
  assert.equal(out.first,1);
  assert.equal(out.held,1);
  assert.equal(out.top,2);
  assert.ok(out.wide<-400 && out.wide>-500);
  assert.equal(out.free,-90000);
  assert.equal(out.jumping,800);
  assert.equal(out.local,800);
  assert.equal(out.remote,0);
  assert.equal(out.travel,0);
  assert.ok(out.back>0);
});

test('cuts clear Doppler and relative motion without erasing real passes in the new shot', () => {
  const b=portrait();
  const out=b.run(`(()=>{
    cam.ex=cam.ey=cam.ez=0;
    actionCamera={kind:"chase",index:1,subject:0};
    ships=[{id:0,x:180,y:0,z:0,slen:20}];
    listen();bc.flyAt=9000;
    actionCamera.index++;cam.ex=30;listen();
    const falsePasses=calls.passes,reset=bc.flyAt;
    cam.ex+=15;listen();
    return {reset,falsePasses,passes:calls.passes,resets:calls.resets};
  })()`);
  assert.equal(out.reset,0);
  assert.equal(out.falsePasses,0);
  assert.equal(out.passes,1);
  assert.equal(out.resets,2);
});

test('the held breakup, replay focus, and cabin each use the corresponding viewpoint', () => {
  const b=portrait();
  const out=b.run(`(()=>{
    battleTime=13;
    cam.ex=30000;cam.ey=cam.ez=0;
    actionCamera={kind:"capital",index:1,subject:0};
    ships=[{id:0,x:0,y:0,z:0,slen:1200,dead:true,deadT:10}];
    const tail=listen()[0];
    replayState={t:9,focus:[13000,0,0],subject:null};
    const replay=listen()[0];
    replayState=null;ships[0].dead=false;
    actionCamera.kind='captain';cam.ex=650;
    const cabin=listen()[0];pilotId=0;
    return {tail,replay,cabin,pilot:listen()[0]};
  })()`);
  assert.ok(out.tail>200 && out.tail<350);
  assert.ok(out.replay>13200 && out.replay<13350);
  assert.equal(out.cabin,650);
  assert.equal(out.pilot,650);
});

test('a fleet with no dedicated jump still sounds its entry flash exactly once',()=>{
  const b=portrait();
  const calls=b.run(`(()=>{
    const events=[];bc.audio.arrival=(...a)=>events.push(a);
    battleTime=1;
    const ship={id:51,x:11,y:12,z:13,slen:95,race:0};
    arrivalEffect(ship,1);arrivalEffect(ship,1);
    arrivalEffect({...ship,id:52,slen:15,audioCame:null},1);
    return events;
  })()`);
  assert.equal(calls.length,1);
  assert.deepEqual(Array.from(calls[0]),['rocket',11,12,13,95,false]);
});
