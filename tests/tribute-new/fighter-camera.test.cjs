const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
function scene(width=390,height=844,reducedMotion=false){
  const b=loadBattle({width,height,reducedMotion});
  b.run(`
    warT0=0; battleTime=20; watchMode='action'; ships.length=0;
    const craft={arr:true,vao:{},yaw:0,y:0,z:0,vy:0,vz:0,hpMax:3,hp:2,side:0,race:1,slen:14};
    const fighter={...craft,id:0,x:0,v:130,vx:130,meta:{length:14,height:5,beam:8}};
    const heavy={...craft,id:1,x:1000,z:280,y:190,v:3,vx:-3,slen:460,side:1,race:4};
    const fragment={uid:64,src:32,x:235,z:70,y:0,vx:0,vy:0,vz:0,rad:48,extents:[25,30,25],
      yaw:0,ang:0,spin:.02,ax:[0,1,0],bax:[0,1,0],bang:0,t0:17,vao:true};
    ships.push(fighter,heavy);
    beams.push({from:0,target:1,t0:19.9,life:10,coherent:true});
    updateActionCamera(20,0);
    const director=actionCamera;
    wrecks.push(fragment);
    fighter.wreckRun={uid:64,at:21.8,until:23,velocity:[130,0,0]};
    function tick(dt=1/60){
      battleTime+=dt;
      fighter.x+=fighter.vx*dt;heavy.x+=heavy.vx*dt;
      for(const p of tracers)p.x+=p.vx*dt;
      updateWatchCamera(battleTime,dt);
    }
    function framePoint(p){
      const [f,r,u]=camBasis(),d=V.sub(p,[cam.ex,cam.ey,cam.ez]),z=V.dot(d,f)*Math.tan(.44);
      if(!(z>0))throw Error('behind camera');
      return [V.dot(d,r)/z*cvs.height/cvs.width,V.dot(d,u)/z];
    }
    function incoming(){
      return {from:1,cameraTarget:0,x:fighter.x+420,y:0,z:0,vx:-310,vy:0,vz:0,t0:battleTime,life:2,damage:3};
    }
  `);
  return b;
}

test('a live wreck run reveals the capital behind the same fighter and follows an actual incoming round',()=>{
  for(const [w,h] of [[390,844],[1280,720]]){
    const r=scene(w,h).run(`(()=>{
      director.until=director.clock;
      tick();
      const first=director.index,cover=director.run?.phase;
      let last,step=0,edge=0;
      for(let i=0;i<184;i++){
        tick();
        const f=camBasis()[0];
        if(last)step=Math.max(step,V.len(V.sub(f,last))*60);
        last=f;
        edge=Math.max(edge,...cinemaCorners(fighter,battleTime).flatMap(framePoint).map(Math.abs));
      }
      const reveal=director.run?.phase,far=framePoint(cinemaPosition(heavy,battleTime));
      const same=first===director.index&&director.subject===0;
      tracers.push(incoming());tick();
      while(!director.threat&&battleTime<23.27)tick();
      let aim=0;
      for(let i=0;i<46;i++){
        tick();
        aim=Math.max(aim,Math.hypot(...framePoint([tracers[0].x,0,0])));
      }
      const view=director.kind,from=director.partner;
      fighter.dead=true;fighter.vao=null;fighter.deadT=battleTime;tick();tick();
      return {cover,reveal,same,far,edge,step,view,from,aim,loss:director.payoff?.id};
    })()`);
    assert.ok(r.cover==='cover'&&r.reveal==='reveal'&&r.same&&r.far.every(n=>Math.abs(n)<.84),JSON.stringify(r));
    assert.ok(r.edge<.92&&r.step<1.2,JSON.stringify(r));
    assert.ok(r.view==='cockpit'&&r.from===1&&r.aim<.03&&r.loss===0,JSON.stringify(r));
  }
});
test('queued, departing, obscured and expired rounds never summon the cockpit',()=>{
  const b=scene();
  const r=b.run(`(()=>{
    const p=incoming();tracers.push(p);
    const visible=()=>!!cinemaIncoming(fighter,battleTime);
    const states=[visible()];
    for(const prop of ['dead','pending','launch']){
      p[prop]=true;states.push(visible());p[prop]=false;
    }
    p.vx=500;states.push(visible());p.vx=-310;
    p.life=.4;states.push(visible());p.life=2;
    fieldBodies=[{center:[210,0,0],radius:35}];states.push(visible());fieldBodies=[];
    fragment.z=0;states.push(visible());fragment.z=70;
    heavy.cloaked=true;states.push(visible());
    return states;
  })()`);
  assert.deepEqual(Array.from(r),[true,false,false,false,false,false,false,false,false]);
});
test('reduced motion, a manual visit and replay retain the existing view',()=>{
  for(const mode of ['reduced','visit','replay']){
    const b=scene(390,844,mode==='reduced');
    const ok=b.run(`(()=>{
      cinemaStart(director,{kind:'chase',subject:0,partner:1},ships,battleTime);
      director.clock+=2;
      if('${mode}'==='visit')director.aboard=director.visit=true;
      if('${mode}'==='replay')replayState={};
      tracers.push(incoming());tick();
      return !director.threat&&!director.run;
    })()`);
    assert.ok(ok,mode);
  }
});

