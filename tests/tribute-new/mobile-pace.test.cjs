const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function start(options={}){
  const b=loadBattle({modules:true,coarse:true,width:390,height:844,...options});
  b.start(5,6,917,8);
  return b;
}

test('phones start at ¾× in either orientation, tablets and mouse windows at 1×',()=>{
  for(const [width,height,coarse,rate] of [[390,844,true,.75],[844,390,true,.75],[768,1024,true,1],[390,844,false,1]]){
    assert.equal(start({width,height,coarse}).run('warClock.rate'),rate);
  }
});

test('both pause buttons resume the selected pace and a new war forgets fast-forward',()=>{
  const b=start({interactive:true,userAgent:'A real browser'});
  const rates=b.elements.get('bcSpeed'),button=v=>rates.querySelectorAll('[data-rate]').find(el=>Number(el.dataset.rate)===v);
  const tap=v=>button(v).dispatch('click'),quick=()=>b.elements.get('quickPause').dispatch('click');
  function check(rate){
    assert.equal(b.run('warClock.rate'),rate);
    assert.equal(button(rate).getAttribute('aria-pressed'),'true');
    assert.equal(rates.querySelectorAll('[aria-pressed="true"]').length,1);
  }
  check(.75);tap(1);quick();check(0);tap(0);check(1);
  tap(4);tap(0);check(0);quick();check(4);
  b.start(5,6,918,8);
  check(.75);tap(0);check(0);tap(0);check(.75);
});

test('camera follows actual battle time at high refresh, half speed, and after dropped frames',()=>{
  const b=start();
  b.run('lastT=1;warClock.reduced=true;shakeView=()=>{};imagePipeline=()=>null');
  let wall=1000;
  for(const [hz,speed] of [[30,.75],[60,.75],[120,.75],[60,.5],[10,.75]]){
    const before=b.run('battleTime+battleAccumulator');
    b.run(`warClock.setRate(${speed});for(let i=1;i<=${hz};i++)frame(${wall}+i*1000/${hz})`);
    wall+=1000;
    const now=b.run('battleTime+battleAccumulator');
    if(hz===10)assert.ok(now-before<speed,'simulation capped its backlog');
    else assert.ok(Math.abs(now-before-speed)<1e-6,'battle speed at '+hz+' Hz');
    assert.ok(Math.abs(b.run('actionCamera.clock')-now)<1e-6,'camera speed at '+hz+' Hz');
  }
  // At the frame budget limit there can be a whole tick waiting to run.
  b.run('battleAccumulator=1/30;warClock.reduced=false;warClock.slowMo();togglePause()');
  const clocks=()=>b.run('JSON.stringify([battleTime,battleAccumulator,warClock.slowT,actionCamera.clock])');
  const paused=clocks();
  b.run(`frame(${wall}+100)`);
  assert.equal(clocks(),paused);
});

test('portrait camera eases through the arrival and slows a fast pursuit',()=>{
  const b=start();
  // Integrate horizontal travel at the center of the actual projection with
  // camera shake off, so changes to lens or viewport count toward the limit.
  const {opening,peak}=b.run(`(()=>{
    lastT=1;warClock.reduced=true;shakeView=()=>{};imagePipeline=()=>null;
    let previous=null,opening=0,peak=0;
    for(let i=1;i<=360;i++){
      frame(1000+i*1000/30);
      const [forward,right]=camBasis();
      const projection=Math.hypot(frameVP[0],frameVP[4],frameVP[8]);
      if(previous&&previous.shot===actionCamera.index){
        const step=Math.abs(V.dot(previous.forward,right)/V.dot(previous.forward,forward))*projection/2;
        if(i<=120)opening+=step;
        if(actionCamera.kind==='chase')peak=Math.max(peak,step*30);
      }
      previous={forward,shot:actionCamera.index};
    }
    return {opening,peak};
  })()`);
  assert.ok(opening>.02&&opening<.25,'opening travel was '+opening+' screen widths');
  // This pass previously travelled 2.39 screen widths per second. Preserve
  // target tracking through the crossing instead of imposing a hard turn cap.
  assert.ok(peak>0&&peak<2,'peak chase pan was '+peak+' widths per second');
});

test('replay and camera share one playback delta and both stop while paused',()=>{
  const b=start();
  b.run('replayState={t:0,t1:10,angle:0,focus:[0,0,0]};');
  const tick=()=>b.run('replayFrame(.1);replayCamera(replayState.frameDt);');
  tick();
  assert.ok(Math.abs(b.run('replayState.t')-.075)<1e-6);
  assert.ok(Math.abs(b.run('replayState.angle')-.009)<1e-6);
  b.run('togglePause()');
  const before=b.run('JSON.stringify([replayState.t,cam])');
  tick();
  assert.equal(b.run('JSON.stringify([replayState.t,cam])'),before);
});
