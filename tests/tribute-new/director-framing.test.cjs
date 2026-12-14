const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');

function pair(width, height) {
  const b = loadBattle({width, height});
  b.run(`
    warT0=0; watchMode='action'; sel=pilotId=actionCamera=null;
    ships.length=0;
    ships.push(
      {id:0,side:0,race:0,arr:true,vao:{},x:-400,y:-90,z:0,yaw:0,slen:7,
       meta:{length:7,beam:4.5,height:2.6},exL:8,exY:5,exZ:5},
      {id:1,side:1,race:1,arr:true,vao:{},x:0,y:0,z:45,yaw:Math.PI,slen:320}
    );
    function screenBounds(){
      const [f,r,u]=camBasis(),eye=[cam.ex,cam.ey,cam.ez];
      const project=p=>{
        const d=V.sub(p,eye),z=V.dot(d,f)*Math.tan(.44);
        if(!(z>0))throw Error('subject behind lens');
        return [V.dot(d,r)*cvs.height/(z*cvs.width),V.dot(d,u)/z];
      };
      const corners=cinemaCorners(ships[0],battleTime).map(project);
      const span=i=>{
        const v=corners.map(p=>p[i]);
        return (Math.max(...v)-Math.min(...v))*.5;
      };
      const [x,y]=project(cinemaPosition(ships[0],battleTime));
      const [px,py]=project(cinemaPosition(ships[1],battleTime));
      return {width:span(0),height:span(1),separation:Math.hypot(px-x,py-y),
              edge:Math.max(...corners.flat().map(Math.abs),Math.abs(px),Math.abs(py))};
    }
  `);
  return b;
}

test('a small craft keeps its rendered dimensions independent of collision padding', () => {
  const b=pair(390,844);
  const bounds=b.run(`(()=>{
    const s=ships[0],points=cinemaCorners(s,20);
    return [0,1,2].map(i=>{
      const v=points.map(p=>p[i]);
      return Math.max(...v)-Math.min(...v);
    });
  })()`);
  for(const [i,expected] of [7,2.6,4.5].entries())assert.ok(Math.abs(bounds[i]-expected)<1e-6);
});

test('a fighter crossing a capital ship stays legible with the opponent in frame', () => {
  for(const [w,h] of [[390,844],[1280,720]]){
    const frames=pair(w,h).run(`(()=>{
      battleTime=20;updateActionCamera(20,0);
      cinemaStart(actionCamera,{kind:'duel',subject:0,partner:1},ships,20);
      const frames=[],[s,t]=ships;
      for(let i=0;i<240;i++){
        battleTime+=1/60;s.x+=.42;s.z+=.25;s.yaw+=.0018;
        s.lastFire=t.lastFire=battleTime;updateActionCamera(battleTime,1/60);
        frames.push(screenBounds());
      }
      return frames;
    })()`);
    for(const frame of frames)assert.ok(frame.width>.36&&frame.edge<.95&&frame.separation>.45,
      JSON.stringify({w,h,frame}));
  }
});

test('the opening shows a long flagship in depth with the other fleet ahead', () => {
  for(const [w,h] of [[390,844],[1280,720]]){
    const frames=pair(w,h).run(`(()=>{
      Object.assign(ships[0],{meta:null,exL:500,exY:60,exZ:120,slen:1000,x:-700,y:5});
      Object.assign(ships[1],{x:350,z:0});
      const frames=[];
      for(let i=0;i<108;i++){
        battleTime=4+i/60;updateActionCamera(battleTime,1/60);
        frames.push(screenBounds());
      }
      return frames;
    })()`);
    for(const frame of frames)assert.ok(frame.width>.4&&frame.height>.26&&frame.edge<.95&&frame.separation>.46,
      JSON.stringify({w,h,frame}));
  }
});
