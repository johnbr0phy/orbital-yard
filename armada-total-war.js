import {createWarRenderer} from './armada-total-war-render.js?v=capital-breakup-1';

const fleets=globalThis.ArmadaTotalWarFleets;
const {SnapshotStore,SessionState,nearestShips,audibleEvents,FrameRateSampler,QualityGovernor}=globalThis.ArmadaTotalWarState;
const PER_FLEET=600,COUNT=fleets.length*PER_FLEET,STRIDE=16;
const $=id=>document.getElementById(id),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const canvas=$('battle'),session=new SessionState(),snapshots=new SnapshotStore(COUNT);
const number=new Intl.NumberFormat('en-US');
const narrow=matchMedia('(max-width: 620px), (pointer: coarse)').matches;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const governor=new QualityGovernor(narrow?1:2);
const frameSampler=new FrameRateSampler();
let renderer=null,worker=null,failed=false,started=false,frameRate=0;
let lastFrame=performance.now(),nextHud=0,nextAudioSelection=0,nextPrepare=0,nextFocus=0;
let selectedFleet=-1,cameraMode='action',manualUntil=0,lastPrepareKey='',toastUntil=0;
let breakupFocus=null,nextBreakupTime=0;
let audio=null,audioLoaded=false,engineSelection=[],activeBeams=[];
let seed=randomSeed(),lastStats={},snapshotMessages=0;
const camera={eye:[0,0,0],target:[3950,0,540],desiredTarget:[3950,0,540],
  yaw:.65,pitch:.24,radius:1300,desiredRadius:1300};
const fleetRows=[];
const flightKeys=new Set(),flightCodes=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE']);

function randomSeed(){const values=new Uint32Array(1);crypto.getRandomValues(values);return values[0]||1;}
function toast(message){$('toast').textContent=message;$('toast').hidden=false;toastUntil=performance.now()+4200;}
function showError(message){
  failed=true;worker?.postMessage({type:'pause'});audio?.suspend();
  $('loading').hidden=false;$('loadingMessage').textContent=message;
  $('loader').hidden=true;$('retry').hidden=false;
}
function syncSession(){
  if(worker)worker.postMessage({type:session.paused?'pause':'resume'});
  if(audio){if(session.audible)audio.resume();else audio.suspend();}
  $('pauseBattle').textContent=session.userPaused?'Resume':'Pause';
  $('pauseBattle').setAttribute('aria-pressed',String(session.userPaused));
  $('pauseBattle').setAttribute('aria-label',session.userPaused?'Resume battle':'Pause battle');
  $('toggleSound').textContent=session.sound?'Sound on':'Sound off';
  $('toggleSound').setAttribute('aria-pressed',String(session.sound));
  $('toggleSound').setAttribute('aria-label',session.sound?'Mute sound':'Enable sound');
  $('liveDot').style.opacity=session.paused?'.3':'1';
  frameSampler.reset();lastFrame=performance.now();nextHud=0;
}

