const test=require('node:test'), assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
function scene(options={}){
  const b=loadBattle(options);
  b.run(`
    warT0=0;rtH=720;cam.ex=0;cam.ey=0;cam.ez=1200;sphereVis=()=>true;
    const mesh={v:[-600,80,-110, 600,80,-110, -600,80,110, 600,80,110],i:[0,1,2,1,2,3]};
    const cap={id:0,seed:8,arr:true,side:0,vao:true,delay:0,x:100,y:0,z:0,yaw:.34,pitch:.24,roll:.1,
      slen:1200,race:6,hpMax:100,hp:63,spd:40,spdMax:60,vx:43,vy:2,vz:-7,hero:true,
      exL:600,exY:80,exZ:110,hullMesh:mesh,lastImpact:{at:5,local:[200,80,77]}};
    ships=[cap];
    updateHullDamage(cap,5);
    cap.hp=19;cap.lastImpact={at:8,local:[-350,80,4]};
    updateHullDamage(cap,8);
  `);
  return b;
}
test('the short stays at the original hit and the moving wreck inherits the correct age when rewound',()=>{
  const b=scene();
  const r=b.run(`(()=>{
    let state;
    gl.uniform4f=(_, ...args)=>state=args;
    const sample=(t,w)=>deckFailure(cap,t,w)&&state;
    const w={paintLength:1200,t0:9,breach:[3,5,6]};
    return [sample(4),sample(6),sample(8.5),sample(10,w),sample(16,w),sample(6)];
  })()`);
  assert.equal(r[0],false); assert.equal(r[4],false);
  assert.deepEqual([...r[1]],[1/6,1,0,0]);assert.deepEqual(r[1],r[5]);
  assert.deepEqual([...r[2]],[1/6,3.5,.5,0]);
  assert.deepEqual([...r[3]],[1/6,4,2,1.0001]);
});
test('cold vents give way to fire, follow the moving skin and respect phone and motion limits',()=>{
  const b=scene({coarse:true});
  const r=b.run(`(()=>{
    Math.random=debrisRandom=combatRandom=()=>{throw Error('render consumed randomness')};
    const outlet=cap.deckLeaks.find(c=>c.hot);
    cap.roll=.88;cap.x+=29;
    const time=outlet.at+.5*outlet.duration;
    const sample=t=>{collectBlasts([],t,[]);return blastSources.filter(b=>b.seed===outlet.seed);};
    const before=sample(4).length;
    const first=sample(outlet.at+.24*outlet.duration)[0].tint===vapourTint;
    const mid=sample(time);
    const attached=mid.length===2&&mid.every(b=>V.len(V.sub(b.position,gunWorld(cap,outlet.p,time)))<1e-6);
    const last=sample(outlet.at+.8*outlet.duration)[0].tint===combustionTint;
    ships=Array(40).fill(cap);sample(time);const count=blastSources.length;
    cap.cloaked=true;sample(time);
    return {first,attached,last,count,before,hidden:blastSources.length};
  })()`);
  assert.deepEqual({...r},{first:true,attached:true,last:true,count:6,before:0,hidden:0});
  assert.equal(scene({reducedMotion:true}).run('collectBlasts([],9,[]);blastSources.length'),0);
});
test('early evacuation inherits ship motion and leaves only the remaining berths on the wreck',()=>{
  const b=scene();
  const r=b.run(`(()=>{
    const start=gunWorld(cap,cap.boats.origin,8.4);
    launchBoat(cap,8.1,true);const early=pods.length;
    launchBoat(cap,8.4,true);launchBoat(cap,9.2,true);
    const sections=[0,1,2,3].map(j=>({v:mesh.v,rad:50,paintOffset:[j,0,0]}));
    musterBoats(cap,sections,10);
    return {early,count:pods.length,carry:pods[0].boat.carry,delta:V.len(V.sub(start,pods[0].boat.start)),
      after:sections.reduce((n,w)=>n+(w.boats?.count||0),0),done:cap.boats===null};
  })()`);
  assert.deepEqual({...r,carry:[...r.carry]},{early:0,count:2,carry:[43,2,-7],delta:0,after:3,done:true});
});
