const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {loadBattle}=require('./headless-battle.cjs');
function scene(){const b=loadBattle();b.run(`ships.length=0;for(let i=0;i<8;i++)ships.push({id:i,seed:100+i,race:6,x:(i<4?-1:1)*450,y:0,z:(i%4)*100,yaw:i<4?0:Math.PI,slen:i%4===0?300:25,v:160,side:i<4?0:1,mark:(i+4)%8,arr:true,grace:false,dead:false,vao:{},lastFire:0,hurtT:-100});warT0=0;sel=null;pilotId=null;watchMode='action';actionCamera=null;`);return b;}
const visible=`s=>{const [f,r,u]=camBasis();return cinemaCorners(s,battleTime).every(p=>{const d=V.sub(p,[cam.ex,cam.ey,cam.ez]),z=V.dot(d,f);return z>0&&Math.abs(V.dot(d,u)/z)<Math.tan(.44)&&Math.abs(V.dot(d,r)/z)<Math.tan(.44)*cvs.width/cvs.height;});}`;
test('opening frames both arriving fleets on desktop and portrait screens',()=>{for(const [w,h]of [[1440,900],[390,844]]){const b=scene();const r=b.run(`(()=>{cvs.width=${w};cvs.height=${h};ships.forEach(s=>{s.arr=false;s.grace=true});battleTime=.1;updateActionCamera(.1,.016);return {kind:actionCamera.kind,finite:Object.values(cam).every(Number.isFinite),visible:ships.every(${visible})};})()`);assert.equal(r.kind,'arrival');assert.ok(r.finite&&r.visible,JSON.stringify(r));}});
test('distinct war seeds vary the opening subject and timing without consuming combat rolls',()=>{
  const b=scene();
  const [unique,low,high,deterministic,early]=b.run(`(()=>{
    ships.forEach(s=>{s.grace=true;s.arr=false;s.lastFire=-100;s.delay=.46+.06*s.id;});
    const first=seed=>{warSeed=seed;actionCamera=null;updateActionCamera(0,.016);return [actionCamera.subject,actionCamera.duration,actionCamera.height];};
    const starts=Array.from({length:24},(_,i)=>first(i));
    const repeat=JSON.stringify(first(12))===JSON.stringify(starts[12]);
    const durations=starts.map(s=>s[1]);
    const early=ships[actionCamera.subject];early.arr=true;early.grace=false;early.lastFire=1;
    const joined=vanguardShot(actionCamera,ships,1.01)===null&&actionCamera.battleJoined;
    return [new Set(starts.map(s=>s[0])).size,Math.min(...durations),Math.max(...durations),repeat,joined];
  })()`);
  assert.ok(unique>=3&&high-low>.6&&deterministic&&early,JSON.stringify({unique,low,high,deterministic,early}));
});
test('live engagements produce varied scales, both sides and periodic battlefield views',()=>{const b=scene();const r=b.run(`(()=>{warT0=-100;const kinds=new Set(),sides=new Set(),cuts=[];for(let i=0;i<9000;i++){const now=i/60;ships.forEach(s=>{s.lastFire=now;s.hurtT=now-.5});updateActionCamera(now,1/60);kinds.add(actionCamera.kind);sides.add(ships[actionCamera.subject].side);if(cuts.at(-1)?.index!==actionCamera.index)cuts.push({index:actionCamera.index,time:now});}return {kinds:[...kinds],sides:[...sides],holds:cuts.slice(1).map((s,i)=>s.time-cuts[i].time)};})()`);for(const k of ['chase','duel','capital','top','all'])assert.ok(r.kinds.includes(k),JSON.stringify(r));assert.equal(r.sides.length,2);assert.ok(r.holds.every(n=>n>=3.8),JSON.stringify(r));});
test('director prefers an actual firing pair over an idle flagship',()=>{const b=scene();const r=b.run(`(()=>{warT0=-100;ships.forEach(s=>{s.lastFire=-100;s.x+=s.id===0?50000:0});ships[2].lastFire=20;ships[6].hurtT=20;updateActionCamera(20,.016);return [actionCamera.subject,actionCamera.partner];})()`);assert.deepEqual(Array.from(r).sort((a,b)=>a-b),[2,6]);});
test('chase keeps a fast turning fighter in frame at 30 and 60 fps',()=>{for(const hz of [30,60]){const b=scene();const r=b.run(`(()=>{warT0=-100;ships[2].slen=16;updateActionCamera(20,0);cinemaStart(actionCamera,{kind:'chase',subject:2,partner:6},ships,20);let misses=0,jump=0,lastYaw;for(let i=0;i<${hz*5};i++){const now=20+i/${hz},s=ships[2];s.yaw+=.24/${hz};s.x+=Math.cos(s.yaw)*220/${hz};s.z+=Math.sin(s.yaw)*220/${hz};s.lastFire=now;ships[6].lastFire=now;battleTime=now;updateActionCamera(now,1/${hz});if(!(${visible})(s))misses++;if(lastYaw!=null)jump=Math.max(jump,Math.abs(Math.atan2(Math.sin(cam.yaw-lastYaw),Math.cos(cam.yaw-lastYaw))));lastYaw=cam.yaw;}return {misses,jump,finite:Object.values(cam).every(Number.isFinite)};})()`);assert.ok(r.finite&&r.misses===0&&r.jump<.05,JSON.stringify({hz,...r}));}});
test('duel framing fits both hulls through separation and portrait resize',()=>{const b=scene();const r=b.run(`(()=>{warT0=-100;updateActionCamera(20,0);cinemaStart(actionCamera,{kind:'duel',subject:0,partner:4},ships,20);cvs.width=390;cvs.height=844;let visible=false;for(let i=0;i<180;i++){battleTime=20+i/60;ships[0].lastFire=ships[4].lastFire=battleTime;updateActionCamera(battleTime,1/60);if(i===179)visible=[ships[0],ships[4]].every(${visible});}return {visible,finite:Object.values(cam).every(Number.isFinite)};})()`);assert.ok(r.visible&&r.finite,JSON.stringify(r));});
test('destroyed subject or opponent gets a held payoff before another cut',()=>{for(const id of [2,6]){const b=scene();const r=b.run(`(()=>{warT0=-100;updateActionCamera(20,0);cinemaStart(actionCamera,{kind:'duel',subject:2,partner:6},ships,20);const index=actionCamera.index;ships[${id}].dead=true;ships[${id}].deadT=20;ships[${id}].vao=null;for(let i=0;i<120;i++)updateActionCamera(20+i/60,1/60);const held=actionCamera.index===index;for(let i=120;i<240;i++)updateActionCamera(20+i/60,1/60);return {held,cut:actionCamera.index>index,finite:Object.values(cam).every(Number.isFinite)};})()`);assert.ok(r.held&&r.cut&&r.finite,JSON.stringify(r));}});
test('camera can hold the final explosion with no living ships',()=>{const b=scene();assert.ok(b.run(`(()=>{warT0=-100;updateActionCamera(20,0);cinemaStart(actionCamera,{kind:'chase',subject:2,partner:6},ships,20);ships.forEach(s=>{s.dead=true;s.deadT=20;s.vao=null});for(let i=0;i<200;i++)updateActionCamera(20+i/60,1/60);return Object.values(cam).every(Number.isFinite);})()`));});
test('quiet battle and a lone moving survivor still have a stable camera',()=>{const b=scene();const r=b.run(`(()=>{warT0=-100;ships.length=1;ships[0].slen=30;ships[0].v=160;let error=0;for(let i=0;i<300;i++){ships[0].x+=160/60;updateActionCamera(20+i/60,1/60);const s=ships[0],d=Math.atan2(s.z-cam.ez,s.x-cam.ex)-cam.yaw;if(i>120)error=Math.max(error,Math.abs(Math.atan2(Math.sin(d),Math.cos(d))));}return {error,finite:Object.values(cam).every(Number.isFinite)};})()`);assert.ok(r.finite&&r.error<.1,JSON.stringify(r));});
test('blocked planned angle is replaced before displaying the shot',()=>{const b=scene();assert.ok(b.run(`(()=>{warT0=-100;updateActionCamera(20,0);const shot={kind:'capital',subject:0,partner:4};let p=cinemaStart(actionCamera,shot,ships,20);worldBodies=[{center:p.eye.slice(),radius:140}];p=cinemaStart(actionCamera,shot,ships,20);return !cinemaBlocked(p.eye,p.focus,0,4,ships);})()`));});
test('automatic camera never takes over manual follow or consumes combat randomness',()=>{const b=scene(),c=scene();assert.ok(b.run(`(()=>{sel=0;const before=JSON.stringify(cam);updateWatchCamera(15,.1);return before===JSON.stringify(cam)&&actionCamera===null;})()`));b.run(`sel=null;warT0=-100;for(let i=0;i<900;i++)updateActionCamera(20+i/60,1/60)`);assert.equal(b.run('combatRandom()'),c.run('combatRandom()'));});
test('both rendering engines share battle framing and target selection before the native opening rules',()=>{const block=path=>{const text=fs.readFileSync(path,'utf8');return text.slice(text.indexOf('// The camera observes combat'),text.indexOf('\nfunction cinemaStart('));};assert.equal(block('armada-war-tribute-new.html'),block('armada-three-engine.js'));});
test('sister finishes vary deterministically without mutating fleet palettes',()=>{const b=scene();const r=b.run(`(()=>{const a=hullFinish(ships[1]),again=hullFinish(ships[1]),sister=hullFinish(ships[2]);return {same:JSON.stringify(a)===JSON.stringify(again),different:JSON.stringify(a)!==JSON.stringify(sister),finite:[...a.color,...a.trim].every(x=>Number.isFinite(x)&&x>=0&&x<=1)};})()`);assert.ok(r.same&&r.different&&r.finite);});
test('small attack craft use sprint on approach but escort and capitals retain their pace',()=>{const b=scene();const r=b.run(`(()=>{const s={slen:35,spd:100,spdMax:180};return [craftWant(s,0,null,'ATTACK',1200,1),craftWant(s,0,null,'DEFEND',1200,1),craftWant({...s,hulls:10},0,null,'ATTACK',1200,1)];})()`);assert.ok(r[0]>160);assert.ok(r[1]<100);assert.equal(r[2],100);});
test('interiors introduce the same captain and cockpit between exterior shots without taking control',()=>{
 const b=scene();b.run(`window.ArmadaCrew={drawInterior(){}};warT0=-100;`);
 const r=b.run(`(()=>{const shots=[];for(let i=0;i<9000;i++){const now=20+i/60;ships.forEach(s=>s.lastFire=now);updateActionCamera(now,1/60);if(shots.at(-1)?.index!==actionCamera.index)shots.push({index:actionCamera.index,kind:actionCamera.kind,id:actionCamera.subject,clock:actionCamera.clock});}return {shots,sel,pilotId,finite:Object.values(cam).every(Number.isFinite)};})()`);
 const entries=r.shots.filter(s=>s.kind==='captain');assert.ok(entries.length>=2);assert.equal(r.sel,null);assert.equal(r.pilotId,null);assert.ok(r.finite);
 for(const entry of entries){const i=r.shots.indexOf(entry),before=r.shots[i-1],after=r.shots[i+1];assert.equal(before.id,entry.id);assert.ok(['chase','duel','capital'].includes(before.kind));assert.equal(after.kind,'cockpit');assert.equal(after.id,entry.id);assert.ok(after.clock-entry.clock>=3.99);}
});
test('interior camera stays ahead of actual hull bounds and exits when its captain dies',()=>{
 const b=scene();assert.ok(b.run(`(()=>{window.ArmadaCrew={drawInterior(){}};warT0=-100;updateActionCamera(20,0);cinemaStart(actionCamera,{kind:'cockpit',subject:2,partner:6},ships,20);updateActionCamera(20,.016);const s=ships[2],forward=[Math.cos(s.yaw),0,Math.sin(s.yaw)],eye=[cam.ex,cam.ey,cam.ez],clear=cinemaCorners(s,20).every(p=>V.dot(V.sub(eye,p),forward)>0);s.dead=true;s.deadT=20;updateActionCamera(20.1,.1);return clear&&!cinemaInteriorKind(actionCamera.kind)&&pilotId==null&&sel==null;})()`));
});

