const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('braking, reverse drift and sideslip leave a short rear-facing burn, never a forward streak',()=>{
  const b=loadBattle();
  const runs=b.run(`(()=>{
    const s={id:1,vao:true,arr:true,slen:20,race:6,exhaust:[[-9,0,0,1]],x:0,y:0,z:0,yaw:0,v:120};
    ships=[s];sphereVis=()=>true;cam.ez=60;cam.ey=15;rtH=844;
    let size=0;gl.drawArrays=(_,first,n)=>{size=n*8;};
    return [[120,0],[-120,0],[0,120],[80,55],[0,0]].map(([vx,vz])=>{
      s.trail=null;
      for(let i=0;i<12;i++){
        simFrame=i*TRAIL.every;s.x=vx*i/10;s.z=vz*i/10;
        s.engineBurn=i<10?1:0;stepTrails(i/10);
      }
      s.x+=vx/60;s.z+=vz/60;size=0;drawTrails(1.1+1/60,[]);
      const path=[];
      for(let i=0;i<size;i+=16)path.push({
        aft:s.x-9-(trailVertices[i]+trailVertices[i+8])/2,
        side:(trailVertices[i+2]+trailVertices[i+10])/2-s.z,power:trailVertices[i+7]
      });
      return path;
    });
  })()`);
  for(const path of runs){
    assert.ok(path.length>=2);
    assert.ok(Math.abs(path[0].aft)<1e-4 && Math.abs(path[0].side)<1e-4 && path[0].power>0);
    assert.ok(Math.abs(path[1].side)<1e-4);
    for(let i=1;i<path.length;i++){
      assert.ok(path[i].aft>path[i-1].aft);
      assert.ok(path[i].power<=path[i-1].power);
    }
    assert.equal(path.at(-1).power,0);
  }
  assert.ok(runs[0].at(-1).aft>100);
  assert.ok(runs[3].at(-1).side<-25);
  for(const i of [1,2,4])assert.ok(runs[i].at(-1).aft<10);
});

test('jump light follows the moving, pitching engine and vanishes with the hull',()=>{
  const b=loadBattle();
  const result=b.run(`(()=>{
    const s={id:0,hero:true,vao:true,arr:true,slen:20,race:6,exhaust:[[-9,2,-4,1]],x:0,y:0,z:0,yaw:0,v:400,delay:0};
    ships=[s];warT0=0;cam.ez=100;rtH=844;sphereVis=()=>true;
    let draws=0,err=0;gl.drawArrays=()=>draws++;
    arrivalEffect(s,0);
    for(const t of [.05,.1,.25,.4]){
      s.x=t*s.v;s.yaw=t;s.pitch=t*.4;s.roll=t;
      drawTrails(t,[]);
      const gun=gunWorld(s,s.exhaust[0],t),center=cinemaPosition(s,t);
      for(let i=0;i<3;i++){
        const head=(trailVertices[16+i]+trailVertices[24+i])*.5;
        err=Math.max(err,Math.abs(head-gun[i]-center[i]+[s.x,s.y,s.z][i]));
      }
    }
    s.dead=true;drawTrails(.41,[]);
    return {draws,err};
  })()`);
  assert.equal(result.draws,4);
  assert.ok(result.err<1e-4,JSON.stringify(result));
});
