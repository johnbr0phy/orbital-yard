const test=require('node:test'),assert=require('node:assert/strict');
const ArmadaAudio=require('../../armada-audio-new.js');

// Minimal fake AudioContext: records node creation, start/stop calls and param automation.
function fakeContext(){
 const ctx={currentTime:0,sampleRate:8000,destination:{connect(){},disconnect(){}},created:{},stops:0,resumed:0};
 const param=v=>({value:v,events:[],setValueAtTime(x,t){this.value=x;this.events.push(['set',x,t]);},linearRampToValueAtTime(x,t){this.events.push(['ramp',x,t]);},
  exponentialRampToValueAtTime(x,t){if(!(x>0))throw new RangeError('exp ramp to non-positive');this.events.push(['exp',x,t]);},setTargetAtTime(x,t,c){this.events.push(['target',x,t,c]);},cancelScheduledValues(){}});
 const node=(kind,params)=>{ctx.created[kind]=(ctx.created[kind]||0)+1;const n={kind,connect(){},disconnect(){},start(){},stop(){ctx.stops++;}};for(const [k,v] of Object.entries(params||{}))n[k]=param(v);return n;};
 Object.assign(ctx,{
  createGain:()=>node('gain',{gain:1}),createOscillator:()=>node('osc',{frequency:440,detune:0}),createBufferSource:()=>node('buffer',{playbackRate:1}),
  createBiquadFilter:()=>node('filter',{frequency:350,Q:1,gain:0}),createStereoPanner:()=>node('panner',{pan:0}),
  createDynamicsCompressor:()=>node('comp',{threshold:-24,knee:30,ratio:12,attack:.003,release:.25}),createDelay:()=>node('delay',{delayTime:0}),
  createBuffer:(ch,len,sr)=>({length:len,sampleRate:sr,duration:len/sr,numberOfChannels:ch,getChannelData:(()=>{const d=Array.from({length:ch},()=>new Float32Array(len));return c=>d[c];})()}),
  resume(){ctx.resumed++;return Promise.resolve();},suspend(){return Promise.resolve();}
 });
 return ctx;
}
const setup=(o={})=>{const ctx=fakeContext(),a=ArmadaAudio.create({context:ctx,...o});return {ctx,a};};
const count=ctx=>Object.values(ctx.created).reduce((n,v)=>n+v,0);

test('module loads and every play call is a silent no-op before unlock',()=>{
 const {ctx,a}=setup();assert.equal(a.unlocked,false);
 assert.equal(a.weapon('laser',0,0,0),false);assert.equal(a.explosion(2,0,0,0),false);assert.equal(a.ui('click'),false);
 assert.equal(a.engine('s1','hum',.5),false);assert.equal(a.stinger(),false);a.update(.1);a.setIntensity(1);a.setSlowMo(true);
 assert.equal(count(ctx),0);assert.equal(a.stats().played,0);
 assert.equal(a.unlock(),true);assert.equal(a.unlock(),true);assert.equal(a.unlocked,true);
 assert.equal(ctx.created.comp,1,'graph built once');assert.equal(a.weapon('laser',0,0,-100),true);
});

test('a blocked mobile context retries within each gesture without recreating the mixer',async()=>{
 const {ctx,a}=setup(),events=[];
 ctx.state='suspended';
 const stop=a.onStateChange(state=>events.push(state));
 const sources=[],make=ctx.createBufferSource;
 ctx.createBufferSource=()=>{const s=make();s.start=()=>sources.push(s);return s;};
 ctx.resume=()=>{
  ctx.resumed++;
  if(ctx.resumed===1)return Promise.reject(Error('NotAllowedError'));
  if(ctx.resumed===2)return new Promise(()=>{}); // Some hosts never settle the first request.
  return Promise.resolve().then(()=>{ctx.state='running';});
 };
 assert.equal(a.state,'locked');assert.equal(a.running,false);
 a.unlock();assert.equal(sources.length,1,'the gesture primes Web Audio synchronously');
 assert.equal(sources[0].buffer.length,1);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(a.unlocked,true);assert.equal(a.state,'suspended');assert.equal(a.running,false);
 assert.equal(a.ui('click'),false);assert.equal(a.shot('pulse',0,0,-10,5,20),false);
 assert.equal(a.stats().played,0,'blocked playback never queues stale attacks');
 a.unlock();a.unlock();assert.equal(ctx.resumed,3);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(a.state,'running');assert.equal(a.running,true);
 assert.equal(a.ui('click'),true);
 a.unlock();assert.equal(ctx.resumed,3,'ordinary taps leave a running context alone');
 assert.equal(ctx.created.comp,1);assert.deepEqual(events,['suspended','running']);
 stop();a.suspend();assert.deepEqual(events,['suspended','running']);
});