test('capital and duel shots frame both aspect ratios on the first frame after rotation',()=>{
  for(const kind of ['capital','duel']){
    const b=scene();
    assert.ok(b.run(`(()=>{
      warT0=-100;updateActionCamera(20,0);
      cinemaStart(actionCamera,{kind:'${kind}',subject:0,partner:4},ships,20);
      cvs.width=360;cvs.height=800;
      updateActionCamera(20,1/60);
      return ships.filter(s=>s.id===0||('${kind}'==='duel'&&s.id===4)).every(${visible});
    })()`));
  }
});
test('a distant chase target dying does not trigger a pullback on its pursuer',()=>{
  const b=scene();
  assert.ok(b.run(`(()=>{
    warT0=-100;updateActionCamera(20,0);
    cinemaStart(actionCamera,{kind:'chase',subject:2,partner:6},ships,20);
    ships[6].dead=true;ships[6].deadT=20;ships[6].x=5000;
    updateActionCamera(20,.1);
    return actionCamera.payoff==null&&actionCamera.revealAt==null;
  })()`));
});
test('a fallen fighter yields to its surviving opponent before the next overview',()=>{
  const b=scene();
  assert.ok(b.run(`(()=>{
    warT0=-100;updateActionCamera(20,0);
    actionCamera.clock=41;ships[6].slen=77;
    cinemaStart(actionCamera,{kind:'chase',subject:2,partner:6},ships,20);
    ships[2].dead=true;ships[2].deadT=20;ships[2].vao=null;
    for(let i=0;i<60;i++)updateActionCamera(20+i/60,1/60);
    if(actionCamera.subject!==2)return false;
    for(let i=60;i<240;i++)updateActionCamera(20+i/60,1/60);
    return actionCamera.subject===6&&actionCamera.kind==='capital'&&(${visible})(ships[6]);
  })()`));
});
test('a paused director holds its composition and never resumes over free flight',()=>{
  const b=scene();
  assert.ok(b.run(`(()=>{
    warT0=-100;updateWatchCamera(20,.1);
    const before=JSON.stringify(cam);warClock.rate=0;
    for(let i=0;i<100;i++)updateWatchCamera(20,.1);
    warClock.rate=1;watchMode='free';updateWatchCamera(30,.1);
    return before===JSON.stringify(cam);
  })()`));
});

