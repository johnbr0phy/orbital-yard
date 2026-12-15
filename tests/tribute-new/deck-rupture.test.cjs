const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function field(options={}){
  const b=loadBattle({modules:true,...options});
  b.run(`
    var vessel=buildImperialMega(42,10),mesh=shipMeshQ(vessel,.32);
    var fr=fractureMesh([{v:mesh.t,i:Uint32Array.from({length:mesh.t.length/3},(_,i)=>i),ox:0,oy:0,oz:0}],32);
    lineBreaks(fr);
    var cap={id:15,seed:73,race:5,slen:vessel.meta.length,x:75,y:65,z:500,yaw:.64,dax:[1,0,0],dang:.4,
      dvx:21,dvy:3,dvz:-17,fragReady:true,fragData:fr,destruction:'catastrophic'};
    bc.ring={};debrisQueue=[];wrecks=[];battleTime=10;warT0=0;rtH=720;
    Object.assign(cam,{ex:0,ey:0,ez:cap.slen*1.2});sphereVis=()=>true;
    spawnBreakup({...cap},10);
    var roots=debrisQueue.filter(w=>w.collapse.major);
    function advance(first,last){for(let i=first;i<=last;i++)stepBattleWrecks(10+i/30,1/30);}
  `);
  return b;
}

test('internal fires reach the torn lip along real plates and have a reproducible per-hull rhythm',()=>{
  const b=field();
  const result=b.run(`(()=>{
    function pattern(seed,race){
      debrisQueue=[];spawnBreakup({...cap,seed,race},10);
      return debrisQueue.slice(0,4).map(w=>[w.collapse.blast,w.collapse.cells[0].width]);
    }
    let seats=0,last=0;
    for(const w of roots){
      const q=w.collapse;
      if(q.blast<=last)throw Error('out of order');
      last=q.blast;
      for(const c of q.cells){
        if(c.at>=q.blast)continue;
        let onMesh=false;
        for(let i=0;i<w.v.length;i+=3)if(c.p.every((x,j)=>w.v[i+j]===x))onMesh=true;
        if(!onMesh)throw Error('detached vent');
        seats++;
      }
    }
    return {seats,first:pattern(73,5),repeat:pattern(73,5),other:pattern(72,5),crystal:pattern(73,2),organic:pattern(73,8)};
  })()`);
  assert.ok(result.seats>=6);
  assert.deepEqual(result.first,result.repeat);
  assert.notDeepEqual(result.first,result.other);
  assert.ok(result.crystal.every(([t,w],i)=>t<=result.organic[i][0]&&w<result.organic[i][1]));
});

test('vent volumes ride a rotating section, replay in place and respect the compact budget',()=>{
  const b=field({coarse:true});
  const r=b.run(`(()=>{
    advance(1,21);
    function sample(){
      collectBlasts([],10.7,[]);
      return blastSources.map(b=>({p:b.position,axis:b.axis,seed:b.seed,power:b.power}));
    }
    const a=sample();
    for(const item of a){
      const w=roots.find(w=>w.collapse.cells.some(c=>c.seed===item.seed));
      const c=w.collapse.cells.find(c=>c.seed===item.seed),p=gunWorld({...w,debris:w},c.p,10.7,true);
      if(V.len(V.sub(item.p,p))>.0001||Math.abs(V.len(item.axis)-1)>1e-6)throw Error('lost moving deck');
    }
    advance(22,165);
    replayState={};for(const w of roots)replayEntry(w,entryHistory.get(w),10.7);
    Math.random=debrisRandom=combatRandom=()=>{throw Error('render consumed randomness')};
    const b=sample(),same=b.every((x,i)=>x.seed===a[i].seed&&V.len(V.sub(x.p,a[i].p))<.001);
    wrecks=Array(12).fill(roots).flat();
    const full=sample().length;
    for(const w of roots)w.dustT=10.6;
    return {n:a.length,same:same&&a.length===b.length,full,dead:sample().length};
  })()`);
  assert.ok(r.n>=2&&r.same);
  assert.equal(r.full,6);assert.equal(r.dead,0);
});

test('the solid sections outlast loose debris, block flight paths and survive recycling ahead of small shards',()=>{
  const b=field({reducedMotion:true});
  const r=b.run(`(()=>{
    advance(1,112);collectBlasts([],10.7,[]);
    const quiet=!blastSources.length,w=roots[0];
    stepBattleWrecks(100,1/30);
    const ray=firstDebrisHit([w.x,w.y,w.z-2*w.rad],[w.x,w.y,w.z+2*w.rad],100);
    const protectedHull=!shieldCanClear({race:5,slen:300,meta:{klass:'DESTROYER'}},w);
    while(wrecks.length<DEBRIS_LIMIT)wrecks.push({x:5,y:2,z:3,src:144});
    spawnBreakup({...cap},100);
    const retained=roots.every(w=>!w.gone&&!w.dustT&&wrecks.includes(w));
    damageDebris(w,1,100,[w.x,w.y,w.z]);const solid=!w.shatter;
    damageDebris(w,100,100,[w.x,w.y,w.z]);
    return {quiet,retained,solid,protectedHull,blocked:ray?.w===w,cleared:w.shatter};
  })()`);
  assert.ok(Object.values(r).every(Boolean),JSON.stringify(r));
});

test('the opening blast marks the lethal hit and leaves room for the final moving rupture',()=>{
  const b=field();
  const r=b.run(`(()=>{
    cap.roll=.4;cap.lastImpact={local:[cap.slen*.42,11,-32],at:9.96};
    const p=gunWorld(cap,cap.lastImpact.local,10,true);
    deathFlourish(cap,10,true);
    const first=flashes.find(f=>f.c===2);
    advance(1,98);
    const w=roots.at(-1),last=flashes.filter(f=>f.c===2).at(-1);
    const final=gunWorld({...w,debris:w},w.breach,10+98/30,true);
    return {start:V.len(V.sub([first.x,first.y,first.z],p)),end:V.len(V.sub([last.x,last.y,last.z],final)),
      reach:first.size/cap.slen,delay:last.t0-first.t0};
  })()`);
  assert.ok(r.start<1e-6&&r.end<1e-6&&r.reach<.45&&r.delay>=3.24,JSON.stringify(r));
});