function setCameraMode(mode,fleet=-1){
  breakupFocus=null;cameraMode=mode;selectedFleet=fleet;manualUntil=0;
  $('actionView').setAttribute('aria-pressed',String(mode==='action'));
  $('overviewView').setAttribute('aria-pressed',String(mode==='overview'));
  if(mode==='free'){
    camera.desiredTarget.splice(0,3,...camera.target);
    camera.desiredRadius=camera.radius;
  }else if(mode==='overview'){
    camera.desiredTarget[0]=camera.desiredTarget[1]=camera.desiredTarget[2]=0;
    camera.desiredRadius=15000;camera.pitch=.83;
  }else{
    camera.desiredRadius=1300;camera.pitch=.24;
    const angle=((fleet<0?0:fleet)+.5)*Math.PI*2/fleets.length;
    camera.desiredTarget[0]=Math.cos(angle)*4000;camera.desiredTarget[1]=0;camera.desiredTarget[2]=Math.sin(angle)*4000;
    camera.yaw=angle+.5;
    nextFocus=performance.now()+(fleet<0?2500:500);
  }
  syncCameraCaption();
  fleetRows.forEach((row,index)=>row.button.setAttribute('aria-pressed',String(index===fleet)));
}
function syncCameraCaption(){
  if(breakupFocus){
    $('cameraTitle').textContent=fleets[breakupFocus.event.fleet].short+' capital';
    $('cameraSubtitle').textContent='Hull breaking apart';
    return;
  }
  if(cameraMode==='free'){
    $('cameraTitle').textContent='Free flight';
    $('cameraSubtitle').textContent='WASD to fly · Q/E down/up · Shift to boost';
    return;
  }
  $('cameraTitle').textContent=cameraMode==='overview'?'The whole war':selectedFleet<0?'In the crossfire':fleets[selectedFleet].short+' in battle';
  $('cameraSubtitle').textContent=cameraMode==='overview'?'23 fleets. One battlefield.':selectedFleet<0?'Every fleet is in this fight.':'Following the nearest fighting.';
}
function releaseBreakup(manual){
  if(!breakupFocus)return;
  if(manual){
    camera.desiredTarget.splice(0,3,...camera.target);
    camera.desiredRadius=camera.radius;
  }else{
    camera.desiredRadius=breakupFocus.returnRadius;
    nextFocus=0;
  }
  breakupFocus=null;syncCameraCaption();
}
function updateCamera(dt,now,sceneTime=snapshots.time){
  if(breakupFocus){
    const event=breakupFocus.event,age=Math.max(0,sceneTime-event.time);
    if(reducedMotion.matches)releaseBreakup(true);
    else if(age>=event.duration)releaseBreakup(false);
    else for(let axis=0;axis<3;axis++){
      camera.desiredTarget[axis]=event.from[axis]+(event.velocity?.[axis]||0)*age;
    }
  }
  if(cameraMode==='free'){
    const forward=Number(flightKeys.has('KeyW'))-Number(flightKeys.has('KeyS'));
    const right=Number(flightKeys.has('KeyD'))-Number(flightKeys.has('KeyA'));
    const up=Number(flightKeys.has('KeyE'))-Number(flightKeys.has('KeyQ'));
    const cy=Math.cos(camera.yaw),sy=Math.sin(camera.yaw),cp=Math.cos(camera.pitch);
    const movement=[-cy*cp*forward+sy*right,-Math.sin(camera.pitch)*forward+up,-sy*cp*forward-cy*right];
    const length=Math.hypot(...movement);
    if(length>0){
      const boost=flightKeys.has('ShiftLeft')||flightKeys.has('ShiftRight');
      const speed=clamp(camera.radius*.65,300,6000)*(boost?3:1)*dt/length;
      for(let axis=0;axis<3;axis++){
        camera.target[axis]+=movement[axis]*speed;
        camera.desiredTarget[axis]+=movement[axis]*speed;
      }
    }
  }
  const panTime=breakupFocus ? .45 : .9;
  const blend=1-Math.exp(-dt/panTime),zoomBlend=1-Math.exp(-dt/.65);
  for(let axis=0;axis<3;axis++)camera.target[axis]+=(camera.desiredTarget[axis]-camera.target[axis])*blend;
  camera.radius+=(camera.desiredRadius-camera.radius)*zoomBlend;
  if(cameraMode==='overview'&&now>manualUntil)camera.yaw+=dt*.012;
  camera.pitch=clamp(camera.pitch,-1.25,1.25);
  const flat=Math.cos(camera.pitch)*camera.radius;
  camera.eye[0]=camera.target[0]+Math.cos(camera.yaw)*flat;
  camera.eye[1]=camera.target[1]+Math.sin(camera.pitch)*camera.radius;
  camera.eye[2]=camera.target[2]+Math.sin(camera.yaw)*flat;
}
function directCamera(events,now){
  if(cameraMode!=='action'||now<manualUntil||pointers.size||session.paused||breakupFocus)return;
  // A nearby capital can interrupt an ordinary shot without crossing the
  // battlefield. Keep the current viewing angle and ease toward its wreck.
  const sceneTime=snapshots.time;
  if(selectedFleet<0&&!reducedMotion.matches&&sceneTime>=nextBreakupTime){
    let nearest=Math.min(1000,camera.radius*.65),capital=null;
    for(const event of events||[]){
      if(event.type!=='death'||event.kind!==2||!fleets[event.fleet]||!event.from||!(event.duration>0))continue;
      const age=sceneTime-event.time;
      if(!(age>=0&&age<Math.min(.45,event.duration)))continue;
      const distance=Math.hypot(event.from[0]-camera.target[0],event.from[1]-camera.target[1],event.from[2]-camera.target[2]);
      if(distance<nearest){nearest=distance;capital=event;}
    }
    if(capital){
      breakupFocus={event:capital,returnRadius:camera.desiredRadius};
      camera.desiredRadius=clamp(capital.size*2.7,520,1100);
      nextBreakupTime=sceneTime+18;syncCameraCaption();return;
    }
  }
  if(now<nextFocus)return;
  let choice=null,best=-Infinity;
  for(const event of events||[]){
    if(!event.from||event.type!=='shot'&&event.type!=='death')continue;
    if(selectedFleet>=0&&event.fleet!==selectedFleet)continue;
    if(selectedFleet<0&&sceneTime<nextBreakupTime&&event.type==='death')continue;
    if(event.type==='death'&&sceneTime-event.time>=event.duration)continue;
    const distance=Math.hypot(event.from[0]-camera.target[0],event.from[1]-camera.target[1],event.from[2]-camera.target[2]);
    if(selectedFleet<0&&distance>2800)continue;
    const score=(event.type==='death'?900:0)+(event.kind||0)*160-distance;
    if(score>best){choice=event;best=score;}
  }
  if(!choice)return;
  const to=choice.to||choice.from,span=Math.hypot(to[0]-choice.from[0],to[1]-choice.from[1],to[2]-choice.from[2]);
  const fraction=span<2200?.3:0;
  for(let axis=0;axis<3;axis++)camera.desiredTarget[axis]=choice.from[axis]+(to[axis]-choice.from[axis])*fraction;
  nextFocus=now+10000;
}