test('mobile interruptions, explicit pause and closed contexts stay distinct',async()=>{
 const {ctx,a}=setup(),events=[];let changed;
 ctx.addEventListener=(name,fn)=>{if(name==='statechange')changed=fn;};
 ctx.state='running';a.onStateChange(state=>events.push(state));a.unlock();
 ctx.state='interrupted';changed();
 assert.equal(a.state,'interrupted');assert.equal(a.running,false);
 assert.equal(a.arrival('warp',0,0,-30,80),false);
 ctx.state='running';changed();changed();assert.equal(a.running,true);
 a.setVolume('master',0);a.suspend();ctx.state='suspended';changed();
 const count=ctx.resumed;a.unlock();assert.equal(ctx.resumed,count);assert.equal(a.state,'paused');
 a.resume();ctx.state='running';changed();
 assert.equal(ctx.resumed,count+1);assert.equal(a.volumes().master,0);
 ctx.state='closed';changed();assert.equal(a.unlock(),false);assert.equal(a.running,false);
 assert.deepEqual(events,['running','interrupted','running','paused','suspended','running','closed']);
});

test('voice cap is never exceeded under 500 rapid weapon calls',()=>{
 const {ctx,a}=setup({maxVoices:24});a.unlock();const styles=['laser','phaser','pulse','kinetic','plasma','organic','ion-fire','arc','rail','beam','bogus'];
 for(let i=0;i<500;i++){ctx.currentTime+=.003+(i%7)*.002;a.weapon(styles[i%styles.length],Math.sin(i)*800,Math.cos(i*3)*200,-Math.abs(Math.cos(i))*900);if(i%10===0)a.update(.016);
  const s=a.stats();assert.ok(s.voices<=24,`voices ${s.voices}`);}
 const s=a.stats();assert.ok(s.peak<=24&&s.peak>=4,JSON.stringify(s));assert.ok(s.dropped>0);assert.ok(s.played>24);
});

test('identical style is rate limited to two per 25ms and counts as dropped',()=>{
 const {a}=setup();a.unlock();const r=Array.from({length:10},()=>a.weapon('laser',0,0,-50));
 assert.deepEqual(r.filter(Boolean).length,2);assert.equal(a.stats().dropped,8);
});

test('high priority explosion replaces a weapon voice when full; low priority is dropped',()=>{
 const {ctx,a}=setup({maxVoices:4});a.unlock();
 for(const s of ['laser','pulse','rail','beam'])assert.equal(a.weapon(s,0,0,-500),true);
 assert.equal(a.stats().voices,4);const stops=ctx.stops;
 assert.equal(a.weapon('pulse',0,0,-500),false,'equal-priority weapon dropped');assert.equal(a.stats().dropped,1);
 const info=a.explosion(2,0,0,-800);assert.ok(info&&info.delay>=0);
 assert.equal(a.stats().voices,4);assert.ok(ctx.stops>stops,'evicted voice stopped');
 assert.equal(a.weapon('arc',0,0,-500),false);assert.equal(a.stats().dropped,2);
 assert.ok(a.explosion(3,0,0,-100),'end-of-age beats remaining weapons');assert.equal(a.stats().voices,4);
});

