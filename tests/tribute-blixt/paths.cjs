// Run with node tests/tribute-blixt/paths.cjs. No browser or WebGL required.
const assert = require("node:assert/strict");
const U = require("../../armada-universe-new.js");
const systems = require("../../armada-systems-new.js");
global.window = {ArmadaUniverse: U};
require("../../tribute-surface.js");
require("../../tribute-flight.js");
const {TributeSurface: surface, TributeFlight: flight} = window;
const {add, sub, mul, norm, len, dot, cross} = U.v;
const galaxy = U.galaxy().systems;
const distance = (a, b) => len(sub(a, b));
const forward = cam => [
  Math.cos(cam.yaw)*Math.cos(cam.pitch), Math.sin(cam.pitch),
  Math.sin(cam.yaw)*Math.cos(cam.pitch)
];

function scene(system, site, seed, ships = [], aspect = 16/9) {
  const origin = U.battleOrigin(site,seed);
  const center = sub(system.planet,origin);
  const field = U.engineSystem(site,36000,systems.battlefield,origin).field;
  const obstacles = [...field.rocks,field.moon].filter(Boolean)
    .map(o => ({center:o.p,radius:o.r}));
  const cam = {ex:0,ey:0,ez:0,pitch:-.2,yaw:1.5};
  const eye = () => [cam.ex,cam.ey,cam.ez];
  const cosmos = {site,near:system,debug:()=>({origin})};
  let completed = 0;
  const route = flight.create({
    cam, cosmos, ships:()=>ships, obstacles:()=>obstacles, aspect:()=>aspect,
    axes:s=>s.axes,
    free(){},done(){completed++;}
  });
  const landing = add(center,mul(surface.landing(system),system.R+180));

  function trip(kind) {
    const before = eye(), count = completed;
    assert.ok(route.start(kind));
    assert.equal(route.kind,kind);
    if(kind==="descend" || distance(before,landing)<1) {
      assert.ok(distance(eye(),before)<.001,system.name+" discontinuous departure");
    }
    let previous=forward(cam);
    const frames = route.duration*24;
    for(let frame=0;frame<=frames && route.active;frame++) {
      assert.ok(route.update(1/24));
      const p=eye(), local=sub(p,center), alt=len(local)-system.R;
      assert.ok(Number.isFinite(alt+route.speed+cam.yaw+cam.pitch));
      assert.ok(dot(previous,forward(cam))>.99,system.name+" camera cut");
      previous=forward(cam);
      if(alt<2200)assert.ok(alt>surface.height(system,norm(local))+45,system.name+" terrain");
      for(const body of obstacles) {
        assert.ok(distance(p,body.center)>body.radius+40,system.name+" asteroid or moon");
      }
      const ship=route.escort;
      if(ship) {
        assert.ok(Math.abs(len(ship.forward)-1)<1e-8);
        assert.ok(distance(cross(ship.forward,ship.up),ship.right)<1e-8);
      }
    }
    assert.equal(route.active,false);
    assert.equal(route.escort,null);
    assert.equal(completed,count+1);
    if(kind==="descend")assert.ok(distance(eye(),landing)<.001,system.name+" coast");
    if(kind==="launch" && system.i!==site) {
      assert.ok(Math.abs(distance(eye(),center)/system.R-2.8)<1e-8);
      assert.ok(dot(norm(sub(center,eye())),forward(cam))>.999999,system.name+" view");
    }
  }
  return {cam,center,eye,route,trip};
}

const random = U.random(0xc0ffee);
for(const s of galaxy) {
  // Include low and high orbits, and a second descent while already hovering.
  for(const seed of [1,12]) {
    const ship={vao:{},x:4000,y:60,z:-2000,slen:1000};
    const {trip}=scene(s,s.i,seed,[ship]);
    trip("launch");
    trip("descend");
    trip("descend");
  }
  // The active battle keeps its original coordinates on a remote trip.
  const {trip,cam,center,eye,route}=scene(s,(s.i+1)%galaxy.length,12);
  trip("launch");
  trip("descend");
  trip("launch");
  const n=norm([random()-.5,random()-.5,random()-.5]);
  [cam.ex,cam.ey,cam.ez]=add(center,mul(n,2.85*s.R));
  cam.yaw=Math.atan2(-n[2],-n[0]);cam.pitch=-Math.asin(n[1]);
  trip("descend");
  route.start("launch");
  route.update(.1);
  const before=eye();
  route.cancel();
  assert.equal(route.update(.1),false);
  assert.deepEqual(eye(),before);
  assert.equal(route.escort,null);
}

