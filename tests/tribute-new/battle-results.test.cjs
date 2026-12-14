const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');

function match() {
  const b = loadBattle({modules:true,interactive:true});
  b.start(0,1,15,8);
  b.run('endIntro();battleTime=warT0+47.4;');
  return b;
}

test('the result includes the final flagship loss, with the same clock and fleets after a replay', () => {
  const b = match();
  b.run(`
    const victim=ships[battleAI.story.sides[1].flag],ace=ships[0];
    allyRace[0]=2;bc.prediction=0;battleAI.story.objective.kind="FLAGSHIP";
    victim.lastHit=ace.id;ace.callsign="Lead 1";kill(victim,battleTime);
    afterFrame(20,1/30);
  `);
  const s=b.run('bc.summary');
  assert.equal(s.reason,'flagship');
  assert.equal(s.headline,'TAKES THE FLAGSHIP');
  assert.match(s.location,/0:47$/);
  assert.match(s.detail,/fell to Lead 1/);
  assert.equal(s.mvpKills,1);
  assert.equal(s.killCount,'1 kill');
  assert.equal(s.lost[1],1);
  assert.equal(s.allies[0],'The Lattice');
  assert.ok(!s.story.join(' ').includes('0:48'));
  b.run('battleTime+=25;afterFrame(46,1/30)');
  const el=b.elements.get('bcEnd'),first=el.innerHTML;
  assert.match(first,/The Lattice/);
  assert.match(first,/You called it/);
  b.run('hideEndCard();battleTime+=12;showEndCard()');
  assert.equal(el.innerHTML,first);
  assert.equal(b.run('bc.summary'),s);
  b.start(0,1,16,8);
  assert.equal(b.run('endPhoto'),null);
  assert.equal(b.run('bc.summary'),null);
});

test('convoy deliveries are distinct from losses and the attacking fleet can win', () => {
  const b=match();
  b.run(`
    const courier=ships[0];
    Object.assign(battleAI.story.objective,{kind:"CONVOY",side:0,need:2,saved:0,ids:[0,1,2],point:[0,0,0]});
    courier.convoy=true;courier.convoyHome=true;leaveBattle(courier,battleTime,"jump");
    declareWinner(1,"convoy",battleTime);afterFrame(20,1/30);afterFrame(25,1/30);
  `);
  const s=b.run('bc.summary');
  assert.equal(s.names[s.winner],'The Shoal');
  assert.equal(s.headline,'WINS THE CONVOY RUN');
  assert.match(s.detail,/1 of 2 required/);
  assert.equal(s.escaped[0],1);
  assert.equal(s.lost[0],0);
  assert.equal(s.spawned[0],s.alive[0]+s.escaped[0]+s.lost[0]);
  assert.match(b.elements.get('bcEnd').innerHTML,/Jumped/);
  assert.ok(!b.elements.get('bcEnd').querySelector('.bcMvp'));
});

test('both card formats cover every edge and use the recorded station result', () => {
  const b=match();
  b.run(`
    Object.assign(battleAI.story.objective,{kind:"STATION",progress:[34,90],point:[0,0,0]});
    declareWinner(1,"station",battleTime);afterFrame(10,1/30);
    battleAI.story.objective.progress[0]=50;
  `);
  const s=b.run('bc.summary');
  assert.equal(s.detail,'Station control · 90 to 34');
  const printed=[],images=[];
  const g={fillText:(t,...args)=>printed.push(String(t)),fillRect(){},
    drawImage:(img,...coords)=>images.push(coords),createLinearGradient:()=>({addColorStop(){}})};
  b.context.document.createElement=()=>({getContext:()=>g});
  for(const [width,height] of [[390,844],[1800,680]]){
    for(const portrait of [true,false]){
      printed.length=0;images.length=0;
      const c=b.run(`drawBattleCard(bc.summary,{width:${width},height:${height}},${portrait})`);
      const [x,y,w,h]=images[0];
      assert.ok(x<=0&&y<=0&&x+w>=c.width-.001&&y+h>=c.height-.001);
      assert.ok(Math.abs(w/h-width/height)<.00001);
      assert.equal(c.height>c.width,portrait);
      for(const text of [...s.names,s.detail,'HOLDS THE STATION'])assert.ok(printed.includes(text),text);
      assert.ok(!printed.join(' ').includes('HOLDS THE SKY'));
    }
  }
});

test('the dialog holds the scene and replay buffer, even if opened while paused', () => {
  const b=match();
  b.run(`
    for(let i=0;i<=90;i++)bc.ring.record(battleTime-9+i/10,ships,()=>true,[]);
    declareWinner(0,"annihilation",battleTime);
    warClock.setRate(0);bc.endShownAt=0;
    let muted=false;bc.audio={freeze:on=>muted=on};
    afterFrame(1,1/30);frame(90000);
  `);
  const result=b.elements.get('bcEnd');
  assert.equal(result.hidden,false);
  assert.equal(b.run('muted'),true);
  assert.equal(b.run('battleTime-warT0'),47.4);
  result.querySelector('[data-end="replay"]').dispatch('click');
  assert.equal(result.hidden,true);
  assert.equal(b.run('warClock.paused'),false);
  assert.ok(b.run('replayState && replayState.t0<battleTime'));
  b.run('replayState.t=replayState.t1;frame(90034)');
  assert.equal(result.hidden,false);
  assert.equal(b.run('warClock.paused'),true);
  assert.equal(b.run('muted'),true);
  b.run('warClock.setRate(1)');
  result.querySelector('[data-end="close"]').dispatch('click');
  assert.equal(b.run('muted'),false);
  b.run('frame(90070)');
  assert.ok(b.run('battleTime-warT0>47.4&&battleTime-warT0<47.5'));
});