function makeFleetList(){
  for(const fleet of fleets){
    const button=document.createElement('button');button.type='button';button.className='fleet-row';
    button.style.setProperty('--fleet',`rgb(${fleet.beam.map(c=>Math.round(c*255)).join(' ')})`);
    button.setAttribute('aria-pressed','false');button.setAttribute('aria-label',`Follow ${fleet.short}`);
    const dot=document.createElement('span');dot.className='fleet-dot';dot.setAttribute('aria-hidden','true');
    const name=document.createElement('span');name.className='fleet-name';name.textContent=fleet.short;
    const count=document.createElement('span');count.className='fleet-count';count.textContent='600';
    button.append(dot,name,count);button.addEventListener('click',()=>{setCameraMode('action',fleet.id);closeFleets();});
    $('fleetList').append(button);fleetRows.push({button,count});
  }
}
function closeFleets(){if($('fleetsDialog').open)$('fleetsDialog').close();$('openFleets').setAttribute('aria-expanded','false');}
function updateHud(now){
  if(now<nextHud)return;nextHud=now+250;
  const counts=snapshots.ready?snapshots.counts:Array(fleets.length).fill(PER_FLEET);
  const alive=counts.reduce((sum,count)=>sum+count,0),active=counts.filter(count=>count>0).length;
  $('aliveCount').textContent=number.format(alive);$('activeFleets').textContent=String(active);
  $('aliveLabel').textContent=snapshots.winner>=0?'ships survived':'ships in battle';
  $('battleState').textContent=session.userPaused?'PAUSED':snapshots.winner>=0?fleets[snapshots.winner].short.toUpperCase()+' WINS':'ALL AGAINST ALL';
  $('frameRate').textContent=frameRate?`${Math.round(frameRate)} FPS`:started?'Measuring':'Starting';
  if(renderer){
    lastStats=renderer.stats();$('mapBadge').hidden=!/map|canvas|2d/i.test(lastStats.type||'');
  }
  if($('fleetsDialog').open)fleetRows.forEach((row,index)=>{row.count.textContent=String(counts[index]??0);row.button.classList.toggle('eliminated',counts[index]===0);});
}

