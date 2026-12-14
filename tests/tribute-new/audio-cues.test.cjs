const test=require('node:test'),assert=require('node:assert/strict');
const Audio=require('../../armada-audio-new.js');

const kinds=['relief','sever','collision','strafe','stand'];
function scene(sampleRate=48000,maxVoices=12){
 const sources=[];
 const node=()=>({connect(to){this.out=to;},disconnect(){},gain:{},playbackRate:{},pan:{},
  start(t){this.at=t;},stop(t){this.end=t;}});
 const context={currentTime:0,sampleRate,createGain:node,createStereoPanner:node,
  createBufferSource(){const s=node();sources.push(s);return s;},
  createBuffer(numberOfChannels,length,sampleRate){
   const data=new Float32Array(length);
   return {numberOfChannels,length,sampleRate,duration:length/sampleRate,getChannelData:()=>data};
  }};
 const audio=Audio.create({context,quality:'Low',output:'phone',maxVoices});
 return {audio,context,sources};
}
function rms(b,start,end){
 const x=b.getChannelData(0),a=Math.round(start*b.sampleRate),z=Math.round(end*b.sampleRate);
 let e=0;for(let i=a;i<z;i++)e+=x[i]*x[i];
 return Math.sqrt(e/(z-a));
}

test('each fleet cue is one cached spatial voice with a clean tail and phone-band energy',()=>{
 for(const rate of [8000,48000]){
  const {audio:a,context,sources}=scene(rate),sounds={};
  a.unlock();a.setListener(0,0,0,0,0,-1);
  for(const kind of kinds){
   context.currentTime+=12;
   const n=sources.length;
   assert.ok(a.cue(kind,30,0,-40,400));
   assert.equal(sources.length,n+1);assert.equal(a.stats().voices,1);
   const s=sources.at(-1),b=sounds[kind]=s.buffer,d=b.getChannelData(0);
   assert.ok(s.out.out.pan.value>0);
   assert.equal(s.out.out.out,a._debug.graph().B.explosions);
   assert.equal(b.numberOfChannels,1);assert.equal(s.loop,false);
   assert.ok(d[0]===0&&d.at(-1)===0&&d.every(Number.isFinite));
   const alpha=1-Math.exp(-2*Math.PI*230/b.sampleRate);
   let low=0,total=0,mid=0,peak=0;
   for(const v of d){
    low+=alpha*(v-low);total+=v*v;mid+=(v-low)**2;peak=Math.max(peak,Math.abs(v));
   }
   assert.ok(peak>.75&&peak<.82&&mid/total>.2,kind);
   const bytes=a.stats().preparedBytes;
   context.currentTime+=12;
   assert.ok(a.cue(kind,0,0,-30,20));
   assert.equal(sources.at(-1).buffer,b);
   assert.equal(a.stats().preparedBytes,bytes);
  }
  assert.ok(a.stats().preparedBytes<600*1024);
  const {relief,sever,collision,strafe,stand}=sounds;
  assert.ok(rms(relief,.5,1)>5*rms(relief,0,.08),'drives swell overhead');
  assert.ok(rms(sever,.81,.99)>2*rms(sever,1.3,1.5),'vent subsides');
  assert.ok(rms(collision,1.2,1.4)>.025,'late hull rumble');
  for(const t of [.11,.3,.55])assert.ok(rms(strafe,t,t+.04)>1.3*rms(strafe,.425,.47));
  assert.ok(rms(stand,.62,.66)>.12&&rms(stand,.71,.75)===0&&rms(stand,.79,.9)>.17);
 }
});

test('muting stops active cues and blocked, paused or distant events never queue a stale cue',()=>{
 const {audio:a,context,sources}=scene(),fire=()=>a.cue('relief',0,0,-90);
 assert.equal(fire(),false);a.unlock();
 a.freeze(true);assert.equal(fire(),false);a.freeze(false);
 a.suspend();assert.equal(fire(),false);a.resume();
 context.state='interrupted';assert.equal(fire(),false);context.state='running';
 assert.equal(a.cue('constructor',0,0,-10),false);
 assert.equal(a.cue('collision',0,0,-50000),false);
 assert.equal(sources.length,0);assert.equal(a.stats().preparedBytes,0);
 for(const bus of ['master','sfx']){
  assert.ok(fire());
  a.setVolume(bus,0);assert.equal(a.stats().voices,0);
  assert.equal(sources.at(-1).end,context.currentTime+.05);
  context.currentTime+=15;assert.equal(fire(),false);a.setVolume(bus,.8);
 }
});

test('simultaneous reports share spacing, respect the pool and reset for a new battle',()=>{
 const {audio:a,context,sources}=scene();a.unlock();
 for(let i=0;i<250;i++)a.cue(kinds[i%5],0,0,-50);
 assert.equal(sources.length,1);
 context.currentTime=.4;assert.equal(a.cue('relief',0,0,-40),false);
 assert.ok(a.cue('collision',0,0,-40));
 context.currentTime=.8;assert.equal(a.cue('strafe',0,0,-40),false);
 assert.equal(a.stats().voices,2);
 a.beginBattle([5,6]);assert.equal(a.stats().voices,0);assert.ok(a.cue('relief',0,0,-40));
 context.currentTime=5;assert.equal(a.stats().voices,0);assert.equal(a.cue('relief',0,0,-40),false);
 const one=scene(8000,1);one.audio.unlock();one.audio.cue('collision',0,0,-20);
 one.context.currentTime=1;assert.equal(one.audio.cue('strafe',0,0,-20),false);
 assert.equal(one.audio.stats().peak,1);
});

test('idle preparation is silent, bounded and reusable if an event arrives between layers',()=>{
 const jobs=[],{audio:a,sources}=scene();
 global.document={};global.requestIdleCallback=fn=>jobs.push(fn);
 try{
  a.unlock();a.prepare([5]);a.prepare([5]);
  assert.equal(jobs.length,1);jobs.shift()();
  assert.equal(a.stats().preparedBytes,0);assert.equal(sources.length,0);
  assert.ok(a.cue('relief',0,0,-50));
  let count=0;while(jobs.length){assert.ok(++count<200);jobs.shift()();}
  const bytes=a.stats().preparedBytes;
  assert.ok(bytes>580*1024&&bytes<600*1024);
  assert.equal(sources.length,1);
  a.beginBattle([6]);assert.equal(jobs.length,0);assert.ok(a.cue('stand',0,0,-60));
  assert.equal(a.stats().preparedBytes,bytes);
 }finally{delete global.document;delete global.requestIdleCallback;}
});
