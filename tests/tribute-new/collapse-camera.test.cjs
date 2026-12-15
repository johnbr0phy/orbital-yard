const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function loss(width,height,manual=false,clearance=330){
  const b=loadBattle({modules:true,width,height});b.start(24,1,77,14);
  b.run(`endIntro();battleTime=10;warT0=0;intro=null;watchMode='action';fieldBodies=[];worldBodies=[];sel=pilotId=null;
    for(const s of ships)Object.assign(s,{arr:true,grace:false,delay:0,x:20000+3000*s.id,y:0,z:0});
    var cap=ships.find(s=>s.slen>400&&s.fragReady&&s.fragData?.[0].section),
        near=ships.find(s=>s.slen<60&&!s.hulls&&!s.convoy),
        attacker=ships.find(s=>s.side!==cap.side&&s!==near);
    Object.assign(cap,{x:0,y:0,z:0,yaw:0,bodyQ:null,roll:0,pitch:0,vx:52,vy:7,vz:-19});
    Object.assign(near,{x:0,y:0,z:${clearance},yaw:Math.PI/2,bodyQ:null,v:178,vx:0,vy:0,vz:178});
    updateActionCamera(10,0);cinemaStart(actionCamera,{kind:'chase',subject:near.id,partner:cap.id},ships.filter(cinemaReady),10);
    if(${manual})sel=near.id;
    cap.lastImpact={at:10,local:[cap.exL,0,0]};
    wound(cap,cap.hpMax*100,attacker,10);
    var advanceLoss=n=>{for(let i=0;i<n;i++){
      battleTime+=1/30;near.z+=178/30;
      stepBattleWrecks(battleTime,1/30);updateActionCamera(battleTime,1/30);
    }};
    var inFrame=p=>{
      const [f,r,u]=camBasis(),d=V.sub(p,[cam.ex,cam.ey,cam.ez]),z=V.dot(d,f);
      return z>0&&Math.abs(V.dot(d,u)/z)<Math.tan(.44)&&Math.abs(V.dot(d,r)/z)<Math.tan(.44)*cvs.width/cvs.height;
    };`);
  return b;
}

for(const [w,h] of [[390,844],[1440,900]])test('the lens pulls back to the moving sections and catches the escaping fighter at '+w+'px',()=>{
  const b=loss(w,h);
  b.run('advanceLoss(3)');
  assert.equal(b.run('actionCamera.collapseShot?.stage'),'break');
  const cut=b.run('actionCamera.index'),start=b.run('actionCamera.collapseShot.range');
  b.run('advanceLoss(90)');
  assert.equal(b.run('actionCamera.index'),cut);
  assert.ok(b.run('actionCamera.collapseShot.range')>start*1.25);
  assert.ok(b.run('actionCamera.collapseShot.sections.every(w=>inFrame([w.x,w.y,w.z]))'));
  b.run('advanceLoss(34)');
  assert.equal(b.run('actionCamera.collapseShot?.stage'),'escape');
  assert.ok(b.run('actionCamera.subject===near.id&&cinemaCorners(near,battleTime).every(inFrame)'));
  b.run('advanceLoss(91)');
  assert.ok(b.run('!actionCamera.collapseShot&&Object.values(cam).every(Number.isFinite)'));
});
test('a manual lock is respected and a lost pilot is never filmed escaping',()=>{
  assert.ok(loss(390,844,true).run('!actionCamera.loss&&sel===near.id'));
  const b=loss(390,844);b.run('advanceLoss(58);near.dead=true;advanceLoss(67)');
  assert.ok(b.run('!actionCamera.collapseShot&&actionCamera.subject!==near.id'));
});

test('a low chase holds through the flash, leaves room for the last flare and returns to that pilot',()=>{
  const b=loss(390,844,false,515);
  b.run(`actionCamera.battleShot={ride:true,kind:'strafe',look:[0,0,1],outAt:0};
    advanceLoss(9)`);
  assert.ok(b.run('actionCamera.subject===near.id&&actionCamera.loss?.following'));
  b.run('advanceLoss(90)');
  assert.equal(b.run('actionCamera.collapseShot?.stage'),'break');
  b.run('advanceLoss(9)');
  assert.ok(b.run("actionCamera.collapseShot?.stage==='escape'&&actionCamera.subject===near.id"));
});
