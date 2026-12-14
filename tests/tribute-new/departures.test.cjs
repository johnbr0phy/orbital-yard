const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function fixture(){
  const b=loadBattle();
  b.run(`
    warSeed=926;
    var Q=ArmadaBattleAI.Attitude;
    var deck={id:0,x:110,y:500,z:45,vx:21,vy:-12,vz:5,yaw:.42,roll:1.6,pitch:-.3,
      bodyQ:Q.fromAngles(.42,-.3,1.6),race:9,seed:2816,hangar:{mouth:[15,-8,278],width:95,sorties:0,wave:1}};
    var pilot={id:1,exL:12,exY:4,exZ:11,spdMax:210,seed:29};
    ships=[deck,pilot];fieldBodies=[];wrecks=[];
  `);return b;
}

test('launch profiles are stable on retries, vary within the wing and preserve all combat rolls',()=>{
  const b=fixture();
  b.run(`
    combatRandom=debrisRandom=Math.random=()=>{throw Error('launch consumed a shared roll')};
    var runs=Array.from({length:8},(_,i)=>{
      deck.hangar.sorties=i;
      const plan=sortiePlan(deck,pilot,7),retry=sortiePlan(deck,pilot,7.25);
      if(JSON.stringify(plan)!==JSON.stringify({...retry,start:7}))throw Error('lane check rerolled the launch');
      return plan;
    });
  `);
  assert.ok(b.run('new Set(runs.map(r=>r.accel)).size===4&&runs.some(r=>r.lift>.2)&&runs.some(r=>r.lift<-.1)'));
  assert.ok(b.run('runs.some(r=>r.bank>.2)&&runs.some(r=>r.bank<-.2)&&runs.every(r=>r.span>.8&&r.span<1.3&&r.pad>0)'));
});

test('each launch clears a moving rolled bay before banking and keeps its speed at handoff',()=>{
  const b=fixture();
  const r=b.run(`(()=>{
    let inside=0,deflected=0,slowest=1,worst=1,maxError=0;
    for(let n=0;n<8;n++){
      const s={...pilot,seed:n+300},h=deck.hangar,run=s.deckRun=sortiePlan(deck,s,0);
      let prev=0;
      for(let i=0;i<90&&s.deckRun;i++){
        const now=i/30;
        deck.x+=deck.vx/30;deck.y+=deck.vy/30;deck.z+=deck.vz/30;
        deckRail(deck,s,now,1/30);
        const [x,y,z]=V.sub(weaponLocal(deck,[s.x,s.y,s.z],now),h.mouth);
        const speed=V.sub(trafficVelocity(s),trafficVelocity(deck)),forward=Q.rotate(s.bodyQ,[1,0,0]);
        if(z<=run.clear){
          inside++;
          maxError=Math.max(maxError,Math.hypot(x,y),Q.angle(s.bodyQ,Q.multiply(deck.bodyQ,Q.fromAngles(Math.PI/2))));
        }else if(!s.deckRun){
          if(Math.hypot(x,y)>3)deflected++;
          worst=Math.min(worst,V.dot(V.norm(speed),forward));
          slowest=Math.min(slowest,V.len(speed)/prev);
        }
        prev=V.len(speed);
      }
    }
    return {inside,deflected,worst,maxError,slowest,sorties:deck.hangar.sorties};
  })()`);
  assert.equal(r.sorties,8);assert.ok(r.inside>60&&r.maxError<1e-5);
  assert.ok(r.deflected>=6&&r.worst>.995&&r.slowest>.95,JSON.stringify(r));
});
