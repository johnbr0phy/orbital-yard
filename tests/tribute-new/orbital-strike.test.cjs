const test = require('node:test');
const assert = require('node:assert/strict');
const strike = require('../../assets/tribute/orbital-strike.js');
const {loadBattle} = require('./headless-battle.cjs');

const world = {name:'Haven', role:'home', sys:7, center:[32000,8000,-9000], radius:8000};

function scene(size=18) {
  const battery = strike.create([world], 7, 42);
  const ships = Array.from({length:size*2}, (_,id)=>({
    id, side:id<size?0:1, x:(id%size)*60, y:20, z:0, slen:40, arr:true, vao:true
  }));
  const flags = [0,size], objectives = [], events = [], hits = [];
  const callbacks = {
    charge(){events.push('charge');},
    burst(){events.push('burst');},
    impact(q,s,h){events.push('impact');hits.push([s.id,...h.pos]);s.dead=true;},
    finish(){events.push('finish');}
  };
  function step(now) {
    strike.step(battery, now, now, ships, flags, callbacks, objectives);
    return battery.current;
  }
  return {battery,ships,flags,objectives,events,hits,step};
}

test('the local homeworld takes priority, with no strike from empty space, stars or moons', ()=>{
  const planet={...world,role:'planet',sys:3}, sun={...planet,role:'sun'}, moon={...planet,moon:true};
  assert.equal(strike.create([sun,moon,planet,world],7,42).body,world);
  assert.equal(strike.create([sun,moon,planet],7,42).body,planet);
  assert.equal(strike.create([sun,moon],7,42),null);
  assert.equal(strike.create([],7,42),null);
});

test('a seeded volley tracks moving escorts and resolves each impact once on the battle clock', ()=>{
  const a=scene(), b=scene();
  assert.equal(a.step(a.battery.next-.01), null);
  const q=a.step(a.battery.next), copy=b.step(b.battery.next);
  assert.deepEqual(q, copy);
  assert.equal(q.world,world.name);
  assert.equal(q.items.length,3);
  assert.equal(new Set(q.items.map(h=>h.id)).size,3);
  assert.ok(q.items.every(h=>a.ships[h.id].side===0 && h.id!==a.flags[0]));
  const expected=[];
  for (const [i,h] of q.items.entries()) {
    assert.ok(Math.abs(h.when-(q.start+1.9+i*.115))<1e-8);
    for (const run of [a,b]) Object.assign(run.ships[h.id],{x:30*i,y:50+i,z:-90});
    a.step(h.when-.001);
    assert.deepEqual(h.pos,[30*i,50+i,-90]);
    assert.equal(a.hits.length,i);
    a.step(h.when);
    a.step(h.when);
    expected.push([h.id,30*i,50+i,-90]);
    assert.deepEqual(a.hits,expected);
  }
  b.step(copy.last+.1);
  a.step(q.end);
  assert.deepEqual(a.events,['charge','burst','impact','impact','impact','finish']);
  assert.deepEqual(b.hits,a.hits);
  assert.equal(q.losses,3);
  assert.equal(a.step(q.end+.01),null);
  assert.equal(a.battery.history[0],q);
});

test('protected ships cannot form a group or be substituted for a missing escort', ()=>{
  const a=scene(6);
  a.objectives.push(1);
  for (const patch of [{dead:true},{grace:true},{cloaked:true},{disabled:true},{reliefPending:true},
    {convoy:true},{convoyHome:true},{hero:true},{ace:true},{jumped:true},{abandoned:true},{cloakAmt:.6},
    {hulls:1},{slen:190},{slen:0},{arr:false},{vao:null}]) {
    const ships=a.ships.map(s=>s.id===2?{...s,...patch}:s);
    assert.deepEqual(strike.group(ships,0,0,a.objectives),[],JSON.stringify(patch));
  }
  const q=a.step(a.battery.next);
  assert.equal(q.side,0);
  assert.equal(q.items.length,2);
  assert.ok(q.items.every(h=>h.id>=2 && h.id<6));
  a.objectives.push(q.items[0].id);
  a.flags[0]=q.items[1].id;
  a.step(q.last);
  assert.ok(q.items.every(h=>h.missed));
  assert.deepEqual(a.events,['charge','finish']);
  assert.equal(q.losses,0);
});

test('a volley cannot finish off the last ship if the fleet shrinks during the charge', ()=>{
  const a=scene(), q=a.step(a.battery.next);
  const last=q.items.at(-1);
  for (const s of a.ships) if (s.side===q.side && !q.items.some(h=>h.id===s.id)) s.dead=true;
  a.step(q.last);
  assert.equal(q.losses,q.items.length-1);
  assert.ok(last.missed && !a.ships[last.id].dead);
});