function enableSound(){
  if(!globalThis.ArmadaAudio){toast('Sound is unavailable in this browser.');return;}
  if(!audio)audio=globalThis.ArmadaAudio.create({quality:'High',maxVoices:20,sampleBudgetBytes:32*1024*1024,hrtf:false});
  // Only this explicit control starts audio. Canvas taps never open menus or unmute.
  if(!audio.unlock()){toast('Sound could not start. Tap Sound again.');return;}
  if(audio.volumes().master===0)audio.setVolume('master',.8);
  session.sound=true;syncSession();
  if(!audioLoaded){audioLoaded=true;audio.loadSamples('./audio/manifest.json?v=thruster-combat-2').catch(()=>{});}
  nextAudioSelection=nextPrepare=0;
}
function playEvents(events){
  if(!audio||!session.audible)return;
  for(const event of audibleEvents(events,camera.eye,8)){
    const at=event.from||event.at;
    if(event.type==='death'){
      const family=fleets[event.fleet]?.fire;
      const profile=family==='bio'||family==='spore'?'organic':family==='shard'?'crystal':event.target%2?'magazine':'reactor';
      audio.explosion(event.kind,at[0],at[1],at[2],undefined,profile);
    }else{
      const style=event.weapon==='artillery'?'rail':event.weapon==='cannon'?'kinetic':event.weapon==='beam'?'beam':'pulse';
      audio.shot(style,at[0],at[1],at[2],event.fleet,event.size,.9,{ship:event.source,category:style,barrel:event.weaponId});
      if(event.weapon==='beam'&&activeBeams.length<4){
        activeBeams.push({key:event.source+':'+event.time,ax:at[0],ay:at[1],az:at[2],bx:event.to[0],by:event.to[1],bz:event.to[2],fleet:event.fleet,len:event.size,until:event.time+(event.duration||.3)});
      }
    }
  }
}
function updateAudio(frame,dt,now){
  if(!audio||!session.audible||!snapshots.ready)return;
  const eye=camera.eye,target=camera.target;
  audio.setListener(eye[0],eye[1],eye[2],target[0]-eye[0],target[1]-eye[1],target[2]-eye[2]);
  if(now>=nextAudioSelection){nextAudioSelection=now+250;engineSelection=nearestShips(frame.current,COUNT,eye,8);}
  const engines=[];
  for(const entry of engineSelection){
    const o=entry.offset,a=frame.previous,b=frame.current;if(b[o+10]<.5)continue;
    const yaw=b[o+3],pitch=b[o+4],cp=Math.cos(pitch),t=frame.alpha;
    engines.push({id:entry.id,fleet:b[o+8]|0,cls:['f','m','c'][b[o+9]|0],len:b[o+6],
      x:a[o]+(b[o]-a[o])*t,y:a[o+1]+(b[o+1]-a[o+1])*t,z:a[o+2]+(b[o+2]-a[o+2])*t,
      fx:Math.cos(yaw)*cp,fy:Math.sin(pitch),fz:Math.sin(yaw)*cp,throttle:b[o+11],vx:b[o+12],vy:b[o+13],vz:b[o+14]});
  }
  audio.ships(engines);
  activeBeams=activeBeams.filter(beam=>beam.until>=frame.time);audio.beams(activeBeams);
  if(now>=nextPrepare){
    nextPrepare=now+3000;const nearby=[...new Set(engines.map(ship=>ship.fleet))].slice(0,3),key=nearby.join(',');
    if(key!==lastPrepareKey){lastPrepareKey=key;if(nearby.length)audio.prepare(nearby).catch(()=>{});}
  }
  audio.setDistant(engines.length?.18:0);audio.update(dt);
}