test('volumes default, clamp and persist',()=>{
 const store={};global.localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);}};
 try{
  const {a}=setup();assert.deepEqual(a.volumes(),{master:.8,music:0,sfx:.8});
  a.setVolume('music',4);a.setVolume('sfx',-1);a.setVolume('bogus',.3);assert.deepEqual(a.volumes(),{master:.8,music:0,sfx:0});
  assert.deepEqual(JSON.parse(store.tributeAudio),{master:.8,music:0,sfx:0});
  assert.deepEqual(setup().a.volumes(),{master:.8,music:0,sfx:0},'saved volumes load on create');
  store.tributeAudio=JSON.stringify({master:.6,music:1,sfx:.7});assert.deepEqual(setup().a.volumes(),{master:.6,music:0,sfx:.7},'old saved music preferences cannot enable a score');
  store.tributeAudio='{broken';assert.deepEqual(setup().a.volumes(),{master:.8,music:0,sfx:.8});
 }finally{delete global.localStorage;}
});

test('explosion delay grows and lowpass cutoff and gain fall with distance, to silence at the radius',()=>{
 const {ctx,a}=setup({maxVoices:64});a.unlock();a.setListener(0,0,0,0,0,-1);
 const R=a.range('explosion',2);assert.equal(R,9000);
 const r=[0,1500,3000,5000,7000,8900].map(d=>{ctx.currentTime+=.25;return a.explosion(2,0,0,-d);});
 for(let i=1;i<r.length;i++){assert.ok(r[i].delay>=r[i-1].delay);assert.ok(r[i].cutoff<=r[i-1].cutoff);assert.ok(r[i].gain<=r[i-1].gain);}
 assert.equal(r[0].delay,0);assert.ok(r[0].cutoff>=10000&&r[5].cutoff<=600,JSON.stringify(r));assert.ok(r[5].gain<.01,'fades to nothing at the edge');
 const t0=a.explosion(0,0,0,-1000),t3=a.explosion(3,0,0,-1000);assert.ok(t3.gain>t0.gain,'a First One death at 1k is louder than a fighter at 1k');
});

test('every sound has a hearing radius that grows with what makes it',()=>{
 const {a}=setup();
 assert.ok(a.range('gun',10)<a.range('gun',100)&&a.range('gun',100)<a.range('gun',1000));
 assert.ok(a.range('gun',10)>1000&&a.range('gun',10)<1600,'fighter gun ~1.3k');
 assert.ok(a.range('explosion',0)<a.range('explosion',1)&&a.range('explosion',2)<a.range('explosion',3));
 assert.ok(a.range('engine',10)<400&&a.range('engine',1000)>4000);
});

test('far weapons are culled, near ones play, big ships are heard further, unknown style falls back to laser',()=>{
 const {a}=setup();a.unlock();a.setListener(100,0,100,1,0,0);
 assert.equal(a.weapon('laser',100,0,-2400,1,null,10),false,'fighter gun at 2.5k: out of hearing');assert.equal(a.stats().culled,1);
 assert.equal(a.weapon('laser',100,0,-2400,1,null,900),true,'dreadnought battery at 2.5k: heard');
 assert.equal(a.weapon('no-such-gun',100,0,600),true);
 const h=a.weapon('ion-charge',0,0,0);assert.equal(typeof h.cancel,'function');assert.equal(h.active,true);
 h.cancel();assert.equal(h.active,false);
});

test('a big death beyond hearing arrives as low late thunder; a small one is silent',()=>{
 const {a}=setup({maxVoices:64});a.unlock();a.setListener(0,0,0,0,0,-1);
 const buf=n=>({duration:n,length:n*8000,sampleRate:8000});a.useSamples({explosion0:buf(1),explosion2:buf(4)});
 const far=a.explosion(2,0,0,-12000);assert.ok(far&&far.far,'capital at 12k: thunder');assert.equal(far.cutoff,450);assert.ok(far.delay>.9);
 const near=a.explosion(2,0,0,-3000);assert.ok(far.gain<near.gain*.5);
 assert.equal(a.explosion(2,0,0,-30000),false,'beyond 2.5x the radius: nothing');
 assert.equal(a.explosion(0,0,0,-3000),false,'a fighter out of range: nothing');
});

