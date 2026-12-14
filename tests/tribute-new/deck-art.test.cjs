const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');

const battle=loadBattle();
const design=(race,klass)=>battle.run(`flightDeckDesign(${JSON.stringify({race,meta:{klass}})})`);
const mesh=type=>battle.run(`flightDeckMesh(${JSON.stringify(type)})`);

// CPU evaluation of the shader's two-dimensional rails. Each vertex stores
// position/material, normal/brightness, displacement and timing in 12 floats.
function pose(v,i,t){
  const u=Math.max(0,Math.min(1,(t-v[i+10])/(v[i+11]-v[i+10]))),k=u*u*(3-2*u);
  return [v[i]+v[i+8]*k,v[i+1]+v[i+9]*k,v[i+2]];
}
function covers({vertices:v,indices},t,x,y){
  // Probe front-facing triangles of the moving plates in projection.
  const edge=(a,b)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);
  for(let j=0;j<indices.length;j+=3){
    const i=12*indices[j];
    if(v[i+6]!==1||!(v[i+8]||v[i+9]))continue;
    const a=pose(v,i,t),b=pose(v,12*indices[j+1],t),c=pose(v,12*indices[j+2],t);
    const p=edge(a,b),q=edge(b,c),r=edge(c,a);
    if((p<=0&&q<=0&&r<=0)||(p>=0&&q>=0&&r>=0))return true;
  }
  return false;
}

test('the actual class determines which parts of the opening clear first',()=>{
  const poseidon=mesh(design(9,'POSEIDON-CLASS SUPERCARRIER'));
  const avenger=mesh(design(9,'AVENGER-CLASS HEAVY CARRIER'));
  const warlock=mesh(design(9,'WARLOCK-CLASS ADVANCED DESTROYER'));
  const mc75=mesh(design(6,'MC75 ORDNANCE-CLASS STAR CRUISER'));
  const sharlin=mesh(design(7,'SHARLIN-CLASS WAR CRUISER'));
  const sample=m=>[[.32,.20],[.16,.20],[0,.20],[.32,0],[.16,0],[0,-.20]].map(([x,y])=>covers(m,.5,x,y));
  assert.deepEqual(sample(poseidon),[true,true,true,false,false,false]); // lifts
  assert.deepEqual(sample(warlock),[false,false,false,false,false,true]); // drops
  assert.deepEqual(sample(avenger),[true,false,false,true,false,false]);   // slides apart
  assert.deepEqual(sample(mc75),[true,true,true,false,false,true]);     // clamshell
  assert.deepEqual(sample(sharlin),[true,true,false,true,false,false]); // outer vanes lag
});

test('each design seals the mouth and fits the carrier with a clear full-width launch lane',()=>{
  const cases=[[5,'IMPERATOR'],[5,'QUASAR'],[6,'MC75'],[6,'MC80'],[7,'SHARLIN'],[7,'MORSHIN'],
    [9,'POSEIDON'],[9,'AVENGER'],[9,'WARLOCK'],[10,'GALAXY'],[10,'EXCELSIOR'],[14,'SULACO'],
    [14,'CONESTOGA'],[20,'BARGE'],[23,'CRUISER'],[22,'GIGAFACTORY CARRIER'],[0,'TRANSPORT']];
  for(const [race,name] of cases){
    const type=design(race,name),m=mesh(type),{vertices:v,indices}=m;
    assert.ok(v.every(Number.isFinite)&&v.length%12===0&&v.length/12<65536,type);
    assert.ok(indices.every(n=>n<v.length/12)&&indices.length%3===0,type);
    const open=[];
    for(let i=0;i<v.length;i+=12){
      assert.ok(v[i+10]>=0&&v[i+10]<v[i+11]&&v[i+11]<=1,type);
      // A smoothstep on a straight rail stays within its endpoint bounds.
      for(const t of [0,1]){
        const p=pose(v,i,t),[x,y,z]=p;
        assert.ok(Math.abs(x)<=.99&&Math.abs(y)<=.34&&z>=-1.21501&&z<=.10,type);
        if(t)open.push(p);
      }
    }
    for(let j=0;j<indices.length;j+=3){
      const tri=[open[indices[j]],open[indices[j+1]],open[indices[j+2]]];
      const clear=tri.every(p=>p[2]<=-.40749)||[-1,1].some(s=>tri.every(p=>p[0]*s>=.5)||tri.every(p=>p[1]*s>=.25));
      assert.ok(clear,`${type} blocks the lane at triangle ${j/3}`);
    }
    for(let x=-.48;x<.5;x+=.08)for(let y=-.24;y<.25;y+=.04)assert.ok(covers(m,0,x,y),`${type} gap at ${x},${y}`);
  }
});

test('the renderer shares a single uploaded mesh per design across ships',()=>{
  const r=battle.run('makeDeckRenderer()');
  const key=design(9,'POSEIDON-CLASS SUPERCARRIER');
  assert.equal(r.meshFor(key),r.meshFor(key));
  assert.notEqual(r.meshFor(key),r.meshFor(design(9,'AVENGER-CLASS HEAVY CARRIER')));
});