test('a missing target is skipped and a later impact still starts the burst', ()=>{
  const a=scene(), q=a.step(a.battery.next);
  const [first,second,third]=q.items;
  a.ships[first.id].dead=true;
  a.ships[third.id].cloaked=true;
  a.step(first.when);
  a.ships[third.id].cloaked=false;
  a.step(q.last);
  assert.deepEqual(a.events,['charge','burst','impact','finish']);
  assert.deepEqual(a.hits.map(h=>h[0]),[second.id]);
  assert.equal(q.losses,1);
});

test('isolated ships postpone a volley and available fleets take alternating turns', ()=>{
  const a=scene();
  for (const s of a.ships) s.x=1000*s.id;
  assert.equal(a.step(a.battery.next),null);
  assert.equal(a.battery.volley,0);
  for (const s of a.ships) s.x=40*s.id;
  for (const side of [0,1,0]) {
    const q=a.step(a.battery.next);
    assert.equal(q.side,side);
    a.step(q.last);
  }
  for (const s of a.ships) if (s.side===1) s.grace=true;
  assert.equal(a.step(a.battery.next).side,0);
});

test('portrait and reduced motion cameras give finite poses without changing the volley', ()=>{
  const a=scene(), q=a.step(a.battery.next), before=structuredClone(q);
  for (const reduced of [false,true]) for (const aspect of [390/844,16/9]) {
    for (const now of [q.start,q.items[0].when,q.last,q.end]) {
      const {eye,look,far}=strike.view(q,now,aspect,reduced);
      assert.ok([...eye,...look,far].every(Number.isFinite));
      assert.ok(Math.abs(Math.hypot(...look)-1)<1e-8);
      assert.ok(far>Math.hypot(...eye.map((v,i)=>v-q.origin[i])));
    }
  }
  assert.deepEqual(q,before);
});

function seededBattle() {
  const b=loadBattle({modules:true,width:390,height:844});
  b.context.OrbitalStrike=strike;
  b.start(5,6,42,8);
  b.run(`
    endIntro();
    battleTime=warT0+surfaceBattery.next;
    for(const s of ships){s.arr=true;s.grace=false;s.delay=-1;}
  `);
  b.step(1/30);
  const q=b.run('surfaceBattery.current');
  assert.ok(q && q.items.length>=2);
  return {b,q};
}

test('the engine records one planetary event and removes grouped losses without crediting a ship', ()=>{
  const {b,q}=seededBattle();
  const count=b.run('counts[0]');
  b.run(`
    const attacker=ships.find(s=>s.side===1);
    for(const h of surfaceBattery.current.items) ships[h.id].lastHit=attacker.id;
  `);
  b.step(2.25);
  assert.equal(q.losses,q.items.length);
  assert.equal(b.run('counts[0]'),count-q.losses);
  assert.equal(b.run('attacker.kills||0'),0);
  assert.ok(b.run('surfaceBattery.current.items.every(h=>ships[h.id].dead && ships[h.id].lastHit===null)'));
  const events=b.run('bc.log.events.filter(e=>e.type==="orbitalStrike")');
  assert.equal(events.length,1);
  assert.equal(events[0].losses,q.losses);
  assert.equal(events[0].name,q.world);
  const original=structuredClone(q.center);
  const replay=b.run(`(()=>{
    const q=surfaceBattery.current,h=q.items[0],s=ships[h.id];
    replayState={t:h.when-.1};
    s.vao={};s.x+=42;
    const before=surfaceScene(replayState.t),after=surfaceScene(h.when);
    replayState=null;
    return [before.center[0]===s.x,after.center===h.pos];
  })()`);
  assert.deepEqual(Array.from(replay),[true,true]);
  assert.deepEqual(Array.from(q.center),original);
});

test('taking the helm during a charge limits damage and a new mission ship is spared', ()=>{
  const {b,q}=seededBattle();
  const [hp,missionHp]=b.run(`
    const [player,mission]=surfaceBattery.current.items.map(h=>ships[h.id]);
    pilotId=player.id;
    battleAI.story.objective.ids.push(mission.id);
    [player.hp,mission.hp]
  `);
  b.step(2.25);
  assert.ok(b.run('player.hp')>0 && b.run('player.hp')<hp);
  assert.equal(b.run('mission.hp'),missionHp);
  assert.ok(q.items[1].missed);
  assert.equal(q.losses,0);
});

