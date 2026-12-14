const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('iPhone helm accepts independent touches on a forged ship',async t=>{
  const b=loadBattle({interactive:true,coarse:true,width:390,height:844,modules:true,userAgent:'A real browser'});
  b.start(0,1,42,8);
  b.step(7);
  b.run('boardingSide=0;boardWhenReady();var own=ships[pilotId]');
  t.afterEach(()=>b.run('cancelFlightInput()'));
  const el=id=>b.elements.get(id);
  const stick=el('flightStick'),sky=el('gl'),fire=el('flightFire');
  const bind=key=>b.context.document.querySelector('[data-flight="'+key+'"]');
  const touch=(node,type,id,x=0,y=0)=>node.dispatch(type,{type,pointerId:id,clientX:x,clientY:y,pointerType:'touch'});
  const down=(node,id,x,y)=>touch(node,'pointerdown',id,x,y);
  const up=(node,id)=>touch(node,'pointerup',id);
  stick.getBoundingClientRect=()=>({left:12,top:600,width:100,height:100});
  assert.equal(b.run('pilotId'),b.run('own.id'));

  await t.test('sky drag owns its origin and ignores other fingers',()=>{
    down(sky,1,120,400);touch(sky,'pointermove',1,180,360);
    down(sky,2,310,420);touch(sky,'pointermove',2,10,800);up(sky,2);
    assert.equal(b.run('helmPointer.id'),1);
    assert.equal(b.run('helmPointer.x'),.6);
    assert.equal(b.run('helmPointer.y'),.4);
    touch(sky,'pointercancel',1);
    assert.equal(b.run('helmPointer.x+helmPointer.y'),0);
  });

  await t.test('the pad filters jitter, reaches full throw, and allows another thumb to fire',()=>{
    down(stick,3,64,650);
    assert.equal(b.run('helmPointer.x'),0);
    touch(stick,'pointermove',3,120,650);
    assert.equal(b.run('helmPointer.x'),1);
    assert.equal(b.run('helmPointer.y'),0);
    assert.ok(stick.hasPointerCapture(3));
    down(fire,4);down(fire,5);up(fire,4);
    assert.ok(fire.classList.contains('held'));
    assert.ok(b.run("keys.has(' ')"));
    b.step(.1);
    assert.ok(b.run('own.pilotYawRate>0'));
    up(fire,5);
    assert.equal(b.run("keys.has(' ')"),false);
    assert.equal(b.run('helmPointer.x'),1);
    up(stick,3);
    assert.equal(b.run('helmPointer.x'),0);
    assert.equal(fire.classList.contains('held'),false);
  });

  await t.test('a short tap is sampled once, while cancellation drops it immediately',()=>{
    const brake=bind('x');
    el('flightCruise').dispatch('click');
    assert.equal(el('flightCruise').getAttribute('aria-pressed'),'true');
    down(brake,6);touch(brake,'pointercancel',6);
    assert.equal(b.run('keys.size'),0);
    down(brake,7);up(brake,7);
    b.step(1/30);b.run('drawFlightHUD(battleTime)');
    assert.equal(b.run('own.pilotThrottle'),0);
    assert.equal(b.run('keys.size'),0);
    assert.equal(el('flightCruise').getAttribute('aria-pressed'),'false');
    assert.equal(el('flightThrottle').querySelector('span').textContent,'0%');
    down(bind('w'),8);b.step(.1);up(bind('w'),8);
    assert.ok(b.run('own.pilotThrottle>0'));
  });

  await t.test('hardware keyboard and held touches release independently',()=>{
    const boost=bind('shift');
    const key=type=>b.dispatch(type,{key:'Shift',target:sky,preventDefault(){}});
    key('keydown');down(boost,9);touch(boost,'pointercancel',9);
    assert.ok(b.run("keys.has('shift')"));
    down(boost,10);key('keyup');
    assert.ok(b.run("keys.has('shift')"));
    touch(boost,'lostpointercapture',10);
    assert.equal(b.run('keys.size'),0);
  });

  await t.test('a second finger can toggle cruise while the first holds the stick',()=>{
    down(stick,1,100,650);
    const cruise=el('flightCruise');
    cruise.dispatch('pointerup',{pointerId:2,pointerType:'touch',isPrimary:false});
    assert.equal(cruise.getAttribute('aria-pressed'),'true');
    assert.equal(b.run('helmPointer.id'),1);
    assert.equal(b.run('helmPointer.x'),1);
    // An ordinary tap supplies its own click after pointerup.
    cruise.dispatch('pointerup',{pointerId:3,pointerType:'touch',isPrimary:true});
    cruise.dispatch('click');
    assert.equal(cruise.getAttribute('aria-pressed'),'false');
  });

  await t.test('the heading tracks the nose during drift and damage changes the hull gauge',()=>{
    b.run(`own.bodyQ=ArmadaBattleAI.Attitude.fromAngles(Math.PI/2);own.yaw=0;
      own.hp=own.hpMax*.2;flightFrameAt=0;drawFlightHUD(battleTime);`);
    assert.equal(el('flightHeading').textContent,'090°');
    assert.equal(el('flightHull').querySelector('span').textContent,'20%');
    assert.ok(el('flightHull').classList.contains('critical'));
  });

  await t.test('focus loss, rotation and autopilot cancel all held input and pending taps',()=>{
    for(const event of ['blur','orientationchange','autopilot']){
      down(stick,11,60,600);down(fire,12);down(bind('q'),13);up(bind('q'),13);
      if(event==='autopilot')el('flightExit').dispatch('click');
      else b.dispatch(event);
      assert.ok(b.run('helmPointer.id===null&&keys.size===0&&flightTaps.size===0'));
      assert.ok(!stick.hasPointerCapture(11)&&!fire.hasPointerCapture(12));
      assert.ok(!fire.classList.contains('held'));
    }
    assert.equal(b.run('pilotId'),null);
    assert.equal(el('cockpitHud').hidden,true);
  });
});
