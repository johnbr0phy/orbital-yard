const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');
const strike = require('../../assets/tribute/orbital-strike.js');

function battle() {
  const b = loadBattle({width:1280,height:720});
  b.context.OrbitalStrike = strike;
  b.start(5,6,42,8);
  b.run('lastT=1; shakeView=()=>{};');
  return b;
}

// Project the position submitted for this hull. During jump-in the shader
// receives an extra slide that the simulation coordinates do not include.
function screenMotion(b, subject, frames, maxChange) {
  const x = b.run(`(()=>{
    const samples=[];
    let position,screenX;
    gl.uniform3f=(loc,x,y,z)=>{if(loc===SU.pos)position=[x,y,z];};
    gl.bindVertexArray=vao=>{
      if(!position||!vao||vao!==(${subject}).vao)return;
      const [f,r]=camBasis(),d=V.sub(position,[cam.ex,cam.ey,cam.ez]);
      screenX=cvs.height*V.dot(d,r)/(2*Math.tan(.44)*V.dot(d,f));
    };
    for(let i=1;i<=${frames};i++){
      position=screenX=null;
      frame(1000+i*1000/60);
      samples.push(screenX);
    }
    return samples.slice(-16);
  })()`);
  assert.ok(x.every(Number.isFinite),'subject rendered on every sampled frame');
  const dx = x.slice(1).map((v,i)=>v-x[i]);
  assert.ok(Math.abs(x.at(-1)-x[0])>1,'subject moved on screen');
  assert.ok(dx.slice(1).every((v,i)=>Math.abs(v-dx[i])<maxChange),`uneven pixel steps ${dx}`);
}

test('the opening jump moves smoothly between simulation ticks at 60 Hz',()=>{
  screenMotion(battle(),'ships[actionCamera.subject]',120,.5);
});

test('the orbital camera tracks the rendered target during the charge at 60 Hz',()=>{
  const b = battle();
  b.run(`battleTime=warT0+surfaceBattery.next;
    for(const s of ships){s.arr=true;s.grace=false;s.delay=-1;}`);
  b.step(1/30);
  screenMotion(b,'ships[surfaceBattery.current.items[0].id]',60,.1);
});

for(const mode of ['chase','orbit'])test(`selected ${mode} follows constant speed on every 60 Hz frame`,()=>{
  const b = battle();
  const eye = b.run(`(()=>{
    battleTime=warT0+8;
    const s=ships.find(s=>s.slen<20),trace=[];
    s.arr=true;s.yaw=0;sel=s.id;watchMode='follow';
    orb=chaseCamInit(s);orb.chase=${mode==='chase'};
    Object.assign(cam,{ex:s.x-orb.dist,ey:s.y+orb.h,ez:s.z});
    simStep=(_,dt)=>{s.x+=120*dt;};
    for(let i=1;i<=120;i++){
      frame(1000+i*1000/60);
      trace.push(cam.ex);
    }
    return trace.slice(-16);
  })()`);
  // Once the spring has settled, 120 m/s should advance 2 m every frame.
  assert.ok(eye.slice(1).every((x,i)=>Math.abs(x-eye[i]-2)<.01),`camera X ${eye}`);
});
