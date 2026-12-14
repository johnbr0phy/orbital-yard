const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('Eclipse deals a rare deterministic reserve in its own random stream',()=>{
  const b=loadBattle();
  const result=b.run(`(()=>{
    function draw(seed){const jobs=[];musterTitan(seed,jobs);return jobs.length;}
    let n=0;
    for(let i=0;i<2000;i++)n+=draw(i);
    return [n,draw(35),draw(42),draw(35)];
  })()`);
  assert.ok(result[0]>150&&result[0]<250);
  assert.deepEqual(Array.from(result.slice(1)),[1,0,1]);
});

test('the mothership joins a close fight once, clears the jump corridor and casts a moving shadow over both lines',()=>{
  const b=loadBattle({modules:true,coarse:true});
  b.start(6,6,35,12);
  b.run(`intro=null;worldBodies=[];warLight.sunDir=[0,1,0];
    var startShips=ships.length,oldCounts=counts.slice();
    for(const s of ships){
      Object.assign(s,{arr:true,grace:false,x:s.side?250:-250,y:0,z:s.id*30,delay:0});
    }
    advanceTitan(35);`);
  assert.ok(b.run('titanPlan?.rec&&!titanShip&&forged===total&&ships.length===spawned[0]+spawned[1]'));
  b.run('for(const s of ships)if(!s.side)s.hp=.25*s.hpMax;advanceTitan(37);');
  assert.equal(b.run('titanShip'),null);
  b.run(`for(const s of ships)if(s.side)s.hp=.35*s.hpMax;
    for(const side of [0,1]){
      const retired=ships.find(s=>s.side===side&&!s.hulls);
      retired.dead=true;retired.vao=null;counts[side]--;
      const reserve=ships.find(s=>s.side===side&&!s.dead&&!s.hulls);
      reserve.arr=false;reserve.delay=Infinity;
    }
    worldBodies=[{center:[0,2000,0],radius:6000}];advanceTitan(39);`);
  assert.equal(b.run('titanShip'),null);
  b.run(`worldBodies=[];battleTime=41;advanceTitan(battleTime);advanceTitan(44);`);
  assert.ok(b.run('titanShip?.vao&&titanShip.ai.equipped&&titanShip.side===0&&titanShip.slen>4000&&titanShip.turrets.length===24'));
  assert.ok(b.run('ships.length===startShips+1&&counts[0]===oldCounts[0]&&spawned[0]===counts[0]+1&&forged===total&&total===ships.length'));
  assert.ok(b.run(`(()=>{const box=reliefEnvelope(titanShip,battleTime,null,true);return ships.every(s=>s.titan||s.dead||!reliefOverlap(box,reliefEnvelope(s,battleTime)));})()`));
  b.run(`titanShip.arr=true;var umbra;
    gl.uniform4f=(loc,...v)=>{umbra=v};
    applyTitanShadow({},battleTime+.1);var first=umbra;
    applyTitanShadow({},battleTime+2);`);
  assert.ok(b.run(`first[3]<umbra[3]&&[0,1].every(side=>ships.some(s=>s.side===side&&!s.titan&&!s.dead&&s.arr&&Math.hypot(s.x-umbra[0],s.z-umbra[2])<.73*umbra[3]))`));
  assert.ok(b.run(`titanShip.guns.every(g=>animatedMount(titanShip,g,battleTime+5)===g)&&
    new Set(titanShip.guns.map(g=>g.join(','))).size===24&&hullFinish(titanShip).pattern===21`));
  // Let real tracking and damage operate against the opposing line, with
  // other shooters quiet so no outside hit can satisfy this check.
  assert.ok(b.run(`(()=>{
    const s=titanShip;s.grace=false;battleTime+=2;
    const opponents=ships.filter(t=>t.side!==s.side&&!t.dead&&t.arr);
    const health=()=>opponents.reduce((sum,t)=>sum+Math.max(0,t.hp),0);
    const before=health();
    for(let i=0;i<180;i++){
      battleTime+=1/30;battleAI.index(ships,battleTime,squads,ionState);
      trackBarrels(battleTime);megaStep(s,battleTime,1/30);
      if(health()<before)return s.weaponShot>0&&opponents.some(t=>t.lastHit===s.id);
    }
    return false;
  })()`));
  b.run('kill(titanShip,battleTime+3);applyTitanShadow({},battleTime+3)');
  assert.ok(b.run('!umbra[3]&&counts[0]===oldCounts[0]-1'));
  b.start(6,6,42,12);
  assert.ok(b.run('!titanShip&&!titanPlan'));
});

test('a reserve never delays annihilation',()=>{
  const b=loadBattle();b.start(6,6,35,10);
  b.run('for(const s of ships)if(!s.side)kill(s,18);advanceTitan(40)');
  assert.ok(b.run('winner===1&&counts[0]===0&&!titanShip'));
});
