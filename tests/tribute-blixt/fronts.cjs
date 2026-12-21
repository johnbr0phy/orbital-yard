// Test the orbital combat independently of the GPU and main fleet simulation.
const assert=require("node:assert/strict");
global.window=global;
const U=window.ArmadaUniverse=require("../../armada-universe-new.js");
require("../../tribute-surface.js");
require("../../tribute-fronts.js");
const {add,sub,norm,len,dot,mul,cross}=U.v;
const finite=v=>v.length===3&&v.every(Number.isFinite);
let hulls=0,lights=0;
window.TributePatrol={create:()=>({begin(){},draw(){},
  add(side,type,p,f,u,r,size){
    hulls++;
    assert.ok([p,f,u,r].every(finite)&&size>0);
    assert.ok(Math.abs(dot(f,r))<1e-6&&dot(cross(r,f),u)>.999);
  }
})};
const batch={add(p,a,b,c,color,alpha){
  lights++;
  assert.ok([p,a,b,c,color].every(finite)&&alpha>=0&&alpha<=1);
}};
const fronts=TributeFronts.create({drawingBufferHeight:720});
const systems=U.galaxy().systems;
function view(system,seed){
  const center=sub(system.planet,U.battleOrigin(system.i,seed));
  return {system,center,seed,eye:[0,0,0],forward:[0,0,-1],warTime:0,quality:"high",
    vp:[1.2,0,0,0,0,2.1,0,0,0,0,-1,-1,0,0,-1,0]};
}
function aim(v,q) {
  const {pos,across,up,span}=q;
  v.eye=add(pos,add(mul(across,3350*span),mul(up,880*span)));
  const f=v.forward=norm(sub(pos,v.eye)),r=norm(cross(f,up)),u=cross(r,f);
  for(let i=0;i<3;i++){v.vp[4*i]=r[i]*1.2;v.vp[4*i+1]=u[i]*2.1;}
}
for(const system of systems){
  const v=view(system,12);
  fronts.reset();
  fronts.draw(batch,v);
  const list=fronts.sectors;
  assert.ok(list.length>=20);
  assert.ok(list.some(q=>q.up[1]<-.8));
  for(const q of list){
    assert.ok(len(sub(q.pos,v.center))-v.system.R>3000*q.span);
    assert.ok(q.ships.length>=28);
    assert.ok(q.ships.some(s=>s.side===1)&&q.ships.some(s=>s.side===0));
  }
}
function play(step){
  const v=view(systems[6],12);
  fronts.reset();fronts.draw(batch,v);
  const sectors=fronts.sectors;
  for(let i=1;i<=20*step;i++){
    v.warTime=i/step;
    aim(v,sectors[i%sectors.length]);
    fronts.draw(batch,v);
    assert.ok(fronts.drawn>=6);
  }
  const outcomes=()=>sectors.map(q=>[...q.losses,q.bursts.length,...q.ships.map(s=>s.hp)]);
  const before=outcomes();
  fronts.draw(batch,v);
  assert.deepEqual(before,outcomes(),"A paused view should not advance the battle");
  const losses=sectors.reduce((n,q)=>n+q.losses[0]+q.losses[1],0);
  console.log({world:v.system.name,sectors:sectors.length,craft:sectors.reduce((n,q)=>n+q.ships.length,0),losses});
  assert.ok(losses>0&&sectors.every(q=>q.bursts.length>0));
  return before;
}
assert.deepEqual(play(2),play(9),"Battle results should be independent of the camera and frame rate");
assert.ok(hulls&&lights);
console.log("Orbital fronts passed on all "+systems.length+" worlds");
