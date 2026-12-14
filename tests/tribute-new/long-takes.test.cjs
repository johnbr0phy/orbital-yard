const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function pursuit(width=390,height=844){
  const b=loadBattle({width,height});
  b.run(`
    watchMode='action';sel=pilotId=actionCamera=null;warT0=0;battleTime=20;
    ships.length=0;
    for(let i=0;i<4;i++)ships.push({id:i,side:i?1:0,arr:true,vao:{},slen:i===1?240:21,
      x:i?720:0,y:0,z:i===2?540:0,yaw:0,v:135,lastFire:20,race:6});
    updateActionCamera(20,0);
    const track=actionCamera;
    cinemaStart(track,{kind:'chase',subject:0,partner:1},ships,20);
    const firstCut=track.index;
    function tick(dt){
      battleTime+=dt;
      for(const s of ships)if(!s.dead){s.lastFire=battleTime;s.x+=s.v*dt;}
      updateActionCamera(battleTime,dt);
    }
  `);
  return b;
}

test('the pursuit continues through a breakup into a second live engagement without snapping',()=>{
  for(const [w,h,hz] of [[390,844,30],[1280,720,60]]){
    const result=pursuit(w,h).run(`(()=>{
      const dt=1/${hz},s=ships[0],t=ships[1];
      let previous,step=0,zoom=0,blast=false;
      for(let i=0;i<12*${hz};i++){
        if(i===4*${hz}){
          t.dead=true;t.deadT=battleTime;t.vao=null;
          beams.push({from:0,target:2,t0:battleTime,life:12,coherent:true});
        }
        tick(dt);
        if(i===6*${hz})blast=track.payoff?.id===1;
        const [f,r,u]=camBasis(),d=V.sub(cinemaPosition(s,battleTime),[cam.ex,cam.ey,cam.ez]);
        const depth=V.dot(d,f),x=V.dot(d,r)*cvs.height/(depth*Math.tan(.44)*cvs.width),y=V.dot(d,u)/(depth*Math.tan(.44));
        if(previous){
          step=Math.max(step,Math.hypot(x-previous.x,y-previous.y)/dt);
          zoom=Math.max(zoom,Math.abs(depth/previous.depth-1)/dt);
        }
        previous={x,y,depth};
      }
      return {blast,same:firstCut===track.index,partner:track.partner,step,zoom};
    })()`);
    assert.ok(result.blast&&result.same&&result.partner===2&&result.step<2.5&&result.zoom<1.6,JSON.stringify(result));
  }
});

test('an idle chase yields promptly to fighting elsewhere',()=>{
  const b=pursuit();
  assert.ok(b.run(`(()=>{
    ships[3].side=0;beams.push({from:2,target:3,t0:20,life:15,coherent:true});
    for(let i=0;i<60;i++)updateActionCamera(battleTime+=.1,.1);
    return track.index>firstCut&&[2,3].includes(track.subject);
  })()`));
});

test('a live gap run and a predicted pass below a capital can both win a cut',()=>{
  const b=pursuit();
  assert.deepEqual(Array.from(b.run(`(()=>{
    beams.push({from:0,target:2,t0:20,life:1,coherent:true});
    const pick=()=>cinemaPass(track,{kind:'duel',subject:1,partner:3},ships,20).subject;
    const plain=pick();
    ships[0].wreckRun={at:21,until:22};
    const gap=pick();track.lastPass=-100;ships[0].wreckRun=null;
    Object.assign(ships[1],{x:450,y:90,v:5});
    return [plain,gap,pick()];
  })()`)),[1,0,0]);
});

test('a titan gets its arrival, a dead ship can frame reentry and manual cameras keep ownership',()=>{
  const b=pursuit();
  const result=b.run(`(()=>{
    sel=0;cinemaEvent(ships[1],20,'titan',10,ships[0]);sel=null;
    const ignored=!track.pending;
    cinemaEvent(ships[1],20,'titan',10,ships[0]);tick(.1);
    const start=track.index;
    for(let i=0;i<85;i++)tick(.1);
    const held=track.index===start&&track.feature.kind==='titan';
    ships[3].dead=true;ships[3].vao=null;
    window.reentryView=()=>({eye:[7,8,9],focus:[3,1,4],far:8000});
    for(let i=0;i<60;i++)tick(.1);
    cinemaEvent(ships[3],battleTime,'reentry',7);tick(.1);
    return [ignored,held,track.feature?.kind,cam.ex,cam.ey,cam.ez];
  })()`);
  assert.deepEqual(Array.from(result),[true,true,'reentry',7,8,9]);
});