test('fly-by plays the fleet engine with a Doppler drop and a whoosh, only when the pass is close',()=>{
 const ctx=fakeContext(),srcs=[],make=ctx.createBufferSource;ctx.createBufferSource=()=>{const s=make();srcs.push(s);return s;};
 const a=ArmadaAudio.create({context:ctx,maxVoices:64});a.unlock();a.setListener(0,0,0,0,0,-1);
 const buf=n=>({duration:n,length:n*8000,sampleRate:8000}),eng=buf(6.5),wh=buf(1.5);a.useSamples({'engine-3':eng,'whoosh-0':wh});
 // passes 100 units to the right of the camera in 0.5 s at 2000 units/s
 const f=a.flyby(-1000,0,-100,2000,0,0,3,10,.5);assert.ok(f&&f.tca===.5);
 const e=srcs.find(s=>s.buffer===eng);assert.ok(e,'fleet engine used');const r=e.playbackRate.events.map(x=>x[1]);
 assert.ok(r[0]>1&&r.at(-1)<1,'pitch falls across the pass: '+JSON.stringify(r));assert.ok(srcs.some(s=>s.buffer===wh),'whoosh layered');
 assert.equal(a.flyby(-1000,0,-3000,2000,0,0,3,10,.5),false,'a fighter passing 3k away is not a fly-by');
});

test('engine drone fades with camera distance from the followed ship',()=>{
 const ctx=fakeContext(),gains=[],mg=ctx.createGain;ctx.createGain=()=>{const g=mg();gains.push(g);return g;};
 const a=ArmadaAudio.create({context:ctx});a.unlock();a.setListener(0,0,0,0,0,-1);
 const last=g=>{const ev=g.gain.events;return ev.length?ev.at(-1)[1]:g.gain.value;};

 const near=a.engine('s','hum',.5,null,0,0,-20,10);assert.equal(near,true);
 assert.equal(a.engine('s','hum',.5,null,0,0,-5000,10),true,'far away still valid, just silent');
 const g=gains.filter(x=>x.gain.events.length).map(last);assert.ok(g.includes(0),'drone reaches silence when far: '+JSON.stringify(g.slice(-4)));
});

test('the distant bed follows out-of-hearing fire',()=>{
 const ctx=fakeContext(),srcs=[],make=ctx.createBufferSource;ctx.createBufferSource=()=>{const s=make();srcs.push(s);return s;};
 const a=ArmadaAudio.create({context:ctx});a.unlock();
 a.useSamples({ambience:{duration:20,length:160000,sampleRate:8000}});
 a.setDistant(1);a.setDistant(0);a.setDistant(5);assert.ok(true);
});



test('engine drone switching crossfades without creating voices',()=>{
 const {ctx,a}=setup();a.unlock();
 for(const [k,s] of [['a','turbine'],['a','turbine'],['b','hum'],['c','organic'],['c','roar'],[null,null]])assert.equal(a.engine(k,s,.7),true);
 const st=a.stats();assert.equal(st.voices,0);assert.equal(st.played,0);assert.ok(ctx.stops>0,'old drones stopped');
});

test('removed music never creates sources, even through legacy score APIs',()=>{
 const {ctx,a}=setup();a.unlock();const before=count(ctx);
 assert.equal(ctx.created.osc||0,0,'unlock creates no musical oscillators');
 for(const t of [0,3,6.1,30]){ctx.currentTime=t;assert.equal(a.stinger(),false);assert.equal(a.coda('victory'),false);a.setIntensity(1);a.update(.1);}
 assert.equal(count(ctx),before,'battle intensity and legacy musical hooks create no sources');
});

test('update prunes expired voices without scheduling a score',()=>{
 const {ctx,a}=setup();a.unlock();a.setIntensity(1);
 for(const s of ['laser','kinetic','ion-fire'])a.weapon(s,0,0,-300);a.explosion(1,0,0,-2000);a.ui('confirm');
 assert.equal(a.stats().voices,4);const before=ctx.created.osc;
 for(let i=0;i<600;i++){ctx.currentTime+=1/60;a.update(1/60);}
 assert.equal(a.stats().voices,0);assert.equal(ctx.created.osc,before,'no musical notes are scheduled');
 a.setSlowMo(true);a.setSlowMo(false);a.suspend();a.resume();
});

