const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function pass(width,height,reducedMotion=false){
  const b=loadBattle({width,height,reducedMotion});
  b.run(`
    watchMode='action';warT0=0;battleTime=12;
    const pilot={id:0,side:0,arr:true,vao:{},x:0,y:0,z:0,slen:18,yaw:0,v:110,
      lastFire:12,race:6,ai:{target:1},meta:{length:18,height:5,beam:14},hp:3,hpMax:3};
    const target={...pilot,id:1,side:1,x:1000,y:5,z:12,slen:350,hulls:6,ai:{target:0},
      meta:{length:350,height:90,beam:124}};
    ships.push(pilot,target);
    updateActionCamera(12,0);const a=actionCamera;
    cinemaStart(a,{kind:'chase',subject:0,partner:1},ships,12);
    a.started=a.clock-2;a.battleJoined=true;
    function nextFrame(dt=1/30){
      pilot.x+=dt*110;target.x+=dt*110;pilot.lastFire=battleTime+=dt;
      updateActionCamera(battleTime,dt);
    }
    const cameraPoint=()=>[cam.ex,cam.ey,cam.ez];
    nextFrame();
  `);
  return b;
}

for(const [w,h,hz] of [[390,844,30],[1280,720,60]])test('continuous pilot, shoulder, bank-independent chase and wide reveal at '+w+'px',()=>{
  const b=pass(w,h);
  const result=b.run(`(()=>{
    const views=new Set(),ranges=[];
    let maxX=0,maxY=0,headingChange=0;
    for(let i=0;i<7.2*${hz};i++){
      pilot.roll=Math.sin(battleTime*3)*1.2;
      nextFrame(1/${hz});
      if(a.subject!==0||a.partner!==1)throw Error('lost flight');
      const view=a.battleShot?.view;
      views.add(view);
      const [forward,right,up]=camBasis(),eye=cameraPoint();
      if(!eye.every(Number.isFinite))throw Error('invalid camera');
      if(view==='eyes'||view==='shoulder'){
        if(eye[0]<=pilot.x+9)throw Error('lens inside nose');
        continue;
      }
      const d=V.sub(cinemaPosition(pilot,battleTime),eye);
      if(view==='fixed'){
        ranges.push(V.len(d));
        headingChange=Math.max(headingChange,Math.abs(cam.pitch-ranges.pitch||0));
        ranges.pitch=cam.pitch;
      }
      for(const corner of cinemaCorners(pilot,battleTime)){
        const ray=V.sub(corner,eye),z=V.dot(ray,forward)*Math.tan(.44);
        maxX=Math.max(maxX,Math.abs(V.dot(ray,right)/z)*cvs.height/cvs.width);
        maxY=Math.max(maxY,Math.abs(V.dot(ray,up)/z));
      }
    }
    return {views:[...views],maxX,maxY,headingChange,duration:ranges.length/${hz},
      zoom:Math.max(...ranges)/Math.min(...ranges),wide:V.len(V.sub(cinemaPosition(pilot,battleTime),cameraPoint()))/ranges[0]};
  })()`);
  assert.deepEqual(Array.from(result.views),['eyes','shoulder','fixed','wide']);
  assert.ok(result.maxX<.94&&result.maxY<.88,JSON.stringify(result));
  assert.ok(result.duration>=2.5&&result.zoom<1.001&&result.headingChange<.001,JSON.stringify(result));
  assert.ok(result.wide>3);
});
test('a lost pilot releases the camera and reduced motion skips rides',()=>{
  const b=pass(390,844);
  assert.ok(b.run("a.battleShot.view==='eyes'"));
  b.run('pilot.dead=true;pilot.vao=null;pilot.deadT=battleTime;nextFrame()');
  assert.ok(b.run("!a.battleShot"));
  assert.ok(pass(390,844,true).run('!a.battleShot'));
});

test('the chase eases aside for a small crossing escort and centres again once clear',()=>{
  const b=pass(390,844);
  const r=b.run(`(()=>{
    const shot={},s=pilot;
    const escort={...s,id:2,slen:28,exL:14,exY:6,exZ:8,x:-32,y:5,z:33,vx:110,vz:-105};
    ships.push(escort);
    const eye=frame=>cinemaChaseArm(shot,s,[0,0,0],[1,0,0],[0,0,1],[0,1,0],56,9,frame/60,12+frame/60,1/60);
    let lift,miss=true;
    for(let i=0;i<120;i++){
      escort.z=33-105*i/60;
      const lens=eye(i);
      if(i===18)lift=lens[1]-9;
      if(i>12&&i<24)miss&&=weaponSegmentHit([0,0,0],lens,escort,battleTime)===null;
    }
    return {lift,miss,rest:V.len(V.sub(eye(121),[-56,9,0]))};
  })()`);
  assert.ok(r.lift>10&&r.miss&&r.rest<.5,JSON.stringify(r));
});