// Reproduce the line through a large asteroid on the Yavin approach.
const yavin=galaxy[6];
const [x,y,z]=add([397,-405,1819],mul(yavin.sunDir,1700));
scene(yavin,6,12,[{vao:{},x,y,z,slen:1700/1.85}]).trip("launch");

// A wide flagship crosses the flight path on the way to two interleaved
// formations. The approach must keep both sides on screen after passing it.
const carrier = {
  vao:{}, side:0, x:-12100, y:-5100, z:-855, slen:20168,
  exL:10084, exY:1333, exZ:2762, axes:[[1,0,0],[0,1,0],[0,0,1]]
};
const formation = Array.from({length:420},(_,id)=>({
  vao:{}, side:id%2, slen:36, x:random()*2300-1250,
  y:random()*3100-1550, z:random()*6400-3200
}));
for(const aspect of [390/844,16/9]) {
  const {route,cam,eye}=scene(yavin,6,12,[carrier,...formation],aspect);
  route.start("launch");
  assert.equal(route.duration,21);
  route.seek(6/route.duration);
  assert.equal(route.escortProgress,6/17);
  assert.ok(route.escort);
  for(let k=10*30;k<=21*30;k++) {
    route.seek(k/30/route.duration);
    const offset=sub(eye(),[carrier.x,carrier.y,carrier.z]);
    const ext=[carrier.exL,carrier.exY,carrier.exZ];
    const gap=carrier.axes.map((v,i)=>Math.max(0,Math.abs(dot(offset,v))-ext[i]));
    assert.ok(len(gap)>100,"camera intersects flagship");
    if(k<16*30 || k%15)continue;
    assert.equal(route.escort,null);
    const f=forward(cam),r=norm(cross(f,[0,1,0])),up=cross(r,f);
    assert.ok(dot(f,yavin.sunDir)<.78,"sun behind the engagement");
    const counts=[0,0],cells=new Set();
    for(const s of formation) {
      const v=sub([s.x,s.y,s.z],eye()),z=dot(v,f);
      const x=dot(v,r)/(z*Math.tan(.44)*aspect),y=dot(v,up)/(z*Math.tan(.44));
      if(z<=0 || Math.abs(x)>1 || Math.abs(y)>1)continue;
      counts[s.side]++;
      cells.add(Math.floor((1+x)*4)+8*Math.floor((1+y)*2.5));
    }
    assert.ok(Math.min(...counts)>80,"lost one side of the battle");
    assert.ok(cells.size>=15,"battle occupies too little screen space");
  }
}
for(const s of galaxy)scene(s,s.i,12,formation).trip("launch");

// A manual launch from the far hemisphere must go around the planet.
{
  const {cam,center,eye,route}=scene(yavin,6,12,formation);
  [cam.ex,cam.ey,cam.ez]=add(center,mul(norm([.3,-1,.3]),yavin.R+2000));
  route.start("launch");
  for(let i=0;i<=210;i++) {
    route.seek(i/210);
    assert.ok(distance(eye(),center)>yavin.R+1000,"flight cut through the planet");
  }
}

// Project the whole 15 x 3 x 13 m escort box during the chase. Its deliberate
// entrance and exit are omitted. Local-up rotation matches ArmadaCosmos.
for(const aspect of [.32,.46,.62,.82,1,16/9]) {
  const {route,cam,center,eye}=scene(yavin,6,12,[],aspect);
  route.start("launch");
  for(let k=0;k<=74;k++) {
    route.seek(k/100);
    const n=norm(sub(eye(),center)), axis=norm(cross([0,1,0],n));
    const angle=Math.max(0,Math.acos(n[1])-.02), c=Math.cos(angle);
    const rotate=v=>add(add(mul(v,c),mul(cross(axis,v),Math.sin(angle))),
      mul(axis,dot(axis,v)*(1-c)));
    const f=rotate(forward(cam)), r=rotate([-Math.sin(cam.yaw),0,Math.cos(cam.yaw)]);
    const ship=route.escort;
    for(const a of [-7.5,7.5])for(const b of [-1.5,1.5])for(const d of [-6.5,6.5]) {
      const corner=add(mul(ship.forward,a),add(mul(ship.up,b),mul(ship.right,d)));
      const v=add(sub(ship.position,eye()),corner);
      assert.ok(Math.abs(dot(v,r))<dot(v,f)*Math.tan(.44)*aspect,"wing cropped at "+aspect);
    }
  }
}
console.log("Passed launch, descent, remote orbit, clearance and framing checks across "+galaxy.length+" worlds.");
