'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'../..');
const fleets=require('../../armada-total-war-fleets.js');
const asset=JSON.parse(fs.readFileSync(path.join(ROOT,'assets/total-war/fleet-models.json'),'utf8'));
const {simplify,bounds}=require('../../scripts/build-total-war-models.cjs');

test('all 23 production fleets have three distinct shared forge hulls',()=>{
 assert.equal(fleets.length,23);assert.equal(asset.models.length,69);
 assert.deepEqual(fleets.map(f=>f.id),Array.from({length:23},(_,i)=>i));
 const names=new Set(),geometry=new Set();
 for(const f of fleets){
  assert.ok(f.name&&f.short&&f.fire);assert.ok(f.color.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
  assert.ok(f.beam.every(x=>Number.isFinite(x)&&x>=0&&x<=1));names.add(f.name);
  const rows=asset.models.filter(m=>m.fleet===f.id);
  assert.deepEqual(rows.map(m=>m.kind),[0,1,2]);
  assert.deepEqual(rows.map(m=>m.name),f.classes.map(c=>c.name));
  for(const m of rows)geometry.add(crypto.createHash('sha256').update(JSON.stringify([m.positions,m.indices])).digest('hex'));
 }
 assert.equal(names.size,23);assert.equal(geometry.size,69,'each class must preserve its own hull geometry');
 assert.ok(asset.models.find(m=>m.fleet===5&&m.kind===0).name.startsWith('TIE/'));
 assert.ok(asset.models.find(m=>m.fleet===8&&m.kind===2).name.includes('SHADOW'));
 assert.ok(asset.models.find(m=>m.fleet===10&&m.kind===2).name.includes('CRUISER'));
});

test('every shared hull has valid normalized triangles inside a fixed render budget',()=>{
 let total=0;
 for(const m of asset.models){
  assert.ok(Number.isFinite(m.length)&&m.length>0);
  assert.equal(m.positions.length%3,0);assert.equal(m.indices.length%3,0);
  assert.ok(m.positions.every(Number.isFinite));
  assert.ok(m.indices.every(i=>Number.isInteger(i)&&i>=0&&i<m.positions.length/3));
  assert.ok(m.positions.length/3<65536,'indices fit Uint16');
  const triangles=m.indices.length/3;total+=triangles;
  assert.ok(triangles>=24&&triangles<=600,`${m.name}: ${triangles} triangles`);
  const b=bounds(m.positions),span=b.hi.map((v,a)=>v-b.lo[a]);
  assert.ok(span.every(x=>x>0&&x<4),`${m.name}: nonzero finite 3D extent`);
  assert.ok(span[0]>.5&&span[0]<1.3,`${m.name}: expected length-normalized +X hull`);
  for(let i=0;i<m.indices.length;i+=3){const ids=m.indices.slice(i,i+3);assert.equal(new Set(ids).size,3);}
 }
 assert.ok(total<=69*600);
 assert.ok(fs.statSync(path.join(ROOT,'assets/total-war/fleet-models.json')).size<800000,'one compact shared download');
});

test('offline simplification keeps complete indexed faces and bounds on an authored surface',()=>{
 const positions=[],indices=[],n=40;
 for(let y=0;y<=n;y++)for(let x=0;x<=n;x++)positions.push(x/n-.5,y/n-.5,Math.sin(x/n*Math.PI)*.05);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const a=y*(n+1)+x;indices.push(a,a+1,a+n+1,a+1,a+n+2,a+n+1);}
 const out=simplify({positions,indices});
 assert.ok(out.indices.length/3<=600);assert.ok(out.indices.length/3>40);
 const b=bounds(out.positions);assert.equal(b.lo[0],-.5);assert.equal(b.hi[0],.5);assert.equal(b.lo[1],-.5);assert.equal(b.hi[1],.5);
 for(const i of out.indices)assert.ok(i>=0&&i<out.positions.length/3);
 assert.deepEqual(out,simplify({positions,indices}),'asset generation is deterministic');
});
