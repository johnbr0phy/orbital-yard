const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('large forged sections preserve their original triangles beneath bounded hot linings',()=>{
  const b=loadBattle();
  const q=b.run(`(()=>{
    const mesh=shipMeshQ(buildImperialMega(42,10),.32);
    const parts=fractureMesh([{v:mesh.t,i:Uint32Array.from({length:mesh.t.length/3},(_,i)=>i),ox:0,oy:0,oz:0}],32);
    const before=parts.map(f=>f.v),count=parts.reduce((n,f)=>n+f.i.length,0);
    lineBreaks(parts);
    const roots=parts.filter(f=>f.section);
    return {sections:roots.length,surface:before.slice(0,4).reduce((n,a)=>n+a.length/3,0)/count,
      lining:roots.some(f=>f.e.includes(3)),triangles:parts.reduce((n,f)=>n+f.i.length/3,0),
      intact:parts.every((f,k)=>f.v.every(Number.isFinite)&&before[k].every((x,i)=>f.v[i]===x)&&f.i.length===f.e.length)};
  })()`);
  assert.equal(q.sections,4);assert.ok(q.surface>.58&&q.lining&&q.intact&&q.triangles<=8192);
});

test('a lethal hit walks moving fractures on the simulation clock and sends nearby AI flying clear',()=>{
  const b=loadBattle({width:390,height:844});b.start(24,1,77,14);
  b.run(`endIntro();battleTime=10;warT0=0;
    for(const s of ships)Object.assign(s,{arr:true,grace:false,delay:0,x:20000+3000*s.id,y:0,z:0});
    var cap=ships.find(s=>s.slen>400),escorts=ships.filter(s=>s.slen<60&&!s.hulls&&!s.convoy);
    var near=escorts[0],player=escorts[1],far=escorts[2],attacker=ships.find(s=>s.side!==cap.side);
    Object.assign(cap,{x:0,y:0,z:0,yaw:0,bodyQ:null,roll:0,pitch:0,vx:52,vy:7,vz:-19});
    Object.assign(near,{x:0,y:0,z:330,yaw:Math.PI/2});
    Object.assign(player,{x:0,y:0,z:200});pilotId=player.id;
    cap.lastImpact={at:10,local:[cap.exL,0,0]};
    wound(cap,cap.hpMax*100,attacker,10);`);
  assert.ok(b.run('cap.dead&&near.breakaway.goal[2]>near.z&&!player.breakaway&&!far.breakaway&&near.z===330'));
  assert.ok(b.run('debrisQueue.slice(0,4).every((w,i)=>w.rupture.index===i&&w.rupture.at>10)'));
  b.run(`flashes=[];beams=[];stepBattleWrecks(10.1,.1);var first=wrecks[0];
    first.vy+=19;var paused=first.y;stepBattleWrecks(10.1,0);`);
  assert.ok(b.run('!flashes.length&&first.y===paused'));
  b.run('stepBattleWrecks(10.2,.1);var origin=gunWorld({...first,debris:first},first.breach,10.2,true)');
  assert.ok(b.run('V.len(V.sub(origin,[flashes[0].x,flashes[0].y,flashes[0].z]))<1e-6&&beams.length<=4'));
  b.run('for(let i=7;i<=110;i++)stepBattleWrecks(10+i/30,1/30)');
  assert.equal(b.run('flashes.filter(f=>f.c===2).length'),5);
  assert.ok(b.run('beams.length<=20&&wrecks.every(w=>!w.rupture)&&wrecks.length<=32'));
});

test('simultaneous losses keep the pending blasts while recycling ordinary shards',()=>{
  const b=loadBattle();b.start(24,1,77,14);
  const counts=b.run(`(()=>{
    const cap=ships.find(s=>s.slen>400&&s.fragReady&&s.fragData[0].section),counts=[];
    const fighter=ships.find(s=>s.slen<60&&s.fragData?.length);
    for(const ship of [cap,cap,cap,fighter]){
      spawnBreakup({...ship,destruction:'catastrophic'},10);
      counts.push([debrisQueue.filter(w=>w.rupture).length,debrisQueue.length]);
    }
    return counts;
  })()`);
  assert.deepEqual(Array.from(counts,r=>r[0]),[4,8,12,12]);
  assert.ok(counts.every(r=>r[1]<=64));
});

test('many old overlapping fragments share one separation budget per simulation tick',()=>{
  const b=loadBattle();
  const shift=b.run(`(()=>{
    ships=[];simFrame=1;
    wrecks=Array.from({length:8},(_,k)=>({uid:k,src:k,x:3*k,y:0,z:0,vx:0,vy:0,vz:0,
      rad:50,extents:[30,30,20],yaw:0,ax:[0,1,0],ang:0,t0:0}));
    collide(10);
    return Math.max(...wrecks.map((w,k)=>Math.abs(w.x-3*k)));
  })()`);
  assert.ok(shift>0&&shift<=.300001);
});

test('interpolation uses the incoming wreck position even if impact reversed its velocity',()=>{
  const b=loadBattle();
  const r=b.run(`(()=>{
    const w={x:3,y:5,z:8,vx:60,vy:0,vz:0,vao:{}};
    wrecks=[w];capturePrevious();w.x=5;w.vx=-90;
    interpolateIn(0);const start=w.x;interpolateIn(.5);const middle=w.x;
    interpolateOut();return [start,middle,w.x,w.vx];
  })()`);
  assert.deepEqual([...r],[3,4,5,-90]);
});