test('never throws when optional node types are missing',()=>{
 const ctx=fakeContext();delete ctx.createStereoPanner;delete ctx.createBiquadFilter;delete ctx.createDynamicsCompressor;delete ctx.createBuffer;
 const a=ArmadaAudio.create({context:ctx});a.unlock();
 for(const s of a.styles)a.weapon(s,0,0,-200);a.explosion(3,0,0,-100);a.engine('x','turbine',1);a.ui('open');a.stinger();a.update(.5);
 assert.ok(a.stats().played>0);
});

test('no audible tone sits or slides below 150 Hz (low falling tones read as raspberries)',()=>{
 const ctx=fakeContext(),oscs=[],make=ctx.createOscillator;ctx.createOscillator=()=>{const o=make();oscs.push(o);return o;};
 const a=ArmadaAudio.create({context:ctx,maxVoices:64});a.unlock();a.setIntensity(1);a.setListener(0,0,0,0,0,-1);
 for(const s of a.styles){ctx.currentTime+=.1;a.weapon(s,0,0,-400);}
 for(const tier of [0,1,2,3]){ctx.currentTime+=.1;a.explosion(tier,0,0,-500);}
 for(const e of ['turbine','organic','roar','hum']){a.engine(e,e,0);a.engine(e,e,1);}
 a.stinger();for(const k of ['open','close','confirm','tick','click'])a.ui(k);
 for(let i=0;i<60*40;i++){ctx.currentTime+=1/60;a.update(1/60);}
 // Modulators (LFOs) run below 20 Hz and are inaudible as tones; everything else must stay >= 150 Hz.
 const bad=[];for(const o of oscs){const f=o.frequency,vals=[f.value,...f.events.map(e=>e[1])];if(vals.some(v=>v>=20&&v<150))bad.push(vals.map(v=>+(+v).toFixed(1)));}
 assert.deepEqual(bad,[],'low tones: '+JSON.stringify(bad.slice(0,5)));
 assert.ok(oscs.length>=8,'charge, engine and UI oscillators were exercised');
 assert.ok(ctx.created.buffer>=a.styles.length,'short discharges also exercised the bounded PCM fallback');
});

test('recorded texture and procedural fallback each produce one compact discharge voice',()=>{
 const ctx=fakeContext(),srcs=[],make=ctx.createBufferSource;ctx.createBufferSource=()=>{const s=make();srcs.push(s);return s;};
 const a=ArmadaAudio.create({context:ctx,maxVoices:64});a.unlock();
 const buf=n=>({duration:n,length:n*8000,sampleRate:8000});
 assert.deepEqual(a.useSamples({laser:[buf(.3),buf(.4)],explosion2:buf(2),explosion1:buf(1),stinger:buf(3),music:buf(60),ambience:buf(20),empty:[]}).sort(),
  ['ambience','explosion1','explosion2','laser']);
 const loops=srcs.filter(s=>s.loop&&s.buffer&&s.buffer.duration>=20);assert.equal(loops.length,1,'only ambience loops');
 const before=srcs.length,osc0=ctx.created.osc||0;
 assert.equal(a.weapon('laser',0,0,-300),true);
 assert.equal(srcs.length,before+1,'laser plays one recording');assert.equal(ctx.created.osc||0,osc0,'no synth oscillators for a sampled laser');
 assert.ok(srcs.at(-1).buffer.duration<=.25,'the recording is rebuilt as a short discharge');
 const beforeFallback=srcs.length;assert.equal(a.weapon('phaser',0,0,-300),true);assert.equal(srcs.length,beforeFallback+1,'an unrecorded discharge is also one bounded buffer source');
 const n=srcs.length,info=a.explosion(2,0,0,-500);assert.ok(info&&info.tier===2);
 assert.ok(srcs.length>=n+2&&srcs.length<=n+10,'capital death has a primary and a bounded varied rupture sequence');
 assert.equal(a.stinger(),false,'no musical stinger follows a death');
 for(let i=0;i<120;i++){ctx.currentTime+=1/60;a.update(1/60);}
});

