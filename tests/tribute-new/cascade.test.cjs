const test=require('node:test'),assert=require('node:assert/strict');
const cascade=require('../../assets/tribute/cascade.js');
const {loadBattle}=require('./headless-battle.cjs');

function formation(){
  const races=[{}, {}, {unique:true}],story={sides:[{flag:8},{flag:9}],objective:{ids:[]}};
  const ships=[0,300,-300,540,-540,720,-720,1500,1900,2800].map((x,id)=>({
    id,x,y:0,z:0,side:id===9?1:0,race:id===9?1:0,arr:true,vao:true,hp:2,slen:30
  }));
  const core=Object.assign(ships[0],{dead:true,hp:0,slen:650,destruction:'catastrophic'});
  const pilot={id:null},source=ships[9],beams=[],flashes=[],hits=[];
  function collapse(now=0,from=source){
    return cascade.collapse(ships,core,from,now,story,pilot.id,races);
  }
  function step(now,reduced=false){
    cascade.step(ships,now,story,pilot.id,races,beams,(...args)=>flashes.push(args),(s,damage,by)=>{
      hits.push([s.id,damage,by.id]);
      s.hp-=damage;
      if(s.hp<=0){
        s.dead=true;s.destruction='catastrophic';
        assert.equal(cascade.collapse(ships,s,by,now,story,pilot.id,races),false);
      }
    },reduced);
  }
  return {ships,core,pilot,source,story,beams,hits,flashes,collapse,step};
}

test('core light branches twice on the simulation clock, with identical quiet-mode damage',()=>{
  const a=formation(),b=formation();
  assert.ok(a.collapse());
  a.step(.09);assert.equal(a.hits.length,0);
  a.step(.11);assert.equal(a.hits.length,1);
  a.step(.25);assert.equal(a.hits.length,2);
  a.step(.5);a.step(1);
  assert.deepEqual(a.hits.map(h=>h[0]),[1,2,3,4]);
  assert.ok(a.hits.every(h=>h[2]===9));
  assert.ok(a.hits[2][1]<a.hits[0][1]);
  assert.equal(a.ships.filter(s=>s.dead).length,3);
  assert.ok(a.beams.every(x=>x.arc&&x.fo&&x.quiet&&x.cascade));
  assert.deepEqual(a.beams[2].a,a.beams[0].b);
  assert.deepEqual(a.beams[3].a,a.beams[1].b);
  assert.ok(a.flashes.length>=4);
  b.collapse();b.step(1,true);
  assert.deepEqual(b.hits,a.hits);
  assert.ok(b.beams.every(x=>!x.arc&&x.coherent));
  assert.equal(b.flashes.length,0);
});

test('separated groups get independent branches even if one pair is closer to the core',()=>{
  const a=formation();
  [400,560,-690,-880,1250,-1250].forEach((x,i)=>a.ships[i+1].x=x);
  a.collapse();a.step(.6);
  assert.deepEqual(a.beams.map(b=>[b.a[0],b.b[0]]),[[0,400],[0,-690],[400,560],[-690,-880]]);
});

test('each battle and side has a separate 20 second cooldown, spent only in a crowd',()=>{
  const a=formation();
  a.ships.slice(2,7).forEach(s=>s.grace=true);
  assert.equal(a.collapse(),false);
  a.ships.slice(2,7).forEach(s=>s.grace=false);
  assert.ok(a.collapse());
  assert.equal(a.collapse(19.99),false);
  assert.ok(formation().collapse());
  const enemy=formation().ships.slice(0,5).map((s,i)=>({...s,id:10+i,side:1,race:1}));
  a.ships.push(...enemy);
  assert.ok(cascade.collapse(a.ships,enemy[0],a.ships[5],1,a.story,null,[{},{}]));
  a.step(2);
  assert.equal(a.hits.length,6);
  assert.ok(a.collapse(20));
});

test('no stale attacker, planetary, disabled or small-hull trigger',()=>{
  const a=formation();
  a.core.lastHit=9;
  for(const from of [null,a.ships[1],{...a.source}])assert.equal(a.collapse(0,from),false);
  for(const patch of [{slen:295},{destruction:'disabled'},{arr:false},{dead:false},{cloaked:true}]){
    const b=formation();Object.assign(b.core,patch);assert.equal(b.collapse(),false);
  }
  assert.ok(a.collapse());
  a.step(.11);a.source.dead=true;a.step(1);
  assert.equal(a.hits.length,1);
});

test('eligibility is checked again at impact and cancelled arcs cannot fork',()=>{
  for(const patch of [{dead:true},{hp:0},{arr:false},{vao:null},{reliefPending:true},{cloaked:true},
    {cloakAmt:.4},{grace:true},{race:2},{hero:true},{ace:true},{convoy:true},{jumped:true},
    {slen:180},{hulls:5},{side:1},{z:1400},{x:NaN},{disabled:true}]){
    const a=formation();a.collapse();Object.assign(a.ships[1],patch);a.step(.6);
    assert.deepEqual(a.hits.map(h=>h[0]),[2,4],JSON.stringify(patch));
  }
  const b=formation();b.collapse();
  b.story.sides[0].flag=1;b.story.objective.ids=[4];b.pilot.id=3;
  b.step(.6);
  assert.deepEqual(b.hits.map(h=>h[0]),[2]);
  const c=formation();c.collapse();c.step(.3);
  c.ships[3].x=-800;c.ships[4].x=800;c.step(.6);
  assert.equal(c.hits.length,2);
});

test('the last live ship is spared if the fleet shrinks between pulses',()=>{
  const a=formation();a.collapse();a.step(.11);
  a.ships.slice(3,9).forEach(s=>s.dead=true);
  a.step(1);assert.equal(a.hits.length,1);assert.ok(!a.ships[2].dead);
});

test('the battle awards the triggering pilot each loss once, with no credit for old hits',()=>{
  const b=loadBattle();
  b.context.ArmadaCascade=cascade;
  b.start(5,6,42,12);
  const result=b.run(`(()=>{
    const large=ships[3],source=ships[13],near=ships.slice(4,8);
    intro=null;warT0=battleTime-4;
    // Keep the flagship (over 17 km long) clear of the test formation.
    for(const s of ships)Object.assign(s,{arr:true,grace:false,delay:0,x:20000+s.id*2500,y:0,z:0});
    large.x=0;
    near.forEach((s,i)=>Object.assign(s,{x:[300,-300,540,-540][i],hp:.1,lastHit:14}));
    const n=counts[0],now=battleTime;
    wound(large,large.hpMax*100,source,now);
    for(let i=1;i<=16;i++){battleTime=now+i/30;simStep(battleTime,1/30);}
    return {kills:source.kills,losses:n-counts[0],credited:near.every(s=>s.dead&&s.lastHit===source.id),
      prior:ships[14].kills||0,links:beams.filter(x=>x.cascade).length};
  })()`);
  assert.deepEqual({...result},{kills:5,losses:5,credited:true,prior:0,links:4});
});
