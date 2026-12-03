const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function renderer(runtime={}){
  const source=fs.readFileSync(path.join(__dirname,'../../armada-three-effects.js'),'utf8').replace('export function createEffects','function createEffects');
  const context=vm.createContext({});vm.runInContext(source,context);
  class Attribute {constructor(array,itemSize){Object.assign(this,{array,itemSize});}setUsage(){return this;}clearUpdateRanges(){}addUpdateRange(){}}
  class Geometry {constructor(){this.attributes={};}setAttribute(k,v){this.attributes[k]=v;}setDrawRange(start,count){this.drawRange={start,count};}dispose(){}}
  class Material {constructor(p){Object.assign(this,p);}dispose(){}}
  class Renderable {constructor(geometry,material){Object.assign(this,{geometry,material});}}
  const THREE={BufferAttribute:Attribute,BufferGeometry:Geometry,ShaderMaterial:Material,Mesh:Renderable,Points:Renderable};
  const scene={objects:[],add(...o){this.objects.push(...o);},remove(){}};
  const effects=context.createEffects(THREE,scene,runtime);
  const state={now:2,warT0:0,ships:[],cam:{ex:0,ey:300,ez:1000},viewportHeight:720,RACE_DEFS:[{beam:[.2,.8,1],ion:[.6,.9,1]}],flashes:[]};
  return {effects,scene,state};
}

test('Three renders torpedoes larger than missiles and artillery larger than either',()=>{
  const {effects,scene,state}=renderer();
  const base={x:100,y:0,z:0,vx:500,vy:0,vz:0,t0:1,race:0};
  state.missiles=[{...base,payload:'missile'},{...base,x:200,payload:'torpedo'},{...base,x:300,payload:'torpedo',artillery:true}];
  effects.update(state);
  const params=scene.objects[1].geometry.attributes.params.array;
  assert.ok(params[0]<params[4]&&params[4]<params[8]);
  assert.equal(effects.stats().drawCalls,2);
});

test('organic ammunition has a lobed head and its own tail, including lighter close defence',()=>{
  const {effects,scene,state}=renderer();
  const base={x:100,y:0,z:0,vx:400,vy:0,vz:0,t0:1,race:0,ph:.3,kind:'spore'};
  state.plasmas=[{...base,battery:true},{...base,x:200},{...base,x:300,artillery:true}];
  effects.update(state);
  const params=scene.objects[1].geometry.attributes.params.array;
  assert.equal(params[2],12);assert.equal(params[6],12);assert.equal(params[10],12);
  assert.ok(params[0]<params[4]&&params[4]<params[8]);
  assert.equal(effects.stats().ribbons,3,'each organic projectile leaves one bounded tail');
});

test('kinetic rounds remain narrow darts and shell ammunition has a distinct bright head',()=>{
  const {effects,scene,state}=renderer();
  const base={x:100,y:0,z:0,vx:1000,vy:0,vz:0,t0:1,race:0,energy:false};
  state.tracers=[{...base,payload:'rail',artillery:true},{...base,x:200,payload:'shell',artillery:true},{...base,x:300,payload:'flak'}];
  effects.update(state);
  assert.equal(effects.stats().particles,1,'only the shell has an explosive projectile head');
  assert.equal(effects.stats().ribbons,4);
  assert.ok(scene.objects[0].geometry.attributes.position.array.subarray(0,4*18).every(Number.isFinite));
});

test('delayed ruptures appear at the moving wreck, and saturation preserves fixed buffers',()=>{
  const {effects,scene,state}=renderer();
  state.now=3;state.flashes=[{x:100,y:20,z:30,t0:2.5,size:100,c:11,seed:.4,vx:90,vy:12,vz:-25},{x:0,y:0,z:0,t0:4,size:100,c:13}];
  effects.update(state);
  const pos=scene.objects[1].geometry.attributes.position.array;
  assert.deepEqual(Array.from(pos.subarray(0,3)),[145,26,17.5]);
  assert.equal(effects.stats().particles,1,'the later magazine rupture is still queued');
  state.missiles=Array.from({length:14000},(_,i)=>({x:i+10,y:0,z:0,vx:100,vy:0,vz:0,t0:1,race:0,payload:'torpedo',artillery:true}));
  effects.update(state);
  const stats=effects.stats();
  assert.ok(stats.ribbons<=12000&&stats.particles<=4096&&stats.dropped>0);
  assert.equal(stats.drawCalls,2);
});

test('fast energy bolts have a compact world-space length independent of projectile speed',()=>{
  const {effects,scene,state}=renderer();
  state.tracers=[{x:330,y:0,z:0,vx:1650,vy:0,vz:0,t0:1.8,race:0,energy:true,width:.3,boltLength:9.4}];
  effects.update(state);
  const a=scene.objects[0].geometry.attributes.position.array,x=Array.from(a.subarray(0,36)).filter((_,i)=>i%3===0);
  assert.ok(Math.abs(Math.max(...x)-Math.min(...x)-9.4)<.001);
  assert.equal(effects.stats().ribbons,2);
});

test('muzzle attacks expire quickly while attached impact heat uses the current hull transform',()=>{
  const {effects,scene,state}=renderer({flashPosition:(f,now,ships)=>f.hull==null?[f.x,f.y,f.z]:[ships[f.hull].x+f.local[0],f.local[1],f.local[2]]});
  state.ships=[{x:250,dead:true}];state.now=2.1;
  state.flashes=[{x:10,y:0,z:0,t0:2,size:10,c:17},{x:20,y:0,z:0,t0:2,size:8,c:16,hull:0,local:[-10,2,3]}];
  effects.update(state);
  assert.equal(state.flashes.length,1);assert.equal(state.flashes[0].c,16);
  assert.deepEqual(Array.from(scene.objects[1].geometry.attributes.position.array.subarray(0,3)),[240,2,3]);
});

test('drive plumes show actual burn rather than remaining bright while drifting at speed',()=>{
  const {effects,scene,state}=renderer({gunWorld:(s,p)=>[s.x+p[0],s.y+p[1],s.z+p[2]]});
  const s={x:100,y:0,z:0,yaw:0,v:300,spd:100,slen:20,arr:true,exhaust:[[-10,0,0,4]],engineBurn:0,engineBoost:0};
  state.ships=[s];effects.update(state);
  const coast=scene.objects[1].geometry.attributes.params.array[0];
  s.engineBurn=1;effects.update(state);
  assert.ok(scene.objects[1].geometry.attributes.params.array[0]>coast*2);
});