test('staggered arrivals keep the visible vanguard large despite distant late flagships',()=>{
  for(const [w,h] of [[1440,900],[390,844]]){
    const b=scene();
    const shots=b.run(`(()=>{
      cvs.width=${w};cvs.height=${h};
      for(const s of ships){s.delay=s.id%4===0?12:.45;s.arr=s.delay<1;if(!s.arr)s.z+=40000;}
      return [1,4,7].map(now=>{
        battleTime=now;updateActionCamera(now,1/60);
        const s=ships[actionCamera.subject],[f,r,u]=camBasis();
        const xy=cinemaCorners(s,now).map(p=>{
          const d=V.sub(p,[cam.ex,cam.ey,cam.ez]),z=V.dot(d,f)*Math.tan(.44);
          return [V.dot(d,r)*cvs.height/(z*cvs.width),V.dot(d,u)/z];
        });
        const span=i=>Math.max(...xy.map(q=>q[i]))-Math.min(...xy.map(q=>q[i]));
        return {size:Math.max(span(0),span(1))*.5,visible:s.arr&&(${visible})(s)};
      });
    })()`);
    for(const shot of shots)assert.ok(shot.visible&&shot.size>.18,JSON.stringify({w,h,shot}));
  }
});
test('active contact takes precedence over an unrelated squad target and expires',()=>{
  const b=scene();
  const result=b.run(`(()=>{
    warT0=-100;battleTime=20;
    for(const s of ships){s.lastFire=-100;s.hurtT=-100;}
    ships[2].lastFire=20;ships[2].mark=4;
    beams.push({from:2,target:7,t0:19.9,life:.6,coherent:true});
    updateActionCamera(20,1/60);
    const pair=[actionCamera.subject,actionCamera.partner].sort();
    const expired=cinemaExchanges(ships,21).size;
    ships[2].lastHit=5;ships[2].hurtT=21;
    const attacker=cinemaExchanges(ships,21).get(2).other.id;
    ships[5].cloaked=true;
    return {pair,expired,attacker,hidden:cinemaExchanges(ships,21).size,mark:ships[2].mark};
  })()`);
  assert.deepEqual(Array.from(result.pair),[2,7]);
  assert.equal(result.expired,0);assert.equal(result.attacker,5);
  assert.equal(result.hidden,0);assert.equal(result.mark,4);
});
test('long climbing exchanges keep the near hull legible and the distant ship in view',()=>{
  const b=scene();
  for(const kind of ['duel','chase'])for(const [w,h] of [[1280,720],[390,844]]){
    const result=b.run(`(()=>{
      warT0=-100;battleTime=20;cvs.width=${w};cvs.height=${h};updateActionCamera(20,0);
      const s=ships[2],t=ships[6];s.slen=60;Object.assign(t,{slen:120,x:1300,y:860,z:500});
      cinemaStart(actionCamera,{kind:'${kind}',subject:2,partner:6},ships,20);
      updateActionCamera(20,0);
      const [f,r,u]=camBasis(),eye=[cam.ex,cam.ey,cam.ez];
      const x=p=>{const d=V.sub(p,eye);return V.dot(d,r)*cvs.height/(V.dot(d,f)*Math.tan(.44)*cvs.width);};
      const near=cinemaCorners(s,20).map(x);
      return {visible:[s,t].every(${visible}),width:(Math.max(...near)-Math.min(...near))*.5,
        separation:Math.abs(x(cinemaPosition(t,20))-x(cinemaPosition(s,20)))};
    })()`);
    assert.ok(result.visible&&result.width>.18&&result.separation>.32,JSON.stringify({kind,w,h,result}));
  }
});
test('a fast crossing retains the pursued ship without whipping around on mobile or desktop',()=>{
  for(const hz of [30,60])for(const [w,h] of [[1280,720],[390,844]]){
    const b=scene();
    const result=b.run(`(()=>{
      warT0=-100;battleTime=20;cvs.width=${w};cvs.height=${h};
      const s=ships[2],t=ships[6],dt=1/${hz};
      Object.assign(s,{x:-600,y:-130,z:0,slen:46});
      Object.assign(t,{x:600,y:170,z:250,slen:120});
      updateActionCamera(20,0);
      cinemaStart(actionCamera,{kind:'chase',subject:s.id,partner:t.id},ships,20);
      let lost=0,turn=0,previous;
      for(let i=0;i<${hz}*14/3;i++){
        battleTime+=dt;s.x+=228*dt;t.x-=216*dt;s.lastFire=t.lastFire=battleTime;
        updateActionCamera(battleTime,dt);
        const [f,r,u]=camBasis(),d=V.sub(cinemaPosition(t,battleTime),[cam.ex,cam.ey,cam.ez]);
        const view=V.dot(f,d)*Math.tan(.44);
        if(!(${visible})(s)||Math.abs(V.dot(u,d))>view||Math.abs(V.dot(r,d))>view*cvs.width/cvs.height)lost++;
        if(previous)turn=Math.max(turn,V.len(V.sub(f,previous))/dt);
        previous=f;
      }
      return {lost,turn,kind:actionCamera.kind};
    })()`);
    assert.ok(result.lost===0&&result.turn<1.5&&result.kind==='chase',JSON.stringify({hz,w,h,result}));
  }
});

