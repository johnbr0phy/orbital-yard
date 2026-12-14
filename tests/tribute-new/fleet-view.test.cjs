const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function battle(width=390,height=844,reducedMotion=false){
  const b=loadBattle({width,height,reducedMotion});
  b.run(`
    warT0=0;battleTime=0;watchMode='action';
    for(let side=0;side<2;side++)for(let i=0;i<60;i++){
      const dir=side?-1:1;
      ships.push({id:ships.length,side,race:side+5,vao:{},arr:true,delay:i*.02,grace:true,slen:i%12?25:180,
        hp:10,hpMax:10,yaw:side?Math.PI:0,v:60,x:dir*(-1350+(i%10)*74),y:((i/10|0)-3)*85,z:(i%7-3)*105});
    }
    function sample(){
      const [f,r,u]=camBasis(),eye=[cam.ex,cam.ey,cam.ez];
      const seen=[];
      for(const s of ships){
        const d=V.sub(cinemaPosition(s,battleTime),eye),h=V.dot(f,d)*Math.tan(.44);
        if(h>0&&Math.abs(V.dot(r,d))<h*cvs.width/cvs.height&&Math.abs(V.dot(u,d))<h)seen.push(s.id);
      }
      return seen;
    }
    function advance(n){
      for(let i=0;i<n;i++){
        battleTime+=1/30;
        updateActionCamera(battleTime,1/30);
      }
    }
    advance(1);for(const s of ships)s.grace=false;
    const a=actionCamera;
    function engage(){
      for(let i=0;i<60;i++){
        ships[i].lastFire=ships[i+60].lastFire=battleTime;
        beams.push({from:i,target:i+60,t0:battleTime,life:45,coherent:true});
      }
    }
  `);
  return b;
}

for(const [width,height] of [[390,844],[1280,720]])test('both fleets establish scale and a ship from the same view carries the next cut at '+width+'px',()=>{
  const b=battle(width,height);
  assert.ok(b.run("a.kind==='arrival'&&!a.members.length&&a.lastWide===0"));
  b.run('for(let i=0;i<160&&!a.panorama;i++)advance(1);engage()');
  assert.ok(b.run('a.panorama&&a.lastWide>3&&a.lastWide<5.3'));
  const inView=Array.from(b.run('sample()'));
  for(const side of [0,1])assert.ok(inView.filter(i=>(i<60?0:1)===side).length>=25);
  b.run('const lastView=a.lastWide;advance(Math.ceil(a.duration*30)+1)');
  assert.ok(b.run("a.kind==='chase'&&!a.panorama&&ships[a.partner]?.side!==ships[a.subject].side"));
  assert.ok(inView.includes(b.run('a.subject')));
  assert.ok(b.run('sample().includes(a.subject)'));
  b.run('advance(470)');
  assert.ok(b.run('a.lastWide>lastView+14'));
});

test('a lone gate and a remote straggler cannot set the scope of a wide shot',()=>{
  const b=battle();
  assert.ok(b.run(`(()=>{
    for(const s of ships)if(s.side===1)s.grace=true;
    const empty=cinemaFleetPlan(a,ships,4);
    for(const s of ships)s.grace=false;
    ships[1].z=85000;
    const plan=cinemaFleetPlan(a,ships,4)?.panorama;
    return !empty&&plan&&plan.distance<7000&&Math.abs(plan.centre[2])<100;
  })()`));
});

test('a fleet reveal is observational, yields to explicit views and respects reduced motion',()=>{
  const b=battle(390,844,true);
  assert.ok(b.run(`(()=>{
    const before=JSON.stringify(ships),plan=cinemaFleetPlan(a,ships,4).panorama;
    if(JSON.stringify(ships)!==before||JSON.stringify(cinemaFleetLayout(plan,4,0))!==JSON.stringify(cinemaFleetLayout(plan,4,1)))return false;
    a.clock=10;
    for(const key of ['visit','aboard','run','threat','payoff','battleShot']){
      a[key]=true;
      if(cinemaFleetView(a,10))return false;
      a[key]=null;
    }
    sel=0;if(cinemaFleetView(a,10))return false;sel=null;
    pilotId=0;if(cinemaFleetView(a,10))return false;pilotId=null;
    watchMode='free';if(cinemaFleetView(a,10))return false;
    watchMode='action';return !!cinemaFleetView(a,10);
  })()`));
});

test('the director prefers a pursuit into the fleet over a pass about to reverse',()=>{
  const b=battle();
  const scores=b.run(`(()=>{
    const s={x:0,y:0,z:0,vx:130,vy:0,vz:0,arr:true};
    const at={x:280,y:0,z:0,vx:120,vy:0,vz:0,arr:true};
    const cross={...at,vx:-150};
    const behind={...at,x:-280,vx:-50};
    const line=ships.slice(60);
    return [at,cross,behind].map(t=>cinemaBackdrop(s,t,line));
  })()`);
  assert.ok(scores[0]>scores[1]&&scores[1]>scores[2],JSON.stringify(scores));
});
