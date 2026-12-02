const test=require('node:test'),assert=require('node:assert/strict');
const native=require('./headless-battle.cjs');
const three=require('../three/engine-harness.cjs');

for(const [name,harness] of [['native',native],['Three',three]]){
  test(`${name}: hero encounters follow simulation ticks across sparse or absent renders`,()=>{
    const run=renderEvery=>{
      const b=harness.loadBattle({modules:true});b.start(6,5,2202,12);
      b.run(`endIntro();battleTime=0;warT0=0;counts=[1,1];
        worldBodies=[];fieldBodies=[];battleAI.setField(null);ionNext=[Infinity,Infinity];
        for(const s of ships){s.dead=!s.hero;s.arr=true;s.grace=false;s.delay=-2;s.squad=-1;
          if(s.hero){s.x=s.side*1200;s.y=s.z=0;s.v=s.vx=s.vy=s.vz=0;s.cool=99;}}
        bc.log.clear();bc.duelSeen.clear();`);
      // Tick15 is the first half-second observation. Two eight-tick render
      // batches skip that exact frame; a simulation-only run draws no frames.
      for(let i=1;i<=16;i++){
        b.step(1/30);
        if(renderEvery&&i%renderEvery===0)b.run(`broadcastTick(battleTime,${renderEvery}/30)`);
      }
      return JSON.parse(b.run(`JSON.stringify(bc.log.events.filter(e=>e.type==='heroDuel').map(e=>[Math.round(e.t*30),e.ship,e.partner]))`));
    };
    const direct=run(0),sparse=run(8),dense=run(1);
    assert.equal(direct.length,1,'the simulation records the encounter without a rendered frame');
    assert.equal(direct[0][0],15,'floating-point time still observes the exact half-second tick');
    assert.deepEqual(sparse,direct,'multi-tick frames cannot skip an encounter');
    assert.deepEqual(dense,direct,'extra rendered frames cannot add encounters');
  });
}