test('the opening can follow an incoming volley, but stale rounds cannot continue it',()=>{
 const b=scene();
 const result=b.run(`(()=>{
   battleTime=4;ships.forEach(s=>{s.lastFire=-10;s.grace=true;});
   const s=ships[2],t=ships[4];s.grace=t.grace=false;
   updateActionCamera(4,0);
   cinemaStart(actionCamera,{kind:'formation',subject:1,partner:null},ships,4);
   actionCamera.battleJoined=false;actionCamera.clock+=1.5;
   tracers.length=0;
   const p={from:2,cameraTarget:4,t0:4.2,life:2,x:-350,y:0,z:0,vx:800,vy:0,vz:0};
   tracers.push(p);s.lastFire=4.2;updateActionCamera(4.3,.05);
   const a=actionCamera,first=[a.subject,a.partner].sort();
   const seen=()=>cinemaExchanges(ships,4.3).size;
   const front=seen();p.pending=true;const pending=seen();p.pending=false;
   p.x=t.x+100;const passed=seen();p.x=0;t.cloaked=true;const hidden=seen();
   return [first.join(','),front,pending,passed,hidden];
 })()`);
 assert.deepEqual(Array.from(result),['2,4',2,0,0,0]);
});

test('squad framing keeps nearby wingmates on screen without following a distant straggler',()=>{
 for(const [w,h] of [[390,844],[1280,720]]){
  const b=scene();
  const result=b.run(`(()=>{
    cvs.width=${w};cvs.height=${h};warT0=-100;battleTime=20;
    ships.forEach((s,i)=>{s.squad=s.side;s.slen=25;s.x=i===0?-5800:s.side?2000:0;s.z=i*44});
    updateActionCamera(20,0);
    cinemaStart(actionCamera,{kind:'squad',subject:2,partner:null},ships,20);
    updateActionCamera(20,.033);
    const a=actionCamera,all=a.members.every(i=>(${visible})(ships[i]));
    const before=a.range;ships[3].x=18000;
    for(let i=0;i<25;i++)updateActionCamera(20+i/30,1/30);
    return [a.members.slice().sort().join(','),all,a.range<before*1.2,(${visible})(ships[2])];
  })()`);
  assert.deepEqual(Array.from(result),['1,2,3',true,true,true]);
 }
});

test('a distant loss releases the chase to a live opponent ahead',()=>{
  const b=scene();
  assert.ok(b.run(`(()=>{
    warT0=-100;updateActionCamera(20,0);
    const a=actionCamera,s=ships[2],d=ships[6],next=ships[5];d.x=1500;
    cinemaStart(a,{kind:'chase',subject:2,partner:6},ships,20);
    d.dead=true;d.deadT=20;
    const f=[-Math.cos(a.az)*Math.cos(a.el),-Math.sin(a.el),-Math.sin(a.az)*Math.cos(a.el)];
    [next.x,next.y,next.z]=V.add([s.x,s.y,s.z],V.mul(f,700));
    beams=[{from:s.id,target:next.id,t0:21.45,life:.42,coherent:true}];
    a.clock+=1.5;updateActionCamera(21.5,.033);
    return !a.payoff&&a.partner===next.id;
  })()`));
});