function startNewWar(){
  if(!worker||failed)return;
  seed=randomSeed();snapshots.beginReset();renderer.reset();activeBeams=[];engineSelection=[];
  nextBreakupTime=0;
  nextAudioSelection=nextPrepare=nextHud=0;lastPrepareKey='';flightKeys.clear();setCameraMode(cameraMode==='free'?'action':cameraMode);
  worker.postMessage({type:'reset',seed,perFleet:PER_FLEET,fleets,paused:session.paused});
}
function onWorkerMessage({data:message}){
  if(message.type==='error'){showError(message.message||'The battle could not start.');return;}
  if(message.type==='ready'){
    if(message.count!==COUNT||message.fleetCount!==fleets.length){showError('The battle did not load all 23 fleets. Please try again.');return;}
    return;
  }
  if(message.type!=='snapshot')return;
  try{
    const now=performance.now();
    const accepted=snapshots.receive(message,now,(buffer,generation)=>worker.postMessage({type:'recycle',generation,buffer},[buffer]));
    if(!accepted)return;
    snapshotMessages++;renderer.addEvents(message.events||[]);
    directCamera(message.events,now);playEvents(message.events);
    if(!started){started=true;$('loading').hidden=true;frameSampler.reset();nextHud=0;}
  }catch(error){showError(error.message);}
}

function animate(now){
  requestAnimationFrame(animate);
  const elapsed=(now-lastFrame)/1000;lastFrame=now;
  if(failed||document.hidden||!renderer)return;
  const dt=clamp(elapsed,0,.1),frame=snapshots.ready?snapshots.frame(now):null;
  updateCamera(dt,now,frame?.time);
  if(frame){
    frame.eye=camera.eye;frame.target=camera.target;
    renderer.render(frame);updateAudio(frame,dt,now);
    if(!session.paused){
      const sample=frameSampler.sample(elapsed);
      if(sample){
        frameRate=sample.fps;
        const old=governor.tier,tier=governor.observe(frameRate,sample.seconds,now);
        if(old!==tier)renderer.setTier(tier);
      }
    }
  }
  updateHud(now);if(toastUntil&&now>toastUntil){$('toast').hidden=true;toastUntil=0;}
}