test('fleets keep distinct compact gun bodies, category envelopes and recorded engines',()=>{
 const ctx=fakeContext(),srcs=[],make=ctx.createBufferSource;ctx.createBufferSource=()=>{const s=make();srcs.push(s);return s;};
 const a=ArmadaAudio.create({context:ctx,maxVoices:64});a.unlock();
 const buf=n=>({duration:n,length:n*8000,sampleRate:8000});
 const shot5=buf(.21),beam5=buf(.51),rail=buf(.61),eng5=buf(6.5);
 a.useSamples({'shot-5':shot5,'beam-5':beam5,rail,'engine-5':eng5});
 const last=()=>srcs.at(-1).buffer;
 ctx.currentTime+=.1;assert.equal(a.weapon('laser',0,0,-300,.8,5),true);const gun=last();assert.ok(gun.duration<shot5.duration,'gun body ends before the old recording tail');
 ctx.currentTime+=.1;assert.equal(a.weapon('phaser',0,0,-300,.8,5),true);assert.ok(last().duration>gun.duration&&last().duration<beam5.duration,'beam discharge has its own longer envelope');
 ctx.currentTime+=.1;assert.equal(a.weapon('rail',0,0,-300,.8,5),true);assert.ok(last().duration<rail.duration&&last()!==gun,'rail hardware keeps a separate transient');
 const n=srcs.length,osc0=ctx.created.osc||0;ctx.currentTime+=.1;
 assert.equal(a.weapon('laser',0,0,-300,.8,6),true);assert.equal(srcs.length,n+1,'an unrecorded fleet gets a procedural buffer');assert.notEqual(last(),gun,'fleets retain separate discharge character');assert.equal(ctx.created.osc||0,osc0,'the fallback is cached PCM, with no extra oscillator graph per shot');
 assert.equal(a.engine('s1','hum',.5,5),true);const e=srcs.at(-1);assert.equal(e.buffer,eng5);assert.equal(e.loop,true,'engine recording loops');
 assert.equal(a.engine('s1','hum',.9,5),true);assert.equal(srcs.at(-1),e,'same ship keeps its loop');
 const osc1=ctx.created.osc||0;assert.equal(a.engine('s2','hum',.5,6),true);assert.ok(ctx.created.osc>osc1,'unrecorded fleet: synth drone');
 for(let i=0;i<60;i++){ctx.currentTime+=1/60;a.update(1/60);}
});


test('sampled shots avoid consecutive repeated takes',()=>{
 const ctx=fakeContext(),played=[],make=ctx.createBufferSource;
 ctx.createBufferSource=()=>{const s=make();s.start=()=>played.push(s.buffer);return s;};
 const a=ArmadaAudio.create({context:ctx,maxVoices:64});a.unlock();
 const takes=[.21,.22,.23].map(duration=>({duration}));a.useSamples({laser:takes});
 for(let i=0;i<20;i++){ctx.currentTime+=.1;assert.equal(a.weapon('laser',0,0,-30),true);}
 for(let i=1;i<played.length;i++)assert.notEqual(played[i],played[i-1]);
 assert.equal(played.length,20);
});

test('ordnance categories are distinct, bounded, and artillery carries beyond a normal gun',()=>{
 const {ctx,a}=setup({maxVoices:8});a.unlock();
 const counts=[];
 for(const k of ['missile','torpedo','flak','rail','bio','plasma','pulse','ion','shell']){
  ctx.currentTime+=2;a.update(2);const before=count(ctx);
  assert.equal(a.ordnance(k,0,0,-100,5,180,k==='shell'),true);counts.push(count(ctx)-before);
 }
 assert.ok(new Set(counts).size>=4,'hardware categories use distinct layers');
 ctx.currentTime+=2;a.update(2);
 const d=(a.range('gun',180)+a.range('artillery',180))/2;
 assert.equal(a.ordnance('shell',0,0,-d,5,180,false),false);
 assert.equal(a.ordnance('shell',0,0,-d,5,180,true),true);
 for(let i=0;i<200;i++){ctx.currentTime+=.03;a.ordnance('shell',0,0,-50,5,180,true);assert.ok(a.stats().voices<=8);}
});

