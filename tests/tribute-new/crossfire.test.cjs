const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

// A short exchange with fixed damage. No AI orders or camera picks are
// needed to create a record. Time zero is deliberately not the war epoch.
function scene(){
  const b=loadBattle({modules:true});
  b.run(`
    warT0=10; battleTime=10; winner=null; ships.length=0;
    for(let id=0;id<6;id++){
      const side=id<3?0:1;
      ships.push({id,side,race:side,arr:true,vao:{},slen:40,hp:100,hpMax:100,dead:false,
        x:side?250:-250,y:0,z:id*20,v:0,squad:-1,hurtT:-100,meta:{desig:"Hull "+id,klass:"Escort"}});
    }
    ships[0].callsign="Blue 2";ships[1].callsign="Blue Leader";
    battleAI.damage=(t,raw)=>raw;updateHullDamage=()=>{};
    function hit(at,source,target,amount=10){battleTime=at;wound(ships[target],amount,source,at);}
    function observe(at){battleTime=at;broadcastEvents(at,1/30);}
    function pressure(){hit(11,3,0,30); hit(12,4,0,50);}
    function caption(id){return tickCaption(battleTime,ships[id])?.text;}
  `);
  return b;
}

test('one attacker, harmless hits and distant incidents do not make crossfire',()=>{
  const b=scene();
  b.run('hit(10,3,0); hit(11,3,0); hit(12,4,0,0); hit(13,1,0); hit(16,4,0); observe(23);');
  assert.equal(b.run('bc.flights[0].crossed'),undefined);
  b.run('hit(24,3,0); hit(25,4,0); observe(28);');
  assert.equal(b.run('bc.flights[0].clear'),undefined);
  b.run('hit(29,3,0); observe(31);');
  assert.equal(b.run('bc.flights[0].clear'),undefined,'the exchange is still going');
  b.run('ships[0].dead=true; observe(35)');
  assert.equal(b.run('bc.flights[0].clear'),undefined);
});

test('the same survivor earns a callback only by hitting a live ally’s recent attacker',()=>{
  const b=scene();
  b.run('pressure()');
  assert.match(b.run('caption(0)'),/Blue 2.*two ships/);
  b.run('observe(17)');
  assert.match(b.run('caption(0)'),/Blue 2.*20%/);
  assert.doesNotMatch(b.run('observe(23);caption(0)')||'',/survived/,'a beat is shown once');
  b.run('hit(24,5,1);hit(29,0,5);');
  assert.equal(b.run('bc.flights[0].cover'),undefined,'stale attack');
  b.run('hit(30,5,0);hit(31,0,5);');
  assert.equal(b.run('bc.flights[0].cover'),undefined,'returning fire in self-defence');
  b.run('hit(32,5,2);ships[2].dead=true;hit(33,0,5);');
  assert.equal(b.run('bc.flights[0].cover'),undefined,'fallen ally');
  b.run('hit(34,5,1);hit(35,0,5);');
  assert.match(b.run('caption(0)'),/Blue 2.*Blue Leader/);
  assert.equal(b.run('bc.log.events.some(e=>e.type==="coverReturn")'),false);
  assert.doesNotMatch(b.run('observe(37);caption(1)')||'',/survived/);
  b.run('bcReset()');
  assert.equal(b.run('bc.flights.length'),0);
});

test('an earlier subject gets one return on real outbound fire, never a stale mark',()=>{
  const b=scene();
  b.run(`pressure();observe(17);hit(27,5,1);
    const a={clock:30,subject:2,partner:4,history:[{id:0,at:10,crossfire:true}]};
    const fallback={kind:"duel",subject:2,partner:3};
    const choose=()=>cinemaPass(a,fallback,ships,27);
    ships[0].mark=5;
  `);
  assert.equal(b.run('choose()===fallback'),true);
  b.run('beams.push({from:0,target:5,t0:26.8,life:.5,coherent:true})');
  assert.equal(b.run('a.history[0].crossfire=false;choose()===fallback'),true,'an unseen ship cannot be a callback');
  assert.equal(b.run('a.history[0].crossfire=true;ships[0].cloaked=true; choose()===fallback'),true);
  const shot=b.run('ships[0].cloaked=false;choose()');
  assert.deepEqual([shot.subject,shot.partner],[0,5]);
  assert.equal(b.run('choose()===fallback'),true);
  assert.equal(b.run('ships[0].mark'),5);
  const unobserved=scene();
  unobserved.run('pressure();observe(17);hit(27,5,1)');
  assert.equal(b.run('JSON.stringify(bc.flights)'),unobserved.run('JSON.stringify(bc.flights)'));
  assert.equal(b.run('combatRandom()'),unobserved.run('combatRandom()'));
});

test('a finishing blow is credited once and the battle log preserves both clocks and names',()=>{
  const b=loadBattle({modules:true,interactive:true});
  b.start(0,1,33,8);
  b.run(`
    endIntro();warT0=10;battleTime=10;
    const escorts=side=>ships.filter(s=>s.side===side&&s.id!==battleAI.story.sides[side].flag);
    const [survivor,leader]=escorts(0),[one,two,foe]=escorts(1);
    for(const s of [survivor,leader,one,two,foe])Object.assign(s,{arr:true,grace:false,hp:100,hpMax:100});
    survivor.callsign="Blue 2";leader.callsign="Blue Leader";
    battleAI.damage=(t,raw)=>raw;
    function hit(at,s,t,n){battleTime=at;wound(t,n,s,at);}
    hit(11,one,survivor,30);hit(12,two,survivor,50);
    broadcastEvents(battleTime=18,1/30);
    hit(32,foe,leader,65);hit(33,survivor,foe,120);hit(33,survivor,foe,120);
    card(survivor.id);
  `);
  assert.match(b.elements.get('card').innerHTML,/Blue 2.*took down.*Blue Leader/);
  assert.equal(b.run('bc.log.events.filter(e=>e.type==="coverReturn").length'),1);
  const line=b.run('survivor.callsign="Renamed";leader.callsign="Changed";battleSummary().story.at(-1)');
  assert.match(line,/Blue 2.*0:02.*20%.*0:23.*Blue Leader/);
});
