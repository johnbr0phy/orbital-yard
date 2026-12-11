const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

const pointer=(b,type,id,x,y)=>b.elements.get('gl').dispatch(type,{pointerId:id,clientX:x,clientY:y,pointerType:'touch'});
const tap=(b,x,y,id=1)=>{pointer(b,'pointerdown',id,x,y);pointer(b,'pointerup',id,x,y);};
const key=(b,value,target=b.elements.get('body'))=>{
 const e={key:value,code:value===' '?'Space':value,target,repeat:false,preventDefault(){this.defaultPrevented=true;}};
 b.dispatch('keydown',e);return e;
};
const optionsSummary=b=>b.elements.get('battleOptions').querySelector('summary');
const openOptions=b=>optionsSummary(b).dispatch('click');
const state=b=>b.run('JSON.stringify({genId,warSeed,rate:warClock.rate,palI,sel,watchMode,cam,keys:[...keys]})');

function setup(renderer){
 const b=loadBattle({renderer,modules:true,interactive:true,userAgent:'A real browser',coarse:true,width:390,height:844});
 b.start(0,1,42,8);
 // One real forged fighter in front of the camera gives a known hit and miss
 // without mocking pickShip, select, or the input handlers under test.
 b.run(`endIntro();var menuShip=ships.find(s=>!s.hulls&&s.slen<100);
  for(const s of ships)s.dead=s!==menuShip;
  menuShip.dead=false;menuShip.arr=true;menuShip.grace=false;
  menuShip.x=1000;menuShip.y=menuShip.z=0;pilotId=null;sel=null;orb=null;
  watchMode='broadcast';cam.ex=cam.ey=cam.ez=cam.yaw=cam.pitch=0;`);
 assert.equal(b.run('pickShip(195,422)'),b.run('menuShip.id'));
 assert.equal(b.run('pickShip(8,8)'),null);
 return b;
}