test('a passing escort frames the first blast, with a wide fallback on loss or reduced motion', ()=>{
  const a=scene(), q=a.step(a.battery.next);
  assert.equal(q.escort,undefined);
  const near=a.ships.at(-1);
  const c=[0,1,2].map(i=>q.items.reduce((v,h)=>v+h.pos[i],0)/q.items.length);
  const dir=c.map((v,i)=>q.origin[i]-v);
  [near.x,near.y,near.z]=dir.map((v,i)=>c[i]-v/Math.hypot(...dir)*194);
  near.slen=15;
  a.step(q.items[0].when);
  assert.equal(q.escort,near.id);
  assert.ok(!q.items.some(h=>h.id===near.id));
  const first=q.items[0].when;
  assert.deepEqual(strike.view(q,first,390/844,false,a.ships),strike.view(q,first,390/844,false));
  const now=first+.38;
  a.step(now);
  assert.equal(q.portraitCut,true);
  for(const aspect of [390/844,16/9,1]){
    const wide=strike.view(q,now,aspect,false);
    const pose=strike.view(q,now,aspect,false,a.ships);
    const ray=[near.x,near.y,near.z].map((n,i)=>n-pose.eye[i]);
    const dist=Math.hypot(...ray);
    const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
    const [x,,z]=pose.look,l=Math.hypot(x,z);
    const right=[-z/l,0,x/l],up=[-x*pose.look[1]/l,l,-z*pose.look[1]/l];
    const depth=dot(ray,pose.look);
    // The portrait lens backs up to leave room for both lower forks.
    const size=near.slen/(dist*2*Math.tan(.44)*Math.min(1,aspect));
    assert.ok(depth>0&&size>.24&&size<.55);
    assert.ok(Math.abs(dot(ray,right))<depth*Math.tan(.44)*aspect);
    assert.ok(Math.abs(dot(ray,up))<depth*Math.tan(.44));
    assert.deepEqual(strike.view(q,now,aspect,true,a.ships),strike.view(q,now,aspect,true));
    near.dead=true;
    assert.deepEqual(strike.view(q,now,aspect,false,a.ships),wide);
    near.dead=false;
  }
});

test('regions wake in sequence, escalate on later volleys and replay in one bounded batch', ()=>{
  const b=loadBattle(),a=scene(60);
  b.run(require('node:fs').readFileSync(require.resolve('../../assets/tribute/orbital-light.js'),'utf8'));
  const render=b.run(`(()=>{
    const draw=OrbitalLight.make(gl,compile,V,mulberry32);
    let data,draws;
    gl.bufferSubData=(_,offset,src,start,count)=>{data=src.slice(start,start+count);};
    gl.drawArrays=()=>draws++;
    return (q,age,reduced)=>{
      data=null;draws=0;
      draw(q,q.start+age,frameVP,[0,30,700],camBasis(),reduced);
      let regions=0,light=0;
      // Each quad has six vertices. Kind 0 is a streak, 1 and 2 are glows.
      if(data)for(let i=8;i<data.length;i+=6*9)if(data[i]>2.5){
        regions++;light+=data[i-3]+data[i-2]+data[i-1];
      }
      return {data,regions,light,draws};
    };
  })()`);
  const q=a.step(a.battery.next),before=structuredClone(q);
  const early=render(q,.12),charged=render(q,1.6),reduced=render(q,1.6,true);
  assert.equal(render(q,-.1).draws,0);
  assert.equal(render(q,q.end-q.start).draws,0);
  assert.ok(early.regions>0 && charged.regions>early.regions);
  assert.ok(reduced.data.length<charged.data.length);
  assert.deepEqual(render({...q},1.6).data,charged.data);
  assert.deepEqual(q,before);
  a.step(q.last);
  const misses={...q,items:q.items.map(h=>({...h,missed:true}))};
  assert.ok(render(q,2.4).light>render(misses,2.4).light,'only landed hits echo back to the surface');
  assert.equal(render(q,2.4,true).light,render(misses,2.4,true).light);
  for(let i=1;i<=3;i++){
    const later=a.step(a.battery.next);
    assert.equal(later.volley,i);
    assert.ok(render(later,1.6).regions>charged.regions);
    a.step(later.last);
    const burst=render(later,2.24);
    assert.equal(burst.draws,1);
    assert.ok(burst.data.every(Number.isFinite) && burst.data.length<1250*6*9);
  }
  assert.deepEqual(render(structuredClone(q),1.6).data,charged.data);
});
