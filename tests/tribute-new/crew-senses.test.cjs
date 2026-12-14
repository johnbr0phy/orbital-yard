'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const file=require.resolve('../../assets/tribute/crew-senses.js'),{sample}=require(file);
const subject={id:0,arr:true,vao:true,x:20,y:0,z:0,side:0,slen:30};
const target={...subject,id:1,side:1,x:100,y:15,z:-20};
const flash={x:100,y:-20,z:20,c:2,size:40,t0:10};
const beam={a:[100,12,-200],b:[100,12,200],race:0,coherent:true,t0:10,wid:3};
const frame={now:10,subject,cam:{ex:0,ey:0,ez:0},basis:[[1,0,0],[0,0,1],[0,1,0]],aspect:1.5,
  warT0:0,races:[{beam:[.2,.6,1],ion:[.9,.5,.1]}]};
const read=overrides=>sample({...frame,...overrides});
const empty={light:null,attention:null};
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' versus '+expected);

test('browser and CommonJS samples agree without a clock, RNG, DOM or writable combat state',()=>{
  const ctx=vm.createContext({});
  vm.runInContext('Math.random=()=>{throw Error("combat RNG")}; Date=undefined;',ctx);
  vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
  const args={...frame,ships:[subject,target],flashes:[flash],beams:[beam]};
  function freeze(x){
    if(x&&typeof x==='object'){Object.freeze(x);for(const v of Object.values(x))freeze(v);}
  }
  freeze(args);
  const result=sample(args);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.CrewSenses.sample(args))),result);
  assert.deepEqual(Object.keys(result),['light','attention']);
  freeze(result);
  assert.deepEqual(sample({...args,previous:result}),result);
});

test('mounted camera axes, eye offset and aspect map direction to the actual viewport',()=>{
  const basis=[[0,0,1],[0,-1,0],[1,0,0]],cam={ex:9,ey:-8,ez:54};
  const point={x:19,y:-23,z:154},args={basis,cam,ships:[{...target,...point}],flashes:[{...flash,...point}]};
  const {light,attention}=read(args);
  close(attention.x,15/(150*Math.tan(.44)));
  close(attention.y,10/(100*Math.tan(.44)));
  close(light.x,attention.x);close(light.y,attention.y);
  assert.deepEqual(read({...args,aspect:.25}),empty);
  assert.deepEqual(read({...args,cam:{...cam,ez:160}}),empty);
});

test('eyes follow an actual nearby ship and clear when no valid contact remains',()=>{
  const ignored=[{cloaked:true},{cloakAmt:.8},{dead:true},{grace:true},{reliefPending:true},
    {arr:false},{vao:null},{delay:11},{x:-100},{x:6000},{z:300},{x:NaN}];
  const ships=[subject,...ignored.map((s,i)=>({...target,id:i+2,...s}))];
  assert.deepEqual(read({ships}),empty);
  const result=read({ships:[...ships,target,{...target,id:30,x:900,z:120}]});
  assert.ok(result.attention.x<0&&result.attention.y>0&&result.attention.strength>0);
  assert.equal(result.light,null);
  assert.deepEqual(read({previous:result,now:10.1,ships}),empty);
  assert.deepEqual(sample(),empty);
});

test('fresh nearby flashes win, cool, and move with their panel or ejecta',()=>{
  const distant={...flash,x:1000,c:11,z:-200,size:100};
  const near=read({flashes:[flash,distant]});
  assert.equal(near.attention,null);
  assert.ok(near.light.x>0&&near.light.y<0&&near.light.color[0]>near.light.color[2]);
  const later=read({flashes:[flash],previous:near,now:10.2});
  assert.ok(later.light.power<near.light.power&&later.light.power>0);
  const moving=read({flashes:[{...flash,vx:0,vz:-300}],now:10.2});
  assert.ok(moving.light.x<0);
  const attached={...flash,local:[1,0,0],hull:1,c:18,seed:1};
  const ships=[subject,target];
  const {light}=read({ships,flashes:[attached],flashPosition(q,now,list){
    assert.equal(q,attached);assert.equal(now,10);assert.equal(list,ships);
    return [100,15,-20];
  }});
  assert.ok(light.x<0&&light.y>0&&light.color[2]>light.color[0]);
  assert.deepEqual(read({flashes:[{...flash,c:1}],beamColors:[[1,0,0],[0,1,0]]}).light.color,[0,1,0]);
});

test('absent, expired, scheduled or out-of-frame effects do not light the cabin',()=>{
  const flashes=[{t0:10.03},{t0:8},{x:-20},{z:400},{c:17,t0:9.90},{c:18,t0:9.7},{c:20},{c:32},{size:0}].map(x=>({...flash,...x}));
  const beams=[{spark:true},{ejecta:true},{t0:10.1},{t0:9},{a:[100,90,-200],b:[100,90,200]},
    {a:[-100,0,0],b:[-200,0,0]},{a:beam.b}].map(x=>({...beam,...x}));
  const tracers=[{dead:true},{pending:true},{t0:8},{t0:11}].map(x=>({...flash,...x}));
  assert.deepEqual(read({flashes,beams,tracers,previous:read({flashes:[flash]})}),empty);
});

test('crossing beams light the visible span, even with both endpoints outside the frame',()=>{
  const {light}=read({beams:[beam]});
  close(light.x,0);close(light.y,12/(100*Math.tan(.44)));
  assert.deepEqual(light.color,frame.races[0].beam);
  const crossing={...beam,a:[-100,0,0],b:[200,0,20],coherent:false,ion:true,t0:9};
  const ion=read({beams:[crossing]}).light;
  assert.ok(ion.x>0&&ion.x<=1&&ion.power>0&&ion.power<1);
  assert.deepEqual(ion.color,frame.races[0].ion);
  const tr={x:65,y:0,z:-10,t0:9.9,width:2,col:[-1,.8,1.4],energy:true};
  assert.deepEqual(read({tracers:[tr]}).light.color,[0,.8,1]);
});

test('smoothing uses elapsed simulation time, resetting on a new subject or rewind',()=>{
  const first=read({ships:[target],flashes:[flash]});
  const moved={ships:[{...target,z:20}],flashes:[{...flash,z:-20,c:11,t0:10.05}]};
  const at=(now,previous)=>read({...moved,now,previous});
  const next=at(10.1,first),immediate=at(10.1);
  assert.ok(next.attention.x>first.attention.x&&next.attention.x<immediate.attention.x);
  assert.ok(next.light.x<first.light.x&&next.light.x>immediate.light.x);
  close(next.attention.x,at(10.1,at(10.05,first)).attention.x);
  assert.deepEqual(at(10.09,next),at(10.09));
  assert.deepEqual(read({...moved,now:10.1,subject:{...subject,id:2},previous:first}),immediate);
});

test('large pools have bounded reads even if every item is eligible',()=>{
  let reads=0;
  const pool=item=>new Proxy({length:1000000},{get(o,key){
    if(key==='length')return o.length;
    reads++;return item;
  }});
  const out=read({ships:pool(target),flashes:pool(flash),beams:pool(beam),tracers:pool({...flash,energy:true})});
  assert.ok(out.attention&&out.light);
  assert.ok(reads<=768+320+512+384);
});
