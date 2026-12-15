const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const Audio=require('../../armada-audio-new.js');
const script=fs.readFileSync(require.resolve('../../assets/tribute/score.js'),'utf8');
const settle=()=>new Promise(done=>setImmediate(done));

// Exercise the director through the actual mixer. The clock is independent
// of the simulation, including a pause with a running menu audio context.
function setup(){
 const requests=[],sources=[];
 const param=()=>({events:[],value:0,
  setValueAtTime(v,t){this.value=v;this.events.push(['set',v,t]);},
  setTargetAtTime(v,t,c){this.events.push(['aim',v,t,c]);},
  cancelScheduledValues(t){this.events.push(['cancel',null,t]);},
  linearRampToValueAtTime(v,t){this.events.push(['ramp',v,t]);}});
 const node=()=>({frequency:param(),Q:param(),playbackRate:param(),gain:param(),
  connect(n){this.output=n;},disconnect(){this.output=null;}});
 const context={sampleRate:44100,currentTime:0,state:'running',
  createGain:node,createBiquadFilter:node,
  createBuffer(numberOfChannels,length,sampleRate){
   const d=new Float32Array(length);
   return {numberOfChannels,length,sampleRate,duration:length/sampleRate,getChannelData:()=>d};
  },
  createBufferSource(){
   const s={...node(),start(t,offset,length){Object.assign(this,{at:t,offset,end:t+length});sources.push(this);},
    stop(t){this.end=t;}};
   return s;
  },decodeAudioData:async()=>({duration:64.2,music:true})};
 const window={AbortController,fetch:async(path,{signal})=>{
  requests.push({path,signal});return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};
 }};
 vm.runInNewContext(script,{window});
 const a=Audio.create({context,score:window.ArmadaScore,battleBed:true,quality:'Low',output:'phone'});
 a.unlock();a.beginBattle([5,6]);a.setListener(0,0,0,0,0,-1);
 const graph=a._debug.graph();
 function run(seconds,combat=0,view={},field=0,dt=.25){
  for(let i=0;i<Math.round(seconds/dt);i++){
   context.currentTime+=dt;
   for(const s of sources)if(!s.done&&s.end<=context.currentTime){s.done=true;s.onended?.();}
   a.setIntensity(combat,0,false,false,view);a.setDistant(field);a.update(dt);
  }
 }
 run(.25);
 return {a,context,graph,run,requests,sources,music:()=>sources.filter(s=>s.buffer?.music)};
}

test('silence costs no score downloads and cannot be spent by a replay, an empty camera or the menu',async()=>{
 const {run,a,requests}=setup();
 run(30);run(30,1,{active:false});run(30,1,{replay:true});run(30,1,{remote:true});
 a.freeze(true);run(60,1);a.freeze(false);
 run(1,1);run(30);
 assert.equal(requests.length,0);
 assert.ok(a.scoreState.waiting&&a.scoreState.canSkip);
 assert.equal(a.nextTrack(),true);await settle();
 assert.equal(requests.length,1);assert.equal(a.scoreState.playing,true);
 run(25);
 assert.equal(a.scoreState.playing,true,'manual music survives a ceasefire');
});

test('sustained engagement earns a full movement, then gives the field an extended solo',async()=>{
 for(const frame of [.125,.25]){
  const {run,a,requests,music}=setup();
  run(11,1,{},0,frame);assert.equal(requests.length,0);
  run(3,1,{},0,frame);await settle();
  assert.ok(a.scoreState.playing);assert.equal(music().length,1);
  const first=music()[0];
  assert.equal(Math.round(first.end-first.at),60);
  run(78,1,{},0,frame);
  assert.equal(requests.length,1);assert.ok(a.scoreState.waiting);
  run(8,1,{},0,frame);await settle();
  assert.equal(requests.length,2);assert.equal(a.scoreState.phase,'peak');
  assert.ok(music()[1].at-first.end>=24);
  run(25);await settle();assert.equal(a.scoreState.playing,false);
  assert.ok(music()[1].end-music()[1].at<24);
 }
});