for(const renderer of ['native','three']){
 test(`${renderer}: empty mobile taps and small finger jitter preserve broadcast`,()=>{
  const b=setup(renderer),before=state(b);
  pointer(b,'pointerdown',1,8,8);pointer(b,'pointermove',1,10,9);pointer(b,'pointerup',1,10,9);
  assert.equal(state(b),before);
  assert.equal(b.run('ptrs.size'),0);assert.equal(b.run('pdown'),null);
 });

 test(`${renderer}: mobile taps select a real ship and empty space clears selection`,()=>{
  const b=setup(renderer);tap(b,195,422);
  assert.equal(b.run('sel'),b.run('menuShip.id'));assert.equal(b.run('watchMode'),'follow');
  assert.equal(b.run('orb.chase'),true);assert.equal(b.elements.get('card').style.display,'block');
  tap(b,8,8);
  assert.equal(b.run('sel'),null);assert.equal(b.run('orb'),null);assert.equal(b.run('watchMode'),'free');
 });

 test(`${renderer}: deliberate drag and pinch still enter the free camera`,()=>{
  const b=setup(renderer);
  pointer(b,'pointerdown',1,8,8);assert.equal(b.run('watchMode'),'broadcast');
  pointer(b,'pointermove',1,40,20);
  assert.equal(b.run('watchMode'),'free');assert.notEqual(b.run('cam.yaw'),0);
  pointer(b,'pointerup',1,40,20);assert.equal(b.run('sel'),null);
  b.run("watchMode='broadcast';cam.ex=cam.ey=cam.ez=cam.yaw=cam.pitch=0;");
  pointer(b,'pointerdown',2,80,200);pointer(b,'pointerdown',3,160,200);
  assert.equal(b.run('watchMode'),'broadcast','two fingers alone do not abandon broadcast');
  pointer(b,'pointermove',3,220,200);
  assert.equal(b.run('watchMode'),'free');assert.notEqual(b.run('cam.ex'),0);
  pointer(b,'pointerup',3,220,200);pointer(b,'pointerup',2,80,200);
  assert.equal(b.run('sel'),null);assert.equal(b.run('ptrs.size'),0);assert.equal(b.run('pinch0'),null);
 });

 test(`${renderer}: each overlay cancels gestures and blocks background controls`,()=>{
  const b=setup(renderer),canvas=b.elements.get('gl');
  const overlays=[
   ['curator',()=>b.elements.get('bCurate').dispatch('click'),()=>b.elements.get('pick').classList.contains('on')],
   ['options',()=>openOptions(b),()=>b.elements.get('battleOptions').open],
   ['help',()=>key(b,'?'),()=>!b.elements.get('bcHelp').hidden],
   ['result',()=>b.run('winner=0;bc.endShownAt=0;afterFrame(20,1/30)'),()=>!b.elements.get('bcEnd').hidden]
  ];
  for(const [name,open,visible] of overlays){
   pointer(b,'pointerdown',1,80,200);pointer(b,'pointerdown',2,160,200);
   b.run("keys.add('w');keys.add(' ')");assert.equal(canvas.hasPointerCapture(1),true);
   open();assert.equal(visible(),true,name);
   assert.equal(b.run('keys.size'),0,name);assert.equal(b.run('ptrs.size'),0,name);
   assert.equal(b.run('pdown'),null,name);assert.equal(b.run('pinch0'),null,name);
   assert.equal(canvas.hasPointerCapture(1),false,name);assert.equal(canvas.hasPointerCapture(2),false,name);
   const before=state(b);
   tap(b,195,422,3);
   pointer(b,'pointerdown',4,8,8);pointer(b,'pointermove',4,180,180);pointer(b,'pointerup',4,180,180);
   canvas.dispatch('wheel',{deltaY:160});
   for(const k of ['g','b','p',' ','w','n','1'])key(b,k);
   assert.equal(state(b),before,`${name} owns input`);assert.equal(visible(),true,name);
   assert.equal(key(b,'Escape').defaultPrevented,true,name);assert.equal(visible(),false,name);
   pointer(b,'pointerup',1,195,422);pointer(b,'pointerup',2,195,422);
   assert.equal(b.run('sel'),null,`${name} cancelled the pending pick`);
  }
 });

 test(`${renderer}: opening a menu releases helm capture and clears steering and firing`,()=>{
  const b=setup(renderer),canvas=b.elements.get('gl');tap(b,195,422);b.run("setWatchView('fly')");
  pointer(b,'pointerdown',7,80,200);pointer(b,'pointermove',7,140,140);key(b,'w',canvas);key(b,' ',canvas);
  assert.equal(canvas.hasPointerCapture(7),true);assert.equal(b.run('helmPointer.x'),.6);assert.equal(b.run("keys.has(' ')"),true);
  b.elements.get('bCurate').dispatch('click');
  assert.equal(canvas.hasPointerCapture(7),false);assert.equal(b.run('helmPointer.id'),null);
  assert.equal(b.run('helmPointer.x'),0);assert.equal(b.run('helmPointer.y'),0);assert.equal(b.run('keys.size'),0);
  pointer(b,'pointermove',7,180,100);key(b,' ',canvas);
  assert.equal(b.run('helmPointer.x'),0);assert.equal(b.run('keys.size'),0);
  b.elements.get('pickBack').dispatch('click');pointer(b,'pointerup',7,195,422);
  assert.equal(b.run('pilotId'),b.run('menuShip.id'),'closing the menu preserves the piloted ship');
 });

 test(`${renderer}: Options closes from its button, summary, scrim, camera choice and Escape on a slider`,()=>{
  const b=setup(renderer),options=b.elements.get('battleOptions'),scrim=b.elements.get('menuBackdrop');
  const closed=()=>{assert.equal(options.open,false);assert.equal(scrim.hidden,true);};
  openOptions(b);assert.equal(options.open,true);assert.equal(scrim.hidden,false);
  b.elements.get('optionsClose').dispatch('click');closed();assert.equal(b.context.document.activeElement,optionsSummary(b));
  openOptions(b);optionsSummary(b).dispatch('click');closed();
  openOptions(b);scrim.dispatch('click');closed();
  openOptions(b);options.querySelector('[data-view="all"]').dispatch('click');closed();assert.equal(b.run('watchMode'),'all');
  openOptions(b);const slider=b.elements.get('vol_master');slider.focus();
  assert.equal(key(b,'Escape',slider).defaultPrevented,true);closed();assert.equal(b.context.document.activeElement,optionsSummary(b));
 });

 test(`${renderer}: Help closes from its button, backdrop, Escape and the question-mark shortcut`,()=>{
  const b=setup(renderer),help=b.elements.get('bcHelp');
  openOptions(b);b.elements.get('bcHelpBtn').dispatch('click');
  assert.equal(b.elements.get('battleOptions').open,false);assert.equal(help.hidden,false);
  assert.equal(b.context.document.activeElement,b.elements.get('bcHelpClose'));
  b.elements.get('bcHelpClose').dispatch('click');assert.equal(help.hidden,true);assert.equal(b.context.document.activeElement,optionsSummary(b));
  key(b,'?');assert.equal(help.hidden,false);assert.equal(key(b,'?').defaultPrevented,true);assert.equal(help.hidden,true);
  key(b,'?');assert.equal(key(b,'Escape').defaultPrevented,true);assert.equal(help.hidden,true);
  key(b,'?');help.dispatch('click');assert.equal(help.hidden,true);
 });

 test(`${renderer}: curator Close, scrim and Escape on a fleet select preserve the active war`,()=>{
  const b=setup(renderer),before=b.run('JSON.stringify({genId,warSeed,sideRace,ids:ships.map(s=>s.id)})');
  const closeActions=[()=>b.elements.get('pickBack').dispatch('click'),()=>b.elements.get('pick').dispatch('click'),()=>key(b,'Escape',b.elements.get('pickA'))];
  for(const close of closeActions){
   b.elements.get('bCurate').dispatch('click');const fleet=b.elements.get('pickA');fleet.value='5';fleet.dispatch('change');fleet.focus();
   close();assert.equal(b.elements.get('pick').classList.contains('on'),false);
   assert.equal(b.run('JSON.stringify({genId,warSeed,sideRace,ids:ships.map(s=>s.id)})'),before);
   assert.equal(b.context.document.activeElement,b.elements.get('bCurate'));assert.equal(b.elements.get('warMenu').hidden,true);
  }
 });

 test(`${renderer}: results wait for menus, Close stays closed and new battles clear pending results`,()=>{
  const b=setup(renderer),result=b.elements.get('bcEnd');
  b.elements.get('bCurate').dispatch('click');b.run('winner=0;bc.endShownAt=0;afterFrame(20,1/30)');
  assert.equal(b.elements.get('pick').classList.contains('on'),true);assert.equal(result.hidden,true);assert.equal(b.run('bc.endDone'),false);
  b.elements.get('pickBack').dispatch('click');b.run('afterFrame(21,1/30)');
  assert.equal(result.hidden,false);assert.equal(b.run('bc.endDone'),true);
  result.querySelector('[data-end="close"]').dispatch('click');b.run('afterFrame(22,1/30)');
  assert.equal(result.hidden,true);assert.equal(b.elements.get('body').classList.contains('ending'),false);assert.equal(b.context.document.activeElement,b.elements.get('bCurate'));
  openOptions(b);b.run('showEndCard();afterFrame(23,1/30)');
  assert.equal(result.hidden,true);assert.equal(b.elements.get('battleOptions').open,true);assert.equal(b.run('bc.afterReplayCard'),true);
  b.elements.get('optionsClose').dispatch('click');b.run('afterFrame(24,1/30)');
  assert.equal(result.hidden,false);assert.equal(b.run('bc.afterReplayCard'),false);
  result.querySelector('[data-end="close"]').dispatch('click');b.run('afterFrame(25,1/30)');assert.equal(result.hidden,true,'a consumed result request cannot reopen it');
  openOptions(b);b.run('showEndCard()');assert.equal(b.run('bc.afterReplayCard'),true);
  b.start(0,1,43,8);
  assert.equal(b.run('bc.afterReplayCard'),false);assert.equal(b.run('winner'),null);assert.equal(result.hidden,true);
  b.run('winner=0;bc.endShownAt=0;showEndCard()');
  assert.equal(result.hidden,false);assert.equal(b.run('bc.endDone'),true,'a replay-triggered result consumes the automatic result too');
  result.querySelector('[data-end="close"]').dispatch('click');b.run('afterFrame(100,1/30)');assert.equal(result.hidden,true);
 });
}

test('native: long presses, coalesced swipes and clear-screen taps leave the director in charge',()=>{
 const b=setup('native'),canvas=b.elements.get('gl');
 const gesture=(x,y,ms)=>{
  canvas.dispatch('pointerdown',{pointerId:1,clientX:x,clientY:y,pointerType:'touch',timeStamp:100});
  canvas.dispatch('pointerup',{pointerId:1,clientX:195,clientY:422,pointerType:'touch',timeStamp:100+ms});
  assert.equal(b.run('sel'),null);
  assert.equal(b.run('watchMode'),'broadcast');
 };
 gesture(195,422,700);
 gesture(100,210,100);
 b.run('setNoUi(true)');
 gesture(195,422,90);
 assert.ok(b.elements.get('body').classList.contains('uiPeek'));
 b.elements.get('uiBack').dispatch('click');
 tap(b,195,422);
 assert.equal(b.run('sel'),b.run('menuShip.id'));
});