test('a carrier shot opens out along the launch lane and keeps departing fighters on screen',()=>{
  for(const [width,height] of [[390,844],[1280,720]]){
    const b=pursuit(width,height);
    const result=b.run(`(()=>{
      const s=ships[1];
      s.hangar={width:100,mouth:[35,10,80]};
      for(let i=0;i<74;i++)tick(.1);
      cinemaEvent(s,battleTime,'carrier',6.2);
      let start,end,edge=0;
      for(let i=0;i<55;i++){
        s.yaw+=.003;tick(.1);
        const [f,r,u]=camBasis(),eye=[cam.ex,cam.ey,cam.ez];
        for(const lane of [0,120,170]){
          const point=gunWorld(s,V.add(s.hangar.mouth,[0,0,lane]),battleTime,true);
          const d=V.sub(point,eye),z=V.dot(d,f)*Math.tan(.44);
          if(lane===0){start??=V.len(d);end=V.len(d);}
          if(i>=14)edge=Math.max(edge,Math.abs(V.dot(d,r)/z*cvs.height/cvs.width),Math.abs(V.dot(d,u)/z));
        }
      }
      return {kind:track.feature?.kind,pullback:end/start,edge};
    })()`);
    assert.equal(result.kind,'carrier');
    assert.ok(result.pullback>1.25&&result.pullback<1.32&&result.edge<.93,JSON.stringify({width,...result}));
  }
});

test('a pilot using cover keeps the camera through the gap and into renewed combat',()=>{
  const b=pursuit();
  const result=b.run(`(()=>{
    const s=ships[0],t=ships[2];
    s.yaw=Math.PI*.75;s.wreckRun={at:22,until:23,partner:4,velocity:[135,0,0]};
    t.z=0;
    const shot=cinemaPass(track,{kind:'formation',subject:2,partner:null},ships,20);
    cinemaStart(track,shot,ships,20);
    const id=track.index;
    tick(.033);
    const forward=camBasis()[0][0];
    for(let i=0;i<90;i++)tick(1/30);
    s.wreckRun=null;
    beams.push({from:s.id,target:t.id,t0:battleTime,life:10,coherent:true});
    for(let i=0;i<180;i++)tick(1/30);
    return {forward,gap:shot.subject===s.id&&shot.partner==null,same:id===track.index,next:track.partner};
  })()`);
  assert.ok(result.forward>.93&&result.gap&&result.same&&result.next===2,JSON.stringify(result));
});

test('a turning carrier keeps the launch lane centred as the doors open',()=>{
  const b=pursuit();
  const result=b.run(`(()=>{
    const s=ships[1];
    s.hangar={width:60,mouth:[35,10,80]};
    for(let i=0;i<74;i++)tick(.1);
    cinemaEvent(s,battleTime,'carrier',6.2);
    for(let i=0;i<30;i++){s.yaw+=.035;tick(.1);}
    const lane=V.add(s.hangar.mouth,[0,0,.75*s.hangar.width]);
    const d=V.sub(gunWorld(s,lane,battleTime,true),[cam.ex,cam.ey,cam.ez]);
    const [f]=camBasis();
    return [track.feature?.kind,V.dot(V.norm(d),f),V.len(d)];
  })()`);
  assert.equal(result[0],'carrier');
  assert.ok(result[1]>.999&&result[2]>200,JSON.stringify(result));
});

test('the same planetary volley cannot interrupt or recut the end of a reentry or mothership shot',()=>{
  const b=pursuit();
  const n=b.run(`(()=>{
    let calls=0;
    window.OrbitalStrike={view(){calls++;return {look:[0,1,0],eye:[2,3,4],far:1000}}};
    for(const priority of [2,3]){
      const q={origin:[0,1,0]};
      track.feature={priority};frameSurfaceStrike(20,q);
      track.feature=null;frameSurfaceStrike(21,{...q});
    }
    frameSurfaceStrike(40,{origin:[0,1,0]});
    return calls;
  })()`);
  assert.equal(n,1);
});
