const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function scene(width=1280,height=720,reducedMotion=false){
  const b=loadBattle({width,height,reducedMotion});
  b.run(`
    watchMode='action';warT0=0;battleTime=20;
    const craft={vao:{},arr:true,side:0,race:4,yaw:0,slen:14,hp:4,hpMax:4,x:0,y:0,z:0,v:125,vx:125,vy:0,vz:0};
    const pilot={...craft,id:0,lastFire:19.9,meta:{length:14,height:5,beam:9}};
    const heavy={...craft,id:1,side:1,race:5,x:450,y:50,z:840,v:8,vx:8,slen:790,meta:{length:790,height:150,beam:210}};
    ships.push(pilot,heavy);updateActionCamera(20,0);
    const a=actionCamera;
    function tick(dt=1/60){
      battleTime+=dt;pilot.x+=dt*pilot.vx;heavy.x+=dt*heavy.vx;
      updateWatchCamera(battleTime,dt);
    }
    function project(p){
      const [f,r,u]=camBasis(),d=V.sub(p,[cam.ex,cam.ey,cam.ez]),z=V.dot(d,f)*Math.tan(.44);
      if(z<0)return [Infinity,Infinity];
      return [V.dot(d,r)*cvs.height/cvs.width/z,V.dot(d,u)/z];
    }
    function edge(q){return Math.max(...cinemaCorners(q,battleTime).flatMap(project).map(Math.abs));}
  `);
  return b;
}

test('open sky holds on the fighter, reveals a previously invisible broadside, then holds both hulls without a cut',()=>{
  for(const [w,h,hz] of [[1280,720,60],[390,844,30]]){
    const result=scene(w,h).run(`(()=>{
      ships.forEach(s=>cinemaCorners(s,battleTime));
      const before=JSON.stringify(ships);a.until=a.clock;updateActionCamera(20,0);
      const same=before===JSON.stringify(ships),first=a.index;
      let hidden=true,turn=0,edgeMax=0,large=Infinity,drift=0,prior;
      for(let i=0;i<6*${hz};i++){
        tick(1/${hz});
        const f=camBasis()[0];
        if(prior)turn=Math.max(turn,V.len(V.sub(f,prior))*${hz});
        prior=f;
        edgeMax=Math.max(edgeMax,edge(pilot));
        const corners=cinemaCorners(heavy,battleTime).map(project);
        if(i<${hz}*.85)hidden&&=corners.every(c=>c[1]<-1);
        if(i>3.6*${hz}){
          const x=corners.map(c=>c[0]);
          large=Math.min(large,(Math.max(...x)-Math.min(...x))/2);
          drift=Math.max(drift,...project(cinemaPosition(heavy,battleTime)).map(Math.abs));
        }
      }
      return {same,hidden,edgeMax,turn,large,drift,held:first===a.index&&a.run?.phase==='reveal'&&a.subject===0&&a.partner===1};
    })()`);
    assert.ok(result.same&&result.hidden&&result.held,JSON.stringify(result));
    assert.ok(result.edgeMax<.91&&result.turn<1.2&&result.large>.36&&result.drift<.45,JSON.stringify(result));
  }
});

test('the open sky shot requires live contact, clear space and an automatic view',()=>{
  const b=scene();
  const result=b.run(`(()=>{
    const pick=()=>!!cinemaRun(a,ships,battleTime)?.run?.tilt;
    pilot.lastFire=-100;const idle=pick();pilot.lastFire=20;
    fieldBodies=[{center:[225,25,420],radius:110}];const hidden=pick();fieldBodies=[];
    heavy.cloaked=true;const cloak=pick();heavy.cloaked=false;
    sel=0;const selected=pick();sel=null;pilotId=0;const helm=pick();pilotId=null;
    replayState={};const replay=pick();replayState=null;a.visit=true;const visit=pick();a.visit=false;
    const live=pick(),repeat=pick();
    return [idle,hidden,cloak,selected,helm,replay,visit,live,repeat];
  })()`);
  assert.deepEqual(Array.from(result),[false,false,false,false,false,false,false,true,false]);
  assert.ok(scene(390,844,true).run('!cinemaRun(a,ships,battleTime)'));
});

test('a wounded survivor stays foregrounded as the ally appears over its shoulder',()=>{
  for(const [w,h] of [[390,844],[1280,720]]){
    const result=scene(w,h).run(`(()=>{
      pilot.hp=.3;pilot.hurtT=19.9;
      const lead={...heavy,id:2,side:0,x:700,y:120,z:550,arr:false,delay:21.1,reliefBatch:0};
      const escort={...craft,id:3,x:550,z:300};
      const wave={ids:[2],side:0,id:0,phase:'launched'};
      ships.push(lead,escort);reliefBatches.push(wave);
      a.started=-2;tick();
      const first=a.index,held=a.battleShot?.kind==='relief'&&a.subject===0&&a.partner===2;
      let edgeMax=0,offset=0,room=0;
      for(let i=0;i<135;i++){
        if(battleTime>=21.1&&!lead.arr){lead.arr=true;lead.reliefArrivedAt=wave.arrivedAt=battleTime;}
        tick();edgeMax=Math.max(edgeMax,edge(pilot));
        if(lead.arr){
          const [x,y]=project(cinemaPosition(lead,battleTime));
          offset=Math.max(offset,Math.abs(x),Math.abs(y));
          room=Math.max(room,y-project(cinemaPosition(pilot,battleTime))[1]);
        }
      }
      return {held:held&&a.index===first,offset,edgeMax,room};
    })()`);
    assert.ok(result.held&&result.edgeMax<.91&&result.offset<.76&&result.room>.48,JSON.stringify(result));
  }
});

test('a nearly finished event hands off ahead of the jump without a stray cut',()=>{
  const b=scene();
  const result=b.run(`(()=>{
    cinemaStart(a,{kind:'capital',subject:1,partner:null,hold:3.8},ships,20);
    a.battleShot={kind:'sever'};a.started=-3.5;a.until=.3;
    const lead={...heavy,id:2,side:0,arr:false,delay:21.2,reliefBatch:0};
    ships.push(lead);reliefBatches.push({ids:[2],side:0,id:0,phase:'launched'});
    tick();
    const first=a.index;
    for(let i=0;i<65;i++)tick();
    return [a.battleShot?.kind,a.index===first,a.subject,a.partner,!lead.arr];
  })()`);
  assert.deepEqual(Array.from(result),['relief',true,0,2,true]);
});