test('a local loss opens a hollow in the volley, leaves the breakup dry and brings in a quieter theme',async()=>{
 const {run,a,graph,context,requests}=setup();
 run(22);const start=context.currentTime;
 const hit=a.explosion(2,0,0,-150,null,'reactor');
 assert.ok(hit.dip);
 const [fall,recover]=graph.hush.gain.events.slice(-2);
 assert.ok(fall[1]<.11&&fall[2]>start+.5);
 assert.ok(recover[2]-fall[2]>1.8&&recover[3]>1);
 assert.equal(graph.exVol.output,graph.outsideLP);
 assert.equal(graph.B.ui.output,graph.pre);
 run(3);await settle();assert.equal(requests.length,0);
 run(1);await settle();
 assert.match(a.scoreState.cue,/^(omega|dreams)$/);
 a.beginBattle([5,6]);
 assert.equal(graph.hush.gain.events.at(-2)[0],'cancel');
 assert.equal(graph.hush.gain.events.at(-1)[1],1);
 assert.equal(graph.hushLP.frequency.events.at(-1)[1],20000);
 run(22);await settle();assert.equal(requests.length,1);
});

test('the first distant salvo blooms and recedes even under a constant rain of fire',()=>{
 const {run,a,context,sources}=setup();
 const ambience=context.createBuffer(2,220000,10000);
 a.useSamples({ambience});
 const s=sources.find(s=>s.buffer===ambience),fader=s.output.gain;
 assert.ok(s.loop);
 run(.5,0,{},.9);
 const peak=fader.events.at(-1)[1],bright=s.output.output.frequency.events.at(-1)[1];
 assert.ok(peak>.38);
 run(16,0,{},.9);
 assert.ok(fader.events.at(-1)[1]<peak*.48);
 assert.ok(s.output.output.frequency.events.at(-1)[1]<bright*.6);
 assert.ok(s.playbackRate.events.at(-1)[1]<.9);
 a.setDistant(0);
 assert.equal(fader.events.at(-1)[1],0);
 assert.equal(sources.filter(x=>x.buffer===ambience).length,1);
});

test('a relief formation speaks first and a last stand can bring the orchestra back',async()=>{
 const {a,run,requests,music}=setup();
 run(14);
 assert.ok(a.cue('relief',0,0,-150,800));
 run(1);assert.equal(requests.length,0);
 run(1);await settle();
 assert.match(a.scoreState.cue,/^(fury|titan|mars|juggernaut)$/);
 assert.ok(music()[0].output.gain.events[1][2]-music()[0].at<.5);
 run(33);assert.ok(a.scoreState.waiting);
 assert.ok(a.cue('stand',0,0,-250,400));
 run(2);await settle();
 assert.equal(a.scoreState.phase,'peak');assert.equal(requests.length,2);
});

test('a slow network cannot make a missed moment start over or repeatedly fetch a cue',async()=>{
 const {a,context,run,requests}=setup();
 context.decodeAudioData=()=>new Promise(()=>{});
 run(16);a.explosion(2,0,0,-150,null,'reactor');
 run(4);await settle();
 assert.equal(requests.length,1);
 run(12);
 assert.equal(requests.length,1);assert.ok(requests[0].signal.aborted);
});

test('muting music between a loss and the response discards the missed entrance',async()=>{
 const {a,run,requests}=setup();
 run(20);a.explosion(2,0,0,-150,null,'reactor');run(1);
 a.setVolume('music',0);run(40);a.setVolume('music',.5);
 run(10);await settle();
 assert.equal(requests.length,0);
 assert.ok(a.scoreState.waiting&&a.scoreState.canSkip);
});

test('an end card or a remote cut can cancel a late automatic decode',async()=>{
 for(const end of [true,false]){
  const {a,run,context,music,requests}=setup();
  let resolve;
  context.decodeAudioData=()=>new Promise(done=>{resolve=done;});
  run(15,1);await settle();
  assert.equal(requests.length,1);
  a.setIntensity(1,0,false,end,{remote:!end});a.update(.05);
  assert.ok(requests[0].signal.aborted);
  resolve({duration:40,music:true});await settle();
  assert.equal(music().length,0);
 }
});
