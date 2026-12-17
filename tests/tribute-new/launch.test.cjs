const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
const page=()=>loadBattle({modules:true,interactive:true,userAgent:'A real browser'});

test('links round-trip random slots and reject partial, unbounded or invalid battles',()=>{
  const b=page();
  for(const code of ['4294967295,24,-1,2,-2,-1','77,45,23,24,25,-1,24','1337,40,25,23,-1,-1,23','42,24,26,27,-1,-1','88,36,23,6,26,27,27']){
    assert.equal(b.run(`dealCode(readDeal("${code}"))`),code);
  }
  for(const bad of ['','0,1','0,0,0,1,-2,-1','1,601,0,1,0,0','4294967296,50,1,2,3,4',
    '1,50,0,28,0,1','1,50,-2,0,0,1','1,50,0,1,-3,2','1,50,1,2,3,4onclick','1,50,0,1,-2,-2,28']){
    assert.equal(b.run(`readDeal("${bad}")`),null);
  }
});

test('restart uses the initial seeded muster even after editing the fleet picker',()=>{
  const b=page();
  const signature=()=>b.run('JSON.stringify([sideRace,ships.map(s=>[s.seed,s.delay,s.side])])');
  b.run('playDeal(readDeal("117,8,-1,1,-2,-1"))');
  assert.equal(b.elements.get('muster').hidden,false);
  b.flush();
  assert.equal(b.elements.get('muster').hidden,true);
  const first=signature();
  b.run('pickMain[0]=3;pickAlly[0]=4;setFleetSize(50,false)');
  b.elements.get('restartBattle').dispatch('click');b.flush();
  assert.equal(signature(),first);
  assert.equal(b.run('dealCode(currentDeal)'),'117,8,-1,1,-2,-1');
});

test('pilot launch waits for arrival on the chosen side and hands control back only once',()=>{
  const b=page();
  b.run('perFleet=8;warSeed=42;pickMain=[0,1];startWar(false,1)');
  b.flush();
  b.run('boardWhenReady()');assert.equal(b.run('pilotId'),null);
  b.step(7);
  b.run('boardWhenReady()');
  assert.equal(b.run('ships[pilotId]?.side'),1);
  assert.equal(b.run('ships[pilotId].grace'),false);
  b.run('leaveHelm();boardWhenReady()');
  assert.equal(b.run('pilotId'),null);
});

test('an even match preserves the first fleet and auto quality respects manual overrides',()=>{
  const b=page();
  assert.equal(b.run('pickMain=[0,1];dealMatch(true);pickMain[0]'),0);
  assert.ok(b.run('pickMain[1]>1'));
  b.run('setQuality("high")');
  assert.equal(b.run('qualityProbe'),null);
  b.run('setQuality("auto");qualityProbe.frames=Array(60).fill(80);qualityProbe.from=1;finishQualityProbe(4)');
  assert.equal(b.run('qualityTier'),'medium');
  assert.equal(b.elements.get('qualitySel').value,'auto');
});

test('touchend recovers blocked audio without a second download and muted taps stay silent',()=>{
  const b=page();
  b.run(`var loads=0,taps=0,master=.8,cues=0;
    Object.defineProperty(navigator,"audioSession",{value:{type:"auto"}});
    bc.audio={unlocked:false,running:false,state:"locked",volumes:()=>({master}),
      setVolume:(key,v)=>master=v,ui:k=>{if(k==="confirm")cues++;},loadSamples:()=>loads++,
      unlock(){this.unlocked=true;this.running=++taps>=2;this.state=this.running?"running":"suspended";}};`);
  b.dispatch('pointerdown',{});
  assert.equal(b.run('bc.audio.running'),false);
  assert.equal(b.elements.get('quickMute').textContent,'Enable sound');
  b.dispatch('touchend',{});
  assert.equal(b.run('bc.audio.running'),true);
  assert.equal(b.run('navigator.audioSession.type'),'playback');
  assert.equal(b.run('loads'),1);
  b.elements.get('quickMute').dispatch('click');
  b.dispatch('touchend',{});
  assert.equal(b.run('master'),0);
  assert.equal(b.run('navigator.audioSession.type'),'auto');
  b.elements.get('soundTest').dispatch('click');
  assert.equal(b.run('master'),.8);
  assert.equal(b.run('cues'),1);
});

test('old mission and opening links keep fleets and crew, while AI chooses both tactics',async()=>{
  const code='1101,8,5,6,-1,-1';
  const b=loadBattle({modules:true,interactive:true,userAgent:'A real browser',
    search:'?battle='+code+'&follow=5&crew=99,1&objective=CONVOY&escort=2&plan=HOLD,HOLD'});
  b.flush();
  assert.equal(b.run('followRace'),5);
  assert.equal(b.run('dealCode(currentDeal)'),code);
  assert.equal(b.run('battleAI.story.objective.kind'),'ANNIHILATE');
  assert.ok(b.run('ships.every(s=>!s.convoy)'));
  assert.ok(b.run('!battleAI.story.env.force.plans'));
  let url;
  b.context.navigator.clipboard={writeText:async value=>{url=value;}};
  await b.run("copyDeal(document.getElementById('copyBattle'))");
  assert.equal(url,'http://localhost/?battle='+code+'&crew=99,1');
  b.run('battleAI.story.objectiveShare=()=>{throw Error("No mission scoring")};updateHud(1,battleTime)');
  b.step(1);
  assert.ok(b.run("!bc.log.events.some(e=>e.type==='warPlan')"));
});

test('losing a flagship does not end the war until the last opposing ship falls',()=>{
  const b=page();
  b.start(0,1,42,8);
  b.run('endIntro();battleTime=warT0+10;kill(ships[battleAI.story.sides[1].flag],battleTime)');
  assert.equal(b.run('winner'),null);
  b.run('for(const s of ships)if(!s.dead&&s.side===1)kill(s,battleTime)');
  assert.equal(b.run('winner'),0);
  assert.equal(b.run('winReason'),'annihilation');
  assert.equal(b.run('counts[1]'),0);
});
