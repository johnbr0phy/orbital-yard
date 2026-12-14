const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
function hunt(width=390,height=844,reducedMotion=false){
  const b=loadBattle({width,height,reducedMotion});
  b.run(`
    warT0=0;battleTime=20;ships.length=0;
    const vessel={arr:true,vao:{},yaw:0,x:0,y:0,z:0,side:0,race:17,slen:1800,
      meta:{desig:'Ancient',length:1800,beam:950,height:720}};
    const hunter={...vessel,id:1,fo:6,foFlight:{phase:'feint',target:2}};
    const victim={...vessel,id:2,side:1,race:6,x:6300,y:700,z:-1200,slen:250,meta:null};
    ships.push({...vessel,id:0,fo:0,x:1500,z:3300},hunter,victim,{...victim,id:3,z:2400});
    function stepLens(){
      battleTime+=1/60;
      updateWatchCamera(battleTime,1/60);
    }
    function projectLens(p){
      const [f,r,u]=camBasis(),d=V.sub(p,[cam.ex,cam.ey,cam.ez]),z=V.dot(d,f)*Math.tan(.44);
      if(!(z>0))throw Error('behind camera');
      return [V.dot(d,r)/z*cvs.height/cvs.width,V.dot(d,u)/z];
    }
  `);
  return b;
}
test('a moving First One keeps its prey in frame through charge, breakup and peel',()=>{
  for(const [width,height] of [[390,844],[1280,720]]){
    const r=hunt(width,height).run(`(()=>{
      stepLens();
      const a=actionCamera,first=a.index,hunt=cinemaCaption();
      let edge=0,pan=0,last,atImpact,after;
      for(let i=0;i<264;i++){
        hunter.x+=6;hunter.z-=2;
        if(i===50)hunter.foCharge={at:battleTime,target:2};
        if(i===170){
          hunter.foCharge=null;
          hunter.foFlight={phase:'peel',target:3};
          hunter.foEvent={at:battleTime,until:battleTime+2.6,target:2,point:[victim.x,victim.y,victim.z]};
          victim.dead=true;victim.deadT=battleTime;victim.vao=null;
        }
        if(i===185)ships[0].foCharge={at:battleTime,target:3};
        stepLens();
        const impact=projectLens(hunter.foEvent?.point||cinemaPosition(victim,battleTime));
        if(last)pan=Math.max(pan,Math.hypot(...V.sub([...impact,0],[...last,0])));
        last=impact;
        if(i===170)atImpact=Math.hypot(...impact);
        if(i===263)after=Math.hypot(...impact);
        const points=i<171?[...cinemaCorners(hunter,battleTime),...cinemaCorners(victim,battleTime)]:[hunter.foEvent.point];
        edge=Math.max(edge,...points.flatMap(projectLens).map(Math.abs));
      }
      const held=a.index===first&&a.subject===1&&a.partner===2;
      for(let i=0;i<70;i++)stepLens();
      return {hunt,edge,held,pan,after,atImpact,next:a.subject};
    })()`);
    assert.match(r.hunt,/Feint/);
    assert.ok(r.edge<.92&&r.pan<.05&&r.held&&r.after<.05&&r.atImpact>.2&&r.next===0,JSON.stringify(r));
  }
});
test('reduced motion removes the push into the blast, and pause and crew visits retain control',()=>{
  const b=hunt(390,844,true);
  const result=b.run(`(()=>{
    hunter.foCharge={at:20,target:2};
    stepLens();
    const initial=JSON.stringify(cam);
    warClock.rate=0;
    for(let i=0;i<80;i++)stepLens();
    const still=initial===JSON.stringify(cam);
    warClock.rate=1;
    hunter.foCharge=null;hunter.foEvent={at:battleTime,until:battleTime+2.6,target:2,point:[6300,700,-1200]};
    for(let i=0;i<110;i++)stepLens();
    const noPush=Math.hypot(...projectLens(hunter.foEvent.point))>.2;
    actionCamera.visit=actionCamera.aboard=true;
    cinemaStart(actionCamera,{kind:'cockpit',subject:3,partner:null},ships,battleTime);
    ships[0].foCharge={at:battleTime,target:2};
    for(let i=0;i<300;i++)stepLens();
    const aboard=actionCamera.subject===3;
    sel=3;const before=JSON.stringify(cam);
    for(let i=0;i<60;i++)stepLens();
    return {still,noPush,aboard,manual:before===JSON.stringify(cam)};
  })()`);
  assert.ok(result.still&&result.noPush&&result.aboard&&result.manual,JSON.stringify(result));
});

test('a feint changes victims without another cut and stale debris gives way to the departing ship',()=>{
  const b=hunt();
  const r=b.run(`(()=>{
    stepLens();
    const a=actionCamera,index=a.index;
    hunter.foCharge={at:battleTime,target:3};
    for(let i=0;i<90;i++)stepLens();
    const changed=a.index===index&&a.partner===3;
    const edge=Math.max(...cinemaCorners(ships[3],battleTime).flatMap(projectLens).map(Math.abs));
    // Enter action view late during a different attack, just as the ring disperses.
    hunter.foCharge=null;
    hunter.foEvent={at:battleTime-2,until:battleTime+.6,target:2,point:[6300,700,-1200]};
    actionCamera=null;stepLens();
    const close=Math.hypot(...projectLens(hunter.foEvent.point)),late=actionCamera.index;
    for(let i=0;i<165;i++)stepLens();
    const visible=Math.max(...cinemaCorners(hunter,battleTime).flatMap(projectLens).map(Math.abs));
    return {changed,edge,close,visible,same:actionCamera.index===late};
  })()`);
  assert.ok(r.changed&&r.same&&r.edge<.93&&r.close<.02&&r.visible<.93,JSON.stringify(r));
});

test('the final impact has one aftermath even when no new target is available',()=>{
  const b=hunt();
  const result=b.run(`(()=>{
    hunter.foCharge={at:battleTime,target:2};
    for(let i=0;i<120;i++)stepLens();
    const index=actionCamera.index;
    hunter.foCharge=hunter.foFlight=null;
    hunter.foEvent={at:battleTime,until:battleTime+2.6,target:2,point:[6300,700,-1200]};
    for(const v of ships.slice(2)){v.dead=true;v.vao=null;v.deadT=battleTime;}
    for(let i=0;i<170;i++)stepLens();
    return actionCamera.index>index&&!actionCamera.payoff&&Object.values(cam).every(Number.isFinite);
  })()`);
  assert.ok(result);
});

test('an asteroid covering only the middle of the beam costs the camera its angle',()=>{
  const r=hunt().run(`(()=>{
    const a={subject:1,partner:2,exchange:true},live=[hunter,victim];
    const mid=V.lerp(foMuz(hunter,20),[victim.x,victim.y,victim.z],.5);
    const eye=V.add(mid,[0,0,3200]),other=V.add(mid,[0,0,-3200]);
    fieldBodies=[{center:V.lerp(eye,mid,.5),radius:145}];
    const score=p=>cinemaAncientCover(a,{eye:p,focus:mid},live,20,hunter,victim,null);
    return [cinemaObstructed(a,eye,mid,live,20),score(eye),score(other)];
  })()`);
  assert.equal(r[0],false);
  assert.ok(r[1]>r[2]&&r[2]===0,JSON.stringify(r));
});
