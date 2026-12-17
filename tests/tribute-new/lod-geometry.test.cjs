const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {loadForge,signature,bits,distance,meshHash}=require('../../scripts/variety-lib.cjs');
const {page,muster,forge}=loadForge(path.resolve(__dirname,'../..'),{fast:true});
const compact=page.run('compactHull');

test('distant geometry keeps unlike finishes separate and refuses empty or invalid replacements',()=>{
  const v=new Float32Array([0,0,0,1,0,0,0,1,0,0,0,1, 0,0,0,1,0,0,0,1,0,0,0,1]);
  const faces=[0,1,2,2,1,0,0,2,3,0,1,3,1,2,3];
  const i=new Uint32Array(Array(5).fill([...faces,...faces.map(x=>x+4)]).flat());
  const mesh={v,i,bio:new Uint8Array([3,3,3,3,4,4,4,4])};
  const result=compact(mesh);
  assert.equal(result.tris,8);
  assert.equal(result.v.length,24);
  assert.deepEqual(Array.from(result.bio),Array.from(mesh.bio));
  assert.equal(compact(mesh,NaN),mesh);
  const tiny={v,i:i.slice(0,3)},bad={v,i:i.slice()},flat={v:new Float32Array(24),i};
  bad.i[1]=9;
  for(const original of [tiny,bad,flat])assert.equal(compact(original),original);
});

test('both distance cuts keep all fleet silhouettes legible and leave the forge meshes untouched',()=>{
  const n=page.run('RACE_DEFS.length');
  let full=0,mid=0,far=0,midError=0,farError=0;
  for(let race=0;race<n;race++){
    const jobs=muster(race,42,10);
    const {out}=forge(jobs.find(j=>!j.hero&&!j.hulls)||jobs[0]);
    const source=out.low,hash=meshHash(source),label=out.meta.klass;
    const a=compact(source,40),b=compact(source,24);
    assert.equal(meshHash(source),hash,label);
    const mask=bits(signature(source));
    for(const [cut,isFar] of [[a,false],[b,true]]){
      assert.equal(cut.i.length,cut.tris*3,label);
      assert.ok(cut.i.length>0&&cut.i.length<=source.i.length,label);
      assert.ok(cut.v.every(Number.isFinite)&&cut.i.every(k=>k*3<cut.v.length),label);
      if(source.bio)assert.equal(cut.bio.length,cut.v.length/3,label);
      const error=distance(mask,bits(signature(cut)));
      assert.ok(error<.3,label);
      if(isFar)farError+=error;else midError+=error;
    }
    full+=source.tris;mid+=a.tris;far+=b.tris;
  }
  assert.ok(mid<.8*full&&far<.65*full);
  assert.ok(midError/n<.06&&farError/n<.09);
});

test('a shared batch draws each opaque and cloaked hull once, then restores depth writes',()=>{
  const {loadBattle}=require('./headless-battle.cjs');
  const b=loadBattle({modules:true});
  const result=b.run(`(()=>{
    const far=distantShips(),g={vao:1,farVAO:2,length:100,members:[],veiled:[],tiny:[],veiledTiny:[]};
    for(const [bucket,members,vao] of [[0,g.members,1],[0,g.tiny,2],[1,g.veiled,1],[1,g.veiledTiny,2]]){
      far.batches[bucket].push({mesh:{vao,indices:vao===1?120:60},members});
    }
    const hull={farHull:g,seed:50,x:0,y:0,z:0,slen:100,race:11,yaw:0,roll:0,pitch:0,finish:{color:[.4,.6,.2]}};
    const trace=[];
    for(const px of [29,19,16,19,22,24]){
      queueDistantHull(hull,far,px,false);trace.push(hull.tinyHull);
    }
    for(let i=0;i<100;i++)queueDistantHull({...hull,id:i},far,i%2?28:10,true);
    let uploads=0,depth=true,vao,restored=0;
    const calls=[];
    gl.bindVertexArray=x=>vao=x;
    gl.bufferData=()=>uploads++;
    gl.depthMask=x=>{depth=x;if(x)restored++;};
    gl.drawElementsInstanced=(mode,indices,type,offset,n)=>calls.push([vao,indices,n,depth]);
    drawDistantShips(new Float32Array(16),4);
    return JSON.stringify({calls,trace,uploads,restored});
  })()`);
  const {calls,trace,uploads,restored}=JSON.parse(result);
  assert.deepEqual(trace,[false,false,true,true,true,false]);
  assert.deepEqual(calls,[[1,120,3,true],[2,60,3,true],[1,120,50,false],[2,60,50,false]]);
  assert.equal(uploads,1);assert.equal(restored,1);
});

test('a camera cut promotes a selected hull immediately and skips redundant crossfades on the opening frame',()=>{
  const {loadBattle}=require('./headless-battle.cjs');
  const b=loadBattle({modules:true,realHullMeshes:true,width:960,height:540,search:'?quality=high&post=0&perf=1'});
  b.start(10,11,42,14);
  const result=b.run(`(()=>{
    endIntro();sel=null;watchMode='free';watchGoal=null;updateWatchCamera=()=>{};shakeView=()=>{};
    battleTime=warT0+45;warClock.setRate(1);lastT=1;
    for(const s of ships){s.arr=true;s.delay=0;s.gate=null;}
    cam.yaw=cam.pitch=0;cam.ex=-50000;cam.ey=cam.ez=0;
    frame(1000);
    const first=perfStats().lod,subject=ships.find(s=>s.coarseHull&&s.farHull);
    const unique=ships.every(s=>s.lodAt==null);
    sel=subject.id;warClock.setRate(0);frame(1001);
    const selected=!subject.coarseHull&&subject.lodDither===1;
    sel=null;subject.cloakAmt=.5;frame(1002);
    const changing=!subject.coarseHull;
    subject.cloakAmt=1;frame(1003);
    return {unique,selected,changing,veiled:subject.coarseHull,first,n:ships.length};
  })()`);
  assert.ok(result.unique&&result.selected&&result.changing&&result.veiled);
  assert.equal(result.first.near+result.first.middle+result.first.far,result.n);
  assert.ok(result.first.near>0&&result.first.far>0);
});

test('moving wings, tentacles and rings keep their pose when switched to an instance',()=>{
  const {loadBattle}=require('./headless-battle.cjs');
  const b=loadBattle();
  const rows=b.run(`(()=>{
    const now=3.125,far=distantShips(),rows=[];
    let pose;
    gl.uniform4f=(key,...args)=>{if(key==='anim')pose=args;};
    for(const race of [1,4,8,9]){
      const s={race,id:race,seed:1,slen:80,wf:.8,ringX:4,ringW:6,meta:{klass:'TEST'},
        x:0,y:0,z:0,yaw:0,roll:0,pitch:0,finish:{color:[1,1,1]}};
      registerDistantHull(s,{v:new Float32Array(9),i:new Uint32Array([0,1,2])});
      queueDistantHull(s,far,25,false);
      hullPoseUniforms(s,now,{anim:'anim'});
      const [kind,start,size,speed]=pose;
      rows.push([kind,kind===3?start:start+now*speed*(kind===2?2:1),size]);
    }
    drawDistantShips(new Float32Array(16),now);
    return rows.map(([kind,phase,size],i)=>{
      const [p,z,k]=far.data.slice(i*16+13,i*16+16);
      return [kind+k,phase-p,size-z];
    });
  })()`);
  for(const row of rows)assert.ok(row.every(v=>Math.abs(v)<1e-5),JSON.stringify(row));
});
