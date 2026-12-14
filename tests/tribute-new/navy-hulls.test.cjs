const test=require('node:test'),assert=require('node:assert/strict');
const {loadForge}=require('../../scripts/variety-lib.cjs');
const path=require('node:path');
const forge=()=>loadForge(path.resolve(__dirname,'../..'),{fast:true});

test('the guard fields four classes per band and four arks, keeping the old convoy in the archive',()=>{
  const {wrun}=forge();
  const lineup=new Set();
  for(let band=0;band<3;band++){
    const classes=new Set(wrun(`Array.from({length:64},(_,i)=>buildMondo(i,${band}).meta.klass)`));
    assert.equal(classes.size,4);
    for(const name of classes)lineup.add(name);
  }
  for(const n of [10,25,50])lineup.add(wrun(`buildMondoMega(42,${n}).meta.klass`));
  lineup.add(wrun('buildHero(13,42).meta.klass'));
  assert.equal(lineup.size,16);
  assert.deepEqual(lineup,new Set(wrun("Object.values(MO_GUARD).map(([name])=>'MONDOSHAWAN '+name)")));
  assert.match(wrun("buildMondo(42,'CAB').meta.klass"),/CAB/);
});

test('Tyranid attachment points share a tissue type on the close and distant hull of every organism',()=>{
  const {forge:build,wrun,worker}=forge();
  // Keep the worker and both detail cuts intact, but select every anatomy explicitly.
  wrun('buildExtra=(race,seed,hulls,hero)=>buildExtraClass(race,seed,selectedType,hero)');
  function tissueAt(mesh){
    assert.equal(mesh.bio.length,mesh.v.length/3);
    const out=new Map();
    for(let i=0;i<mesh.bio.length;i++){
      const pos=mesh.v.subarray(3*i,3*i+3).join(',');
      const tissue=mesh.bio[i];
      assert.ok(tissue<=5);
      out.set(pos,(out.get(pos)||0)|(1<<tissue));
    }
    return out;
  }
  for(const [type,name] of wrun('EXTRA_CLASSES[3]').entries()){
    worker.selectedType=type;
    const {out}=build({id:0,f:21,seed:42,hulls:0});
    assert.equal(out.meta.klass,name);
    assert.ok(out.low.i.length<out.mesh.i.length,name);
    const near=tissueAt(out.mesh),far=tissueAt(out.low);
    assert.ok(out.mountSites.length>0,name);
    for(const point of out.mountSites){
      const key=point.join(',');
      assert.ok(near.get(key)&far.get(key),name+' at '+key);
    }
  }
});