// Camera gestures are registered only on the canvas. Controls and drawer scrolling
// cannot leak into orbit/zoom, and a tap does not have a selection or popup action.
window.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||document.hidden||failed||
    $('fleetsDialog').open||event.target?.isContentEditable||event.target?.closest?.('input,textarea,select'))return;
  if(event.code==='ShiftLeft'||event.code==='ShiftRight'){flightKeys.add(event.code);return;}
  if(!flightCodes.has(event.code))return;
  event.preventDefault();
  if(cameraMode!=='free')setCameraMode('free');
  flightKeys.add(event.code);
});
window.addEventListener('keyup',event=>flightKeys.delete(event.code));
window.addEventListener('blur',()=>flightKeys.clear());
document.addEventListener('focusin',()=>flightKeys.clear());
const pointers=new Map();let pinchDistance=0;
canvas.addEventListener('pointerdown',event=>{
  if(event.pointerType==='mouse'&&event.button!==0)return;
  releaseBreakup(true);
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});canvas.setPointerCapture(event.pointerId);
  if(pointers.size===2){const values=[...pointers.values()];pinchDistance=Math.hypot(values[0].x-values[1].x,values[0].y-values[1].y);}
  manualUntil=performance.now()+20000;
});
canvas.addEventListener('pointermove',event=>{
  const previous=pointers.get(event.pointerId);if(!previous)return;
  const dx=event.clientX-previous.x,dy=event.clientY-previous.y;
  pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});manualUntil=performance.now()+20000;
  if(pointers.size===1){camera.yaw-=dx*.005;camera.pitch=clamp(camera.pitch+dy*.004,-1.25,1.25);}
  else if(pointers.size===2){
    const values=[...pointers.values()],distance=Math.hypot(values[0].x-values[1].x,values[0].y-values[1].y);
    if(pinchDistance>0&&distance>0)camera.desiredRadius=clamp(camera.desiredRadius*pinchDistance/distance,160,22000);
    pinchDistance=distance;
  }
});
function endPointer(event){pointers.delete(event.pointerId);pinchDistance=0;}
canvas.addEventListener('pointerup',endPointer);canvas.addEventListener('pointercancel',endPointer);canvas.addEventListener('lostpointercapture',endPointer);
canvas.addEventListener('wheel',event=>{
  event.preventDefault();releaseBreakup(true);
  camera.desiredRadius=clamp(camera.desiredRadius*Math.exp(clamp(event.deltaY,-200,200)*.0015),160,22000);
  manualUntil=performance.now()+20000;
},{passive:false});
canvas.addEventListener('contextmenu',event=>event.preventDefault());
$('newWar').addEventListener('click',startNewWar);
$('actionView').addEventListener('click',()=>setCameraMode('action'));
$('overviewView').addEventListener('click',()=>setCameraMode('overview'));
$('pauseBattle').addEventListener('click',()=>{session.userPaused=!session.userPaused;syncSession();});
$('toggleSound').addEventListener('click',()=>{if(session.sound){session.sound=false;activeBeams=[];syncSession();}else enableSound();});
$('openFleets').addEventListener('click',()=>{flightKeys.clear();$('fleetsDialog').showModal();$('openFleets').setAttribute('aria-expanded','true');nextHud=0;});
$('closeFleets').addEventListener('click',closeFleets);
$('fleetsDialog').addEventListener('close',()=>{$('openFleets').setAttribute('aria-expanded','false');});
$('fleetsDialog').addEventListener('click',event=>{if(event.target===$('fleetsDialog')){const r=$('fleetsDialog').getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeFleets();}});
$('retry').addEventListener('click',()=>location.reload());
document.addEventListener('visibilitychange',()=>{session.hidden=document.hidden;flightKeys.clear();pointers.clear();pinchDistance=0;syncSession();});
window.addEventListener('resize',()=>renderer?.resize());
window.addEventListener('pagehide',()=>{flightKeys.clear();worker?.postMessage({type:'pause'});audio?.suspend();});
window.addEventListener('pageshow',()=>{session.hidden=document.hidden;syncSession();});

// Read-only diagnostics for performance captures and regression checks.
globalThis.ArmadaTotalWar=Object.freeze({diagnostics:()=>({ready:started,count:COUNT,perFleet:PER_FLEET,
  alive:snapshots.counts.reduce((sum,count)=>sum+count,0),counts:snapshots.counts.slice(),generation:snapshots.generation,
  snapshots:snapshotMessages,time:snapshots.time,fps:frameRate,tier:governor.tier,paused:session.paused,
  userPaused:session.userPaused,sound:session.sound,selectedFleet,cameraMode,breakupTarget:breakupFocus?.event.target??null,
  worker:{...snapshots.stats},renderer:{...lastStats},audio:audio?.stats()||null})});

async function boot(){
  makeFleetList();session.hidden=document.hidden;syncSession();updateCamera(0,performance.now());
  try{
    if(!('Worker' in globalThis))throw new Error('This browser cannot run the battle worker. Try a current browser.');
    const response=await fetch('./assets/total-war/fleet-models.json?v=total-war-1');
    if(!response.ok)throw new Error('The fleet models could not load. Please try again.');
    const asset=await response.json();
    if(asset.models?.length!==fleets.length*3)throw new Error('The fleet models are incomplete. Please try again.');
    renderer=createWarRenderer({canvas,models:asset,fleets});renderer.setTier(governor.tier);renderer.resize();
    worker=new Worker('./armada-total-war-worker.js?v=collision-2');worker.addEventListener('message',onWorkerMessage);
    worker.addEventListener('error',()=>showError('The battle worker stopped. Please try again.'));
    worker.postMessage({type:'init',seed,perFleet:PER_FLEET,fleets,paused:session.paused});
    requestAnimationFrame(animate);
  }catch(error){showError(error.message||'The battle could not start. Please try again.');}
}
boot();
