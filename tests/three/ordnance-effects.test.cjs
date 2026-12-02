const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function renderer(){
  const source=fs.readFileSync(path.join(__dirname,'../../armada-three-effects.js'),'utf8').replace('export function createEffects','function createEffects');
  const context=vm.createContext({});vm.runInContext(source,context);
  class Attribute {constructor(array,itemSize){Object.assign(this,{array,itemSize});}setUsage(){return this;}clearUpdateRanges(){}addUpdateRange(){}}
  class Geometry {constructor(){this.attributes={};}setAttribute(k,v){this.attributes[k]=v;}setDrawRange(start,count){this.drawRange={start,count};}dispose(){}}
  class Material {constructor(p){Object.assign(this,p);}dispose(){}}
  class Renderable {constructor(geometry,material){Object.assign(this,{geometry,material});}}
  const THREE={BufferAttribute:Attribute,BufferGeometry:Geometry,ShaderMaterial:Material,Mesh:Renderable,Points:Renderable};
  const scene={objects:[],add(...o){this.objects.push(...o);},remove(){}};
  const effects=context.createEffects(THREE,scene,{});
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