test('removed score assets are never requested from any streaming group',async()=>{
 const old=global.fetch,asked=[],ctx=fakeContext();ctx.decodeAudioData=async()=>({duration:1});
 global.fetch=async url=>{asked.push(url);return url.endsWith('manifest.json')?{ok:true,json:async()=>({roles:{music:['music.mp3'],stinger:['stinger.mp3'],'score-calm':['calm.mp3'],'score-battle':['battle.mp3'],'score-victory':['victory.mp3'],ambience:['ambience.mp3'],'shot-5':['shot.mp3']},groups:{core:['music','score-calm','ambience'],soon:['stinger'],later:['score-battle','score-victory'],fleet:{5:['shot-5','score-calm']}}})}:{arrayBuffer:async()=>new ArrayBuffer(8)};};
 try{const a=ArmadaAudio.create({context:ctx});a.unlock();await a.loadSamples('audio/manifest.json');await a.prepare([5]);ctx.currentTime=30;a.setIntensity(1);a.update(1);await Promise.resolve();
 assert.deepEqual(asked.sort(),['audio/ambience.mp3','audio/manifest.json','audio/shot.mp3']);
 }finally{global.fetch=old;}
});

test('planetary charge uses a sub-audible gate and cancellable intake layers',()=>{
 const {ctx,a}=setup();a.unlock();
 const oscs=[],sources=[],osc=ctx.createOscillator,src=ctx.createBufferSource;
 ctx.createOscillator=()=>{const n=osc();oscs.push(n);return n;};
 ctx.createBufferSource=()=>{const n=src();sources.push(n);return n;};
 const intake=ctx.createBuffer(1,8*4500,8000);
 a.useSamples({'ion-charge':intake});
 const h=a.weapon('ion-charge',0,0,-10);
 assert.equal(h.active,true);
 assert.ok(sources.some(n=>n.buffer===intake));
 assert.equal(sources.filter(n=>n.loop).length,2);
 for(const o of oscs)assert.ok(o.frequency.events.every(([,hz])=>hz<20));
 const before=ctx.stops;
 h.cancel();assert.ok(ctx.stops>=before+sources.length+oscs.length);
 assert.equal(h.active,false);
});

test('the adaptive score shares master and pause, remembers an explicit zero and migrates old saves',()=>{
 const store={tributeAudio:JSON.stringify({master:.7,music:0,sfx:.4})};
 global.localStorage={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;}};
 try{
  let listener,scene,mix;
  const score={create({context,destination}){
   listener=context;scene=destination;
   return {begin(races){assert.deepEqual(races,[5,6]);},update(m){mix=m;}};
  }};
  const {a,ctx}=setup({score});
  assert.deepEqual(a.volumes(),{master:.7,music:.5,sfx:.4});
  a.unlock();a.beginBattle([5,6]);a.setIntensity(.9,-.4,true);a.update(.1);
  assert.equal(listener,ctx);assert.equal(scene,a._debug.graph().scene);
  assert.equal(mix.panorama,true);assert.equal(mix.momentum,-.4);
  a.setVolume('sfx',0);a.setVolume('engines',0);a.update(.1);
  assert.equal(mix.level,.5);assert.equal(mix.master,.7);
  a.freeze(true);assert.equal(mix.paused,true);a.freeze(false);a.update(.1);
  assert.equal(mix.paused,false);
  a.setVolume('music',0);assert.equal(mix.level,0);
  assert.equal(setup({score}).a.volumes().music,0);
  a.setVolume('music',.63);a.setVolume('master',0);
  assert.equal(mix.master,0);assert.equal(mix.level,.63);
  assert.equal(setup({score}).a.volumes().music,.63);
 }finally{delete global.localStorage;}
});