test('First One charges interrupt a run, and a catastrophic breakup keeps the camera through its last rupture',()=>{
  const b=scene();
  const result=b.run(`(()=>{
    director.until=director.clock;tick();
    const started=!!director.run;
    Object.assign(heavy,{race:17,fo:0,meta:{length:460,height:100,beam:160},foCharge:{at:battleTime,target:0}});
    tick();
    const ancient=!!director.ancient&&director.subject===1&&!director.run;
    heavy.race=4;heavy.foCharge=null;director.ancient=null;
    cinemaStart(director,{kind:'capital',subject:heavy.id,partner:null},ships,battleTime);
    const index=director.index;
    Object.assign(heavy,{dead:true,vao:null,destruction:'catastrophic',deadT:battleTime});
    for(let i=0;i<360;i++){battleTime+=1/120;updateActionCamera(battleTime,1/60);}
    const stayed=director.payoff?.id===1&&director.index===index;
    for(let i=0;i<90;i++)tick();
    return [started,ancient,stayed,director.index>index];
  })()`);
  assert.deepEqual(Array.from(result),[true,true,true,true]);
});

test('an asteroid between pilot and capital prevents the reveal',()=>{
  const r=scene().run(`(()=>{
    fieldBodies=[{center:[700,122,182],radius:121}];
    director.until=director.clock;
    for(let i=0;i<195;i++)tick();
    return {phase:director.run?.phase,clear:fieldHit([cam.ex,cam.ey,cam.ez],cinemaPosition(fighter,battleTime))>=1};
  })()`);
  assert.ok(r.phase==='cover'&&r.clear,JSON.stringify(r));
});

test('a passing visible capital takes the reveal when the first bearing closes',()=>{
  const result=scene().run(`(()=>{
    director.until=director.clock;tick();
    const first=director.index,chosen=director.partner;
    fieldBodies=[{center:[700,122,182],radius:121}];
    const crossing={...heavy,id:2,x:700,y:50,z:-480,slen:310};ships.push(crossing);
    for(let i=0;i<165;i++)tick();
    return [chosen,director.partner,director.run?.phase,director.subject,director.index===first,
      Math.hypot(...framePoint(cinemaPosition(crossing,battleTime)))];
  })()`);
  assert.deepEqual(Array.from(result.slice(0,5)),[1,2,'reveal',0,true]);
  assert.ok(result[5]<.8);
});

test('a slow-motion round stays in view until it reaches the pilot or changes target',()=>{
  const result=scene().run(`(()=>{
    cinemaStart(director,{kind:'chase',subject:0,partner:1},ships,battleTime);
    director.clock+=2;
    const round={...incoming(),tgt:0};missiles.push(round);
    tick();
    for(let i=0;i<120;i++){
      const dt=1/240;
      battleTime+=dt;fighter.x+=fighter.vx*dt;round.x+=round.vx*dt;
      updateActionCamera(battleTime,1/60);
    }
    const held=director.kind==='cockpit'&&director.threat?.p===round;
    round.tgt=7;tick();
    return [held,!director.threat,director.subject];
  })()`);
  assert.deepEqual(Array.from(result),[true,true,0]);
});

test('an impact, a spent round or a round that passes the canopy cuts back outside without an empty cockpit hold',()=>{
  for(const change of ['round.dead=true','round.x=fighter.x-20','round.z+=400','round.y+=400','battleTime=director.threat.at']){
    const result=scene().run(`(()=>{
      cinemaStart(director,{kind:'chase',subject:0,partner:1},ships,battleTime);
      director.clock+=2;
      const round=incoming();tracers.push(round);
      tick();
      const view=director.kind;
      ${change};tick();
      return [view,director.kind,!!director.threat,director.subject,director.partner];
    })()`);
    assert.deepEqual(Array.from(result),['cockpit','chase',false,0,1],change);
  }
});
