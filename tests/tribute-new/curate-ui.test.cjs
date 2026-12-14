const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {loadBattle}=require('./headless-battle.cjs');
const html=fs.readFileSync(path.join(__dirname,'../../armada-war-tribute-new.html'),'utf8');
const setup=()=>loadBattle({modules:true,interactive:true,userAgent:'A real browser'});

test('startup offers Curate War without forging a background battle',()=>{
 const b=setup();assert.equal(b.run('ships.length'),0);assert.equal(b.run('warT0'),Infinity);assert.equal(b.run('perFleet'),600);
 assert.equal(b.elements.get('warMenu').hidden,false);
 assert.equal(b.elements.get('body').activeElement.id,'menuCurate');
 b.elements.get('menuCurate').dispatch('click');
 assert.ok(b.elements.get('pick').classList.contains('on'));assert.equal(b.elements.get('warMenu').hidden,true);
 const fleets=Array.from(b.run('RACE_DEFS.map(r=>r.name)'));
 assert.equal(fleets.length,26);
 for(const [id,start] of [['pickA',1],['pickB',1],['allyA',2],['allyB',2]]){
   assert.deepEqual(Array.from(b.elements.get(id).children).slice(start).map(o=>o.textContent),fleets,id);
 }
 assert.equal((html.match(/id="bCurate"/g)||[]).length,1);assert.equal((html.match(/id="vol_music"/g)||[]).length,1);
 assert.doesNotMatch(html,/mission(?:Pick|Kind|Dock|Toggle|Panel|Plot)|bcObjective|bcPlan|menuCosmos|assets\/tribute\/map\.js|Explore galaxy|First fleet opening|Second fleet opening/);
 assert.deepEqual(b.elements.get('pick').querySelectorAll('select').map(e=>e.id),['pickA','pickB','allyA','allyB']);
});

test('curated fleet and ally selections are used by the actual war setup',()=>{
 const b=setup();b.elements.get('menuCurate').dispatch('click');
 for(const [id,value] of [['pickA','5'],['pickB','10'],['allyA','-1'],['allyB','-1']]){
  const e=b.elements.get(id);e.value=value;e.dispatch('change');
 }
 assert.deepEqual(Array.from(b.run('pickMain')),[5,10]);assert.deepEqual(Array.from(b.run('pickAlly')),[-1,-1]);
 b.run('setFleetSize(50,false)');b.elements.get('pickGo').dispatch('click');b.flush();
 assert.ok(b.run('ships.length')>0);assert.deepEqual(Array.from(b.run('sideRace')),[5,10]);
 assert.equal(b.run('battleAI.story.objective.kind'),'ANNIHILATE');
 assert.ok(!b.elements.get('body').classList.contains('noui'),'primary controls stay available');
 assert.ok(!b.elements.get('pick').classList.contains('on'));assert.ok(!b.elements.get('body').classList.contains('menu-start'));
});

test('quick pause restores the selected speed and sound restores the chosen volume',()=>{
 const b=setup();b.start(0,1,42,8);b.run('setRate(2)');const pause=b.elements.get('quickPause');
 pause.dispatch('click');assert.equal(b.run('warClock.rate'),0);assert.equal(pause.textContent,'Resume');
 pause.dispatch('click');assert.equal(b.run('warClock.rate'),2);assert.equal(pause.textContent,'Pause');
 b.run('bc.audio={volumes:()=>({master:window.testVolume,sfx:.8,engines:.8}),setVolume:(k,v)=>{if(k==="master")window.testVolume=v;}};window.testVolume=.43');
 const mute=b.elements.get('quickMute');mute.dispatch('click');assert.equal(b.run('window.testVolume'),0);assert.equal(mute.textContent,'Sound off');
 mute.dispatch('click');assert.equal(b.run('window.testVolume'),.43);assert.equal(mute.textContent,'Sound on');
 const details=b.elements.get('showBattleDetails');details.checked=true;details.dispatch('change');assert.ok(b.elements.get('body').classList.contains('battle-details'));
});

test('closing the first curator returns to the title, while closing during a war preserves it',()=>{
 const b=setup();b.run('openPicker();closePicker()');assert.equal(b.elements.get('warMenu').hidden,false);
 b.start(0,1,42,8);b.run('openPicker();closePicker()');assert.ok(!b.elements.get('pick').classList.contains('on'));
 assert.equal(b.elements.get('body').activeElement.id,'bCurate');assert.ok(b.run('ships.length')>0);
});


test('keyboard activation and menu Tab remain native, and Space restores the prior speed',()=>{
 const b=setup();let prevented=false;
 b.dispatch('keydown',{key:' ',code:'Space',target:b.elements.get('menuCurate'),preventDefault:()=>{prevented=true;}});
 assert.equal(prevented,false,'Space activates the focused button normally');assert.equal(b.run('warClock.rate'),1);
 b.run('openPicker();COSMOS={key(){throw Error("Galaxy must not capture menu Tab");}}');
 b.dispatch('keydown',{key:'Tab',code:'Tab',target:b.elements.get('pickBack'),preventDefault:()=>{prevented=true;}});
 b.run('COSMOS=null;closePicker();setRate(2)');
 for(const key of [' ','g','w','b'])b.dispatch('keydown',{key,code:key===' '?'Space':key,target:b.elements.get('body'),preventDefault(){}});
 assert.equal(b.run('warClock.rate'),2,'the title does not accept battle hotkeys');
 assert.equal(b.run('ships.length'),0);assert.equal(b.run('keys.size'),0);assert.equal(b.elements.get('warMenu').hidden,false);
 b.start(0,1,42,8);b.run('setRate(2)');
 b.dispatch('keydown',{key:' ',code:'Space',target:b.elements.get('body'),preventDefault(){}});assert.equal(b.run('warClock.rate'),0);
 b.dispatch('keydown',{key:' ',code:'Space',target:b.elements.get('body'),preventDefault(){}});assert.equal(b.run('warClock.rate'),2);
});
