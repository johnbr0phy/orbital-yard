// Combat audio: physical emitters, authored attacks, and space between events.
// A gun is a short discharge with a fleet-specific body, not a long loop of laser noise.
// Drives follow delivered thrust, spool under load and settle to idle while the hull coasts.
// The event director protects close attacks, admits fewer distant details, and leaves room
// for a blast's body and delayed debris. Every asset has a bounded procedural fallback.
// Samples are local files. No provider calls, credentials or music exist in this runtime.
(function(root){
 'use strict';
 const KEY='tributeAudio',KEY_MIX='tributeAudioMix',DEFAULTS={master:.8,music:0,sfx:.8},MIX_DEFAULTS={engines:.8};
 const clamp=(v,a,b)=>v<a?a:v>b?b:v,num=(v,d)=>Number.isFinite(+v)?+v:d;
 const WEAPONS=['laser','phaser','pulse','kinetic','plasma','organic','ion-charge','ion-fire','arc','rail','beam'];
 const TIER={dur:[.55,1.35,2.7,4.4],gain:[.58,.84,1.05,1.16],sub:[0,64,46,34],tone:[1,.8,.65,.5]};
 // Three damped modes per transient. Body is the low knock, sweep is the moving
 // midrange resonance [start Hz, end Hz, seconds], edge is the short bright bite.
 // An optional second excitation [delay, strength] gives each family its own rhythm.
 const SHOT_SHAPES={
  laser:{duration:.145,body:343,sweep:[2260,730,.021],edge:3910,width:.0055,decay:.036,mix:[.18,.35,.15]},
  pulse:{duration:.132,body:218,sweep:[810,470,.012],edge:2060,width:.006,decay:.028,mix:[.245,.33,.16],second:[.033,.76],gap:.72},
  kinetic:{duration:.13,body:192,sweep:[780,740,.007],edge:3210,width:.0013,decay:.029,mix:[.29,.22,.24],second:[.047,.47],gap:.52},
  plasma:{duration:.34,body:238,sweep:[387,925,.051],edge:1490,width:.0038,decay:.084,mix:[.28,.29,.12],second:[.066,.43]},
  organic:{duration:.31,body:308,sweep:[1320,420,.043],edge:1820,width:.0015,decay:.062,mix:[.16,.38,.1],second:[.052,.57],gap:.38},
  phaser:{duration:.32,body:450,sweep:[575,1120,.048],edge:2320,width:.009,decay:.086,mix:[.18,.29,.1]},
  beam:{duration:.35,body:278,sweep:[1060,633,.065],edge:1810,width:.006,decay:.105,mix:[.24,.28,.15]},
  arc:{duration:.21,body:397,sweep:[780,1890,.018],edge:4220,width:.0014,decay:.041,mix:[.13,.21,.25],second:[.024,.65],gap:.6},
  rail:{duration:.24,body:244,sweep:[1560,1290,.012],edge:3560,width:.011,decay:.047,mix:[.28,.26,.23],second:[.069,.34]},
  'ion-fire':{duration:.8,body:174,sweep:[1690,430,.095],edge:2570,width:.004,decay:.17,mix:[.26,.32,.18],second:[.085,.58]}
 };
 // The input is actual engine output. Velocity is deliberately absent: coasting is quiet.
 function driveStep(previous,target,dt,cls='f'){
  const p=clamp(num(previous,0),0,1),q=clamp(num(target,0),0,1),up=cls==='c'?.8:cls==='m'?.4:.19,down=cls==='c'?.55:cls==='m'?.3:.22;
  return p+(q-p)*(1-Math.exp(-clamp(num(dt,0),0,.25)/(q>p?up:down)));
 }
 // Voice budgets per quality tier (Medium sits between the two the brief names).
 // `rumble` is the share of the engine voices kept for capital hulls and nozzles, so a sky full of
 // destroyers can never starve a fighter screaming past (it counts inside `engines`).
 const BUDGETS={Low:{engines:4,rumble:1,weapons:8,impacts:6,hrtf:2},Medium:{engines:6,rumble:2,weapons:12,impacts:9,hrtf:4},High:{engines:8,rumble:3,weapons:16,impacts:12,hrtf:6},Ultra:{engines:8,rumble:3,weapons:16,impacts:12,hrtf:6}};
 const XFADE_IN=.15,XFADE_OUT=.25;       // handoffs: a voice fades in over 150 ms and out over 250 ms
 const HYSTERESIS=1.41;                  // a voiced emitter keeps its voice until a rival is 3 dB more audible
 // Doppler: a virtual speed of sound of 1,200 units/s. Fighters fly at 130-250 units/s, so a pass
 // drops 4 to 6 semitones across the closest approach (drama: a real jet at that Mach number is subtler).
 // Clamped to 0.78-1.25 so a camera cut or a bolt at 2,000 units/s never chipmunks. (900 units/s and
 // 0.72-1.32 measured a 9.5-semitone drop on a 207 units/s pass: too much.)
 const SOUND_SPEED=1200,DOP_LO=.78,DOP_HI=1.25;
 const storage=()=>{try{return typeof localStorage!=='undefined'&&localStorage?localStorage:null;}catch(e){return null;}};
 const P=(n,k)=>n?n[k]:null;// a param of a node that may not exist
 const jit=(v,s)=>v*(1+(Math.random()*2-1)*s);// small random variation so repeats never sound identical (never the sim's dice)
 const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a),0,1);return u*u*(3-2*u);};

 // Doppler factor for a source at relative position r (source minus listener) with relative
 // velocity v (source minus listener): f'/f = c/(c + v_r), v_r > 0 receding. Pure, exported for tests.
 function doppler(rx,ry,rz,vx,vy,vz,c=SOUND_SPEED){
  const d=Math.hypot(rx,ry,rz);if(!(d>1e-6))return 1;
  const vr=(rx*vx+ry*vy+rz*vz)/d;return clamp(c/Math.max(1e-6,c+vr),DOP_LO,DOP_HI);
 }
 // The virtual microphone for wide shots: when the camera is far from the subject it frames,
 // the ear moves part of the way to the subject so a wide shot still hears its moment, while
 // the rest of the war recedes into the bed. Below 1,200 units the ear is the camera; from
 // 1,200 to 6,000 it slides smoothly up to 80% of the way. Orientation stays the camera's.
 function micBlend(cx,cy,cz,sx,sy,sz){
  if(sx==null||!Number.isFinite(+sx))return {x:cx,y:cy,z:cz,k:0};
  const d=Math.hypot(sx-cx,sy-cy,sz-cz),k=.8*smooth(1200,6000,d);
  return {x:cx+(sx-cx)*k,y:cy+(sy-cy)*k,z:cz+(sz-cz)*k,k};
 }
 // Distance gain inside a hearing radius R: full within R/10, then inverse-distance-like under a
 // smooth window that reaches exactly zero at R. u is the normalized distance.
 function distGain(d,R){
  const ref=R*.1,u=clamp((d-ref)/Math.max(1e-6,R-ref),0,1),w=1-u*u;
  return {u,g:d<R?w*w/(1+2*u):0};
 }
 // Emitters: inverse distance from a reference distance set by the source's size (an engine is at
 // full level within about one and a half ship lengths), under a window that reaches exactly zero at
 // the hearing radius R. A fighter at 30 units is ~20 dB above the same fighter at 300; that step is
 // what makes a pass rise and fall and lets near things stand in front of far ones.
 function emitGain(d,R,ref){
  const u=clamp(d/Math.max(1e-6,R),0,1),w=1-u*u;
  return {u,g:d<R?w*w*Math.min(1,ref/Math.max(1e-6,d)):0};
 }
 // The lookahead true-peak limiter, as an AudioWorklet (loaded from a Blob, so no extra file).
 // Peaks are detected on the samples and on three Catmull-Rom points between each pair (4x),
 // the required gain takes a running minimum over the 3 ms lookahead and is box-smoothed over
 // the same span, which guarantees the delayed sample is scaled below the ceiling. Release 150 ms.
 const LIMITER_SRC=`class TributeLimiter extends AudioWorkletProcessor{
  constructor(o){super();const p=(o&&o.processorOptions)||{};this.ceil=p.ceil||.84;this.L=Math.max(8,Math.round(sampleRate*(p.look||.003)));
   this.rel=1-Math.exp(-1/(sampleRate*(p.release||.15)));this.buf=[new Float32Array(this.L+4),new Float32Array(this.L+4)];this.w=0;
   this.req=new Float32Array(this.L+1);this.dq=new Int32Array(this.L+2);this.dh=0;this.dt=0;this.n=0;this.box=new Float32Array(this.L);this.bsum=this.L;this.bi=0;this.box.fill(1);
   this.h=1;this.hist=[new Float32Array(4),new Float32Array(4)];this.gr=1;this.port.onmessage=()=>{};}
  process(ins,outs){const i=ins[0],o=outs[0];if(!o||!o.length)return true;const N=o[0].length,ch=Math.min(2,o.length),L=this.L,c=this.ceil;
   for(let k=0;k<N;k++){let pk=0;
    for(let q=0;q<ch;q++){const x=i&&i[q]?i[q][k]:(i&&i[0]?i[0][k]:0),h=this.hist[q];h[0]=h[1];h[1]=h[2];h[2]=h[3];h[3]=x;
     const a=Math.abs(h[2]);if(a>pk)pk=a;const p0=h[0],p1=h[1],p2=h[2],p3=h[3];
     for(let s=1;s<4;s++){const t=s/4,v=.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t*t*t);const av=Math.abs(v);if(av>pk)pk=av;}}
    const g=pk>c?c/pk:1,idx=this.n;this.req[idx%(L+1)]=g;
    while(this.dt>this.dh&&this.req[this.dq[(this.dt-1)%(L+2)]%(L+1)]>=g)this.dt--;this.dq[this.dt%(L+2)]=idx;this.dt++;
    while(this.dq[this.dh%(L+2)]<=idx-L-1)this.dh++;
    let m=this.req[this.dq[this.dh%(L+2)]%(L+1)];
    this.h=Math.min(m,this.h+(1-this.h)*this.rel);
    this.bsum+=this.h-this.box[this.bi];this.box[this.bi]=this.h;this.bi=(this.bi+1)%L;const gg=Math.min(1,this.bsum/L);
    if(gg<this.gr)this.gr=gg;
    for(let q=0;q<o.length;q++){const b=this.buf[q%2],src=i&&(i[q]||i[0]),x=src?src[k]:0,dly=b[this.w%(L+4)];b[(this.w+L)%(L+4)]=x;o[q][k]=dly*gg;}
    this.w++;this.n++;}
   return true;}}
 registerProcessor('tribute-limiter',TributeLimiter);`;

 function create(options){
  const opt=options||{},maxVoices=Math.max(1,Math.floor(num(opt.maxVoices,24)));
  let ctx=opt.context||null,unlocked=false,graph=null,noise=null,slow=false,paused=false;
  const vol={...DEFAULTS},mixVol={...MIX_DEFAULTS},voices=[],recent={},stats={dropped:0,culled:0,played:0,peak:0,handoffs:0,modelSwaps:0,whizz:0,hits:0,shields:0,arrivals:0,beams:0,dips:0,directed:0,transients:0};
  const L={x:0,y:0,z:0,fx:0,fy:0,fz:-1,ux:0,uy:1,uz:0,vx:0,vy:0,vz:0,px:null,py:0,pz:0};
  const M={level:0,target:0};
  let budget=opt.budgets||BUDGETS[opt.quality]||BUDGETS.High,drone=null;
  // Keep both choices made by older players. Only a first visit on a touch
  // device selects the compact mix automatically. A headset is still stereo.
  const outputs=['phone','speakers','headphones'];
  let output=root?.matchMedia?.('(pointer: coarse)').matches?'phone':'headphones';
  try{const v=storage()?.getItem(KEY+'Hrtf');if(v==='0'||v==='1'||v==='phone')output=v==='0'?'speakers':v==='1'?'headphones':'phone';}catch(e){}
  if(opt.hrtf!=null)output=opt.hrtf?'headphones':'speakers';
  if(outputs.includes(opt.output))output=opt.output;
  const perf={hrtf:output==='headphones',farHall:opt.farHall!==false,limiter:opt.limiter!==false};
  try{const s=storage(),saved=s&&JSON.parse(s.getItem(KEY)||'null');if(saved)for(const k in DEFAULTS)if(Number.isFinite(saved[k]))vol[k]=clamp(saved[k],0,1);}catch(e){}
  try{const s=storage(),saved=s&&JSON.parse(s.getItem(KEY_MIX)||'null');if(saved)for(const k in MIX_DEFAULTS)if(Number.isFinite(saved[k]))mixVol[k]=clamp(saved[k],0,1);}catch(e){}

  // Old saved preferences cannot re-enable the removed score. Keep the public volume key for older callers.
  vol.music=0;

  // ---- guarded node / param helpers: a missing node type or param never throws ----
  const now=()=>ctx?num(ctx.currentTime,0):0,clock=()=>opt.now?num(opt.now(),now()):now();
  function mk(name,...a){try{return ctx&&typeof ctx[name]==='function'?ctx[name](...a):null;}catch(e){return null;}}
  function call(p,fn,...a){if(!p)return;try{if(typeof p[fn]==='function')p[fn](...a);else if(fn!=='cancelScheduledValues')p.value=a[0];}catch(e){try{p.value=a[0];}catch(_){}}}
  const set=(p,v,t)=>call(p,'setValueAtTime',v,t),ramp=(p,v,t)=>call(p,'linearRampToValueAtTime',v,t);
  const expo=(p,v,t)=>call(p,'exponentialRampToValueAtTime',Math.max(1e-4,v),t),aim=(p,v,t,tc)=>call(p,'setTargetAtTime',v,t,Math.max(.001,tc));
  const glide=(p,v,tc)=>{const t=now();call(p,'cancelScheduledValues',t);aim(p,v,t,tc);};
  function link(...n){n=n.filter(Boolean);for(let i=0;i<n.length-1;i++)try{n[i].connect(n[i+1]);}catch(e){}return n[n.length-1];}
  function stop(s,t){try{s.stop(t);}catch(e){}}
  function gain(v=0){const g=mk('createGain');if(g)set(g.gain,v,now());return g;}
  function filter(type,f,q=.7){const b=mk('createBiquadFilter');if(!b)return null;try{b.type=type;}catch(e){}set(b.frequency,f,now());set(b.Q,q,now());return b;}
  function osc(type,f,t,end){const o=mk('createOscillator');if(!o)return null;try{o.type=type;}catch(e){}set(o.frequency,f,t);try{o.start(t);}catch(e){}if(end!=null)stop(o,end);return o;}
  function noiseSrc(t,end,rate=1,buf=noise){
   if(!buf)return null;const s=mk('createBufferSource');if(!s)return null;
   try{s.buffer=buf;s.loop=true;}catch(e){}set(s.playbackRate,rate,t);
   try{s.start(t,Math.random()*1.2);}catch(e){try{s.start(t);}catch(_){}}if(end!=null)stop(s,end);return s;
  }
  // attack then exponential-style decay; starts and ends at zero (no clicks)
  function env(g,t,a,peak,dur){if(!g)return g;const p=g.gain;set(p,0,t);ramp(p,peak,t+a);aim(p,0,t+a,Math.max(.005,(dur-a)/5));ramp(p,0,t+dur);return g;}
  // A generated hall: decorrelated channels of decaying, darkening noise. `dark` darkens faster.
  function hall(seconds,decay,dark){
   const sr=num(ctx.sampleRate,44100),len=Math.floor(sr*seconds),ir=mk('createBuffer',2,len,sr);if(!ir||!ir.getChannelData)return null;
   for(let c=0;c<2;c++){const d=ir.getChannelData(c);let lp=0;for(let i=0;i<len;i++){const t=i/sr,k=Math.min(.97,(dark?.55:.35)+.6*Math.min(1,t/1.8));lp+=(Math.random()*2-1-lp)*(1-k);d[i]=lp*Math.exp(-t*decay)*(t<.012?t/.012:1);}}
   return ir;
  }

  // The phone speaker wastes headroom on deep bass. Clear it before the
  // compressor, lift the midrange and round off the shared high-frequency fizz.
  // Keep the master fader downstream so turning it down always makes things quieter.
  function tuneOutput(initial=false){
   if(!graph)return;
   const {hp,presence,air,comp,trim,out}=graph,phone=output==='phone',t=now();
   const tune=(node,key,value)=>{const p=P(node,key);if(initial)set(p,value,t);else glide(p,value,.045);};
   tune(hp,'frequency',phone?122:30);
   tune(presence,'gain',phone?.8:0);
   tune(air,'gain',phone?-1.2:-.6);
   tune(comp,'threshold',phone?-24:-18);
   tune(comp,'knee',phone?10:8);
   tune(comp,'ratio',phone?3.5:2.2);
   tune(comp,'attack',phone?.013:.017);
   tune(comp,'release',phone?.18:.21);
   tune(trim,'gain',phone?1.26:1.2);
   tune(out,'gain',phone?1.48:1.17);
  }
  function setOutput(mode){
   if(!outputs.includes(mode))return;
   output=mode;perf.hrtf=mode==='headphones';tuneOutput();
   try{storage()?.setItem(KEY+'Hrtf',mode==='phone'?mode:perf.hrtf?'1':'0');}catch(e){}
  }
  function buildGraph(){
   if(graph)return;
   const t=now(),master=gain(vol.master),comp=mk('createDynamicsCompressor'),pre=gain(1),hp=filter('highpass',30,-3);
   const presence=filter('peaking',920,.75),air=filter('highshelf',4500),trim=gain(1),out=gain(1),clip=mk('createWaveShaper');
   // Soft clipper: the fallback limiter where AudioWorklet is missing (file://, old browsers).
   if(clip)try{const n=2048,c=new Float32Array(n);for(let i=0;i<n;i++){const x=i/(n-1)*2-1;c[i]=Math.tanh(x*1.2)/Math.tanh(1.2)*.84;}clip.curve=c;clip.oversample='4x';}catch(e){}
   link(pre,hp,presence,air,trim,comp,master,out);link(out,clip,ctx.destination);
   // buses
   const B={};for(const [k,v] of Object.entries({weapons:.93,engines:.91,impacts:1,explosions:1,ambience:.7,ui:.49}))B[k]=gain(v);
   const D={};for(const k of ['weapons','engines','impacts','ambience','explosions'])D[k]=gain(1);// duck stages
   const sfxVol=gain(vol.sfx),engVol=gain(mixVol.engines);
   const outsideLP=filter('lowpass',20000,.5),outsideG=gain(1),sfxLP=filter('lowpass',slow?900:20000),insideSfx=gain(vol.sfx),insideEng=gain(mixVol.engines),inside=gain(0);
   // focus stages: a fighter screaming past pulls the distant bed and capital rumble back (allocate())
   const F={ambience:gain(1)};B.rumble=gain(1);
   // capital rumble and explosions keep their weight but not their mud: low shelves under 100 Hz
   // (the bass harmonics built into the recordings carry them on small speakers)
   const rumbleShelf=filter('lowshelf',100,.7),exShelf=filter('lowshelf',90,.7);if(rumbleShelf)set(rumbleShelf.gain,-11,t);if(exShelf)set(exShelf.gain,-5,t);
   link(B.rumble,rumbleShelf,B.engines);
   // slow motion dulls the world (sfxLP) but not the death that caused it: explosions bypass it
   const exVol=gain(vol.sfx),wAuto=gain(1);
   link(B.weapons,D.weapons,wAuto,sfxVol);link(B.impacts,D.impacts,sfxVol);link(B.explosions,D.explosions,exShelf,exVol,outsideLP);
   link(B.engines,D.engines,engVol);link(B.ambience,D.ambience,F.ambience,engVol);
   const scene=gain(1);
   link(sfxVol,sfxLP,outsideLP);link(engVol,sfxLP);link(outsideLP,outsideG,scene,pre);
   link(B.ui,pre);link(inside,scene);link(insideSfx,inside);link(insideEng,inside);
   // Halls belong to the effects fader. Engines and ambience stay dry, so a muted
   // category cannot leak through a shared reverb tail. The far hall adds distance to effects.
   const verb=mk('createConvolver'),verbIn=filter('highpass',480,.5),verbOut=gain(.2),far=mk('createConvolver'),farIn=filter('lowpass',1800,.5),farOut=gain(.24),wetSfx=gain(vol.sfx);
   link(wetSfx,outsideLP);
   // Both halls take a mono sum: a stereo input makes a stereo impulse response four convolutions, not two.
   for(const n of [verbIn,farIn])if(n)try{n.channelCount=1;n.channelCountMode='explicit';}catch(e){}
   const sends={};
   if(verb){try{verb.buffer=hall(.38,14,false);}catch(e){}link(verbIn,verb,verbOut,wetSfx);
    for(const [k,v] of [['weapons',.018],['impacts',.035],['explosions',.065]]){sends[k]=gain(v);link(k==='explosions'?B.explosions:D[k],sends[k],verbIn);}
   }
   if(far&&perf.farHall){try{far.buffer=hall(1.15,5.5,true);}catch(e){}link(farIn,far,farOut,wetSfx);}
   // Bus meters for measurement (scripts/capture-audio.cjs --opts '{"meters":true}'): RMS of each bus, post-duck.
   const meters={};if(opt.meters)for(const [k,n] of [['weapons',D.weapons],['engines',D.engines],['impacts',D.impacts],['explosions',B.explosions],['ambience',D.ambience],['master',pre]]){
    const sp=mk('createChannelSplitter',2);if(!sp)continue;link(n,sp);for(const c of [0,1]){const a=mk('createAnalyser');if(a){a.fftSize=2048;try{sp.connect(a,c);}catch(e){}meters[k+(c?'R':'L')]=a;}}}
   graph={F,exVol,wAuto,meters,master,comp,hp,presence,air,trim,scene,sfx:sfxVol,wetSfx,sfxLP,sfxIn:B.weapons,verb,B,D,pre,out,clip,outsideLP,outsideG,inside,insideSfx,insideEng,engVol,farIn:far&&perf.farHall?farIn:null,sends,limiter:null};
   tuneOutput(true);
   const sr=num(ctx.sampleRate,44100);
   try{const n=Math.floor(sr*1.5);noise=ctx.createBuffer(1,n,sr);const d=noise.getChannelData(0);for(let i=0;i<n;i++)d[i]=Math.random()*2-1;}catch(e){noise=null;}
   if(opt.solo!=null)for(const n of [F.ambience,B.ui])set(n.gain,0,t);// measurement: one ship alone
   for(const k of opt.mute||[]){const n=k==='ambience'?F.ambience:k==='explosions'?exVol:k==='weapons'?D.weapons:B[k];if(n)set(n.gain,0,t);}// measurement: a bus's share of the mix
   loadLimiter();
  }
  // Swap the soft clipper for the worklet limiter once it has loaded (ceiling -1.5 dBFS on 4x peaks).
  let limiterP=null;
  function loadLimiter(){
   if(limiterP)return limiterP;
   const w=perf.limiter&&ctx&&ctx.audioWorklet,U=root&&root.URL,Bl=root&&root.Blob;
   if(!w||typeof w.addModule!=='function'||!U||!Bl||typeof root.AudioWorkletNode!=='function')return limiterP=Promise.resolve(false);
   let url=null;try{url=U.createObjectURL(new Bl([LIMITER_SRC],{type:'application/javascript'}));}catch(e){return limiterP=Promise.resolve(false);}
   limiterP=w.addModule(url).then(()=>{
    const n=new root.AudioWorkletNode(ctx,'tribute-limiter',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{ceil:Math.pow(10,-1.5/20),look:.003,release:.15}});
    try{graph.out.disconnect();}catch(e){}link(graph.out,n,ctx.destination);graph.limiter=n;return true;
   }).catch(()=>false);
   return limiterP;
  }

  // A WebView can build the graph yet leave resume() rejected or pending until
  // a later touch. Keep graph ownership separate from the device's playback state.
  const stateListeners=new Set();
  let lastState='locked',primer=null;
  function audioState(){
   if(ctx?.state==='closed')return 'closed';
   if(!unlocked)return 'locked';
   if(paused)return 'paused';
   // Offline renders deliberately suspend their clock to schedule each frame.
   return typeof ctx.startRendering==='function'?'running':ctx.state||'running';
  }
  const running=()=>audioState()==='running';
  function publishState(){
   const state=audioState();if(state===lastState)return;
   lastState=state;
   if(state==='running')startBeds();
   for(const listener of stateListeners)listener(state);
  }
  function contextChanged(){
   const wasRunning=lastState==='running';
   publishState();
   // Try once after an unexpected interruption. Never spin on a blocked device.
   if(wasRunning&&(lastState==='interrupted'||lastState==='suspended'))resumeContext();
  }
  function resumeContext(){
   if(!ctx||paused||ctx.state==='closed'||typeof ctx.startRendering==='function')return;
   try{ctx.resume?.()?.then(publishState,publishState);}catch(e){publishState();}
  }
  function primeOutput(){
   // WebKit can require a source start in the same gesture as resume(). Keep
   // only the latest silent frame if the host continues to withhold playback.
   if(!ctx.state||typeof ctx.startRendering==='function')return;
   if(primer){stop(primer,0);primer.disconnect();}
   const s=mk('createBufferSource');if(!s)return;
   try{
    s.buffer=ctx.createBuffer(1,1,ctx.sampleRate);
    s.connect(ctx.destination);
    s.onended=()=>{s.disconnect();if(primer===s)primer=null;};
    primer=s;s.start(0);
   }catch(e){primer=null;}
  }
  function unlock(){
   if(paused)return unlocked;
   if(!ctx){const C=root&&(root.AudioContext||root.webkitAudioContext);if(!C)return false;try{ctx=new C();}catch(e){return false;}}
   if(ctx.state==='closed'){publishState();return false;}
   if(running())return true;
   if(!unlocked)ctx.addEventListener?.('statechange',contextChanged);
   resumeContext();primeOutput();
   if(!unlocked){buildGraph();unlocked=true;}
   publishState();
   return true;
  }

  // ---- volumes: master, music and effects (volumes()), plus Engines/Ambience (mix()) ----
  function setVolume(bus,v){
   if(bus==='engines'){mixVol.engines=clamp(num(v,mixVol.engines),0,1);if(graph){glide(graph.engVol.gain,mixVol.engines,.05);glide(graph.insideEng.gain,mixVol.engines,.05);}
    try{const s=storage();if(s)s.setItem(KEY_MIX,JSON.stringify(mixVol));}catch(e){}return true;}
   if(!(bus in vol))return false;vol[bus]=bus==='music'?0:clamp(num(v,vol[bus]),0,1);
   if(graph&&graph[bus])glide(graph[bus].gain,vol[bus],.05);
   if(graph&&bus==='sfx'){glide(graph.insideSfx.gain,vol.sfx,.05);glide(graph.exVol.gain,vol.sfx,.05);glide(graph.wetSfx.gain,vol.sfx,.05);}
   try{const s=storage();if(s)s.setItem(KEY,JSON.stringify(vol));}catch(e){}
   return true;
  }

  // ---- listener: the camera (or the blended microphone), with forward and up ----
  function setListener(x,y,z,fx,fy,fz,ux,uy,uz){
   const f=Math.hypot(fx,fy,fz)||1;Object.assign(L,{x:num(x,0),y:num(y,0),z:num(z,0),fx:num(fx,0)/f,fy:num(fy,0)/f,fz:num(fz,-1)/f});
   if(ux!=null){const u=Math.hypot(ux,uy,uz)||1;L.ux=num(ux,0)/u;L.uy=num(uy,1)/u;L.uz=num(uz,0)/u;}
   else{// up from forward: world up with the forward component removed
    let a=-L.fy*L.fx,b=1-L.fy*L.fy,c=-L.fy*L.fz;const n=Math.hypot(a,b,c);if(n>1e-6){L.ux=a/n;L.uy=b/n;L.uz=c/n;}}
   // The Web Audio listener never moves: it sits at the origin facing -Z. Each panner is given its
   // source's direction in camera space instead (localDir), and only when that direction turns by a
   // degree or so. Moving panners every frame put Chrome on its per-sample panning path and tripled
   // their cost (measured: 26 voices from 3.3% to 9.8% of real time on the render thread).
  }
  function listenerVelocity(dt){
   if(!(dt>0))return;
   if(L.px==null){L.px=L.x;L.py=L.y;L.pz=L.z;return;}
   const dx=L.x-L.px,dy=L.y-L.py,dz=L.z-L.pz,step=Math.hypot(dx,dy,dz);L.px=L.x;L.py=L.y;L.pz=L.z;
   if(step>Math.max(400,4000*dt)){L.vx=L.vy=L.vz=0;return;}// a camera cut is not motion
   const k=1-Math.exp(-dt/.12);L.vx+=(dx/dt-L.vx)*k;L.vy+=(dy/dt-L.vy)*k;L.vz+=(dz/dt-L.vz)*k;
  }

  // ---- hearing ----
  // Every sound has a hearing radius set by what makes it: a fighter's gun carries ~1.3k units,
  // a dreadnought's battery ~4k, a capital's death ~9k, a First One's death the whole sky.
  // `drive` is the per-ship engine emitter: a fighter is heard to ~470 units, a 1-km destroyer to ~5.4k.
  const HEAR={gun:[900,110],artillery:[4500,140],beam:[1100,120],engine:[250,0,4],drive:[420,0,5,1200],flyby:[400,0,2.5],ion:[12000,0],hit:[500,40],whizz:[360,0],debris:[420,0,.5],boom:[2200,4000,9000,60000]};
  function range(kind,size){
   const sz=Math.max(1,num(size,30));
   if(kind==='explosion')return HEAR.boom[clamp(Math.round(num(size,0)),0,3)];
   const h=HEAR[kind]||HEAR.gun;if(h[3]&&sz>h[3])return h[0]+h[2]*h[3]+20*Math.sqrt(sz-h[3]);// giant hulls: square-root growth past the cap
   return h[0]+h[1]*Math.sqrt(sz)+(h[2]||0)*sz;
  }
  // Stereo placement for the one-shot pool where no PannerNode exists (and the legacy numbers).
  function place(x,y,z,R=range('gun')){
   const dx=num(x,L.x)-L.x,dy=num(y,L.y)-L.y,dz=num(z,L.z)-L.z,d=Math.hypot(dx,dy,dz);
   let rx=-L.fz,rz=L.fx;const rl=Math.hypot(rx,rz);// right = forward x up(0,1,0)
   const pan=rl>1e-6&&d>1e-6?clamp((dx*rx+dz*rz)/rl/d,-1,1)*.7:0;
   const {u,g}=distGain(d,R);
   return {d,pan,R,u,heard:d<R,gain:g,cutoff:18000*Math.pow(400/18000,u),x:num(x,L.x),y:num(y,L.y),z:num(z,L.z)};
  }
  // A 3D panner (HRTF or equal-power) with no distance attenuation of its own; falls back to stereo.
  function panner(model,pos){
   const p=mk('createPanner');
   if(!p){const s=mk('createStereoPanner');if(s)set(s.pan,pos?pos.pan||0:0,now());return s;}
   try{p.panningModel=model;p.distanceModel='inverse';p.refDistance=1;p.maxDistance=1e9;p.rolloffFactor=0;}catch(e){}
   if(pos)placePanner(p,pos.x,pos.y,pos.z,true);return p;
  }
  function localDir(x,y,z){
   const rx=x-L.x,ry=y-L.y,rz=z-L.z,Rx=L.fy*L.uz-L.fz*L.uy,Ry=L.fz*L.ux-L.fx*L.uz,Rz=L.fx*L.uy-L.fy*L.ux;// right = forward x up
   const lx=rx*Rx+ry*Ry+rz*Rz,ly=rx*L.ux+ry*L.uy+rz*L.uz,lz=-(rx*L.fx+ry*L.fy+rz*L.fz),n=Math.hypot(lx,ly,lz);
   return n>1e-9?[lx/n,ly/n,lz/n]:[0,0,-1];
  }
  const toLocal=(ox,oy,oz)=>{const Rx=L.fy*L.uz-L.fz*L.uy,Ry=L.fz*L.ux-L.fx*L.uz,Rz=L.fx*L.uy-L.fy*L.ux;return [ox*Rx+oy*Ry+oz*Rz,ox*L.ux+oy*L.uy+oz*L.uz,-(ox*L.fx+oy*L.fy+oz*L.fz)];};
  // Moves a panner to (x,y,z) (world) only when its direction from the ear has turned by more than
  // ~1.5 degrees (0.75 for HRTF voices), or always when `jump`.
  function placePanner(p,x,y,z,jump){
   if(!p)return;const d=localDir(x,y,z);
   if(p.pan&&!p.positionX){// stereo fallback: pan from the local x
    const v=clamp(d[0],-1,1)*.8;if(jump)set(p.pan,v,now());else if(Math.abs(v-(p.__pan??9))>.02){p.__pan=v;aim(p.pan,v,now(),.03);}return;}
   const o=p.__dir,lim=p.panningModel==='HRTF'?.999914:.99966;
   if(!jump&&o&&o[0]*d[0]+o[1]*d[1]+o[2]*d[2]>lim)return;
   p.__dir=d;
   try{if(p.positionX){p.positionX.value=d[0];p.positionY.value=d[1];p.positionZ.value=d[2];}else if(p.setPosition)p.setPosition(d[0],d[1],d[2]);}catch(e){}
  }

  // ---- one-shot pool (explosions, events, legacy weapon calls): admitted by priority ----
  function prune(t=now()){for(let i=voices.length-1;i>=0;i--)if(voices[i].end<=t){try{voices[i].out.disconnect();}catch(e){}voices.splice(i,1);}}
  function kill(v,t=now()){
   const p=v.out.gain;call(p,'cancelScheduledValues',t);aim(p,0,t,.012);ramp(p,0,t+.05);
   v.src.forEach(s=>stop(s,t+.05));v.end=t+.05;v.killed=true;
  }
  function admit(style,prio,limit){
   const t=now(),c=clock();prune(t);
   if(limit){const r=(recent[style]||[]).filter(x=>c-x<.025);recent[style]=r;if(r.length>=2){stats.dropped++;return false;}r.push(c);}
   const live=voices.filter(v=>!v.killed);
   if(live.length>=maxVoices){
    let low=live[0];for(const v of live)if(v.prio<low.prio)low=v;
    if(!(prio>low.prio)){stats.dropped++;return false;}
    kill(low,t);voices.splice(voices.indexOf(low),1);// released immediately; its 50ms tail is not counted
   }
   return true;
  }
  // out gain -> distance lowpass -> panner -> bus (+ a far-hall send growing with distance)
  function voice(style,prio,pos,g,cutoff,build,limit=true,bus='weapons'){
   if(!running()||opt.solo!=null)return false;// solo (measurement): no one-shots
   if(!admit(style,prio,limit))return false;
   const t=now(),out=gain(0);if(!out){stats.dropped++;return false;}
   const model=perf.hrtf&&pos.d<600&&pos.u<.35?'HRTF':'equalpower';set(out.gain,g*trimOf(model),t);
   const lp=filter('lowpass',cutoff,.5),pan=panner(model,pos);
   link(out,lp,pan,graph.B[bus]||graph.sfxIn);
   if(graph.farIn&&pos.u>.25&&bus!=='engines'&&bus!=='ambience'){const fs=gain(.12*smooth(.25,.9,pos.u));link(lp,fs,graph.farIn);}
   const r=build(t,out)||{},v={style,prio,out,src:(r.src||[]).filter(Boolean),end:t+num(r.dur,.5)+.05,killed:false};
   voices.push(v);stats.played++;stats.peak=Math.max(stats.peak,voices.filter(x=>!x.killed).length);
   return v;
  }

  // ---- weapon recipes (the synth fallback): each returns {src,dur}; everything routes through `out` ----
  // Rule: nothing tonal below ~150 Hz and no falling low tones. A low sine sliding down
  // over noise reads as a raspberry, not a gun. Weight comes from noise, not from pitch.
  const R={
   laser(t,o){const f=jit(1150,.1),a=osc('sine',f,t,t+.14),b=osc('sine',f*1.5,t,t+.14),g=env(gain(),t,.002,.24,.12),g2=env(gain(),t,.002,.07,.08);
    expo(P(a,'frequency'),f*.36,t+.11);expo(P(b,'frequency'),f*.5,t+.1);link(a,g,o);link(b,g2,o);return{src:[a,b],dur:.14};},
   phaser(t,o){const f=jit(620,.05),a=osc('sine',f,t,t+.46),b=osc('sine',f*1.01,t,t+.46),c=osc('triangle',f*2,t,t+.46),vib=osc('sine',7,t,t+.46),vg=gain(f*.012),g=gain(),lp=filter('lowpass',3200,.5);
    link(vib,vg,P(a,'frequency'));set(P(g,'gain'),0,t);ramp(P(g,'gain'),.13,t+.05);ramp(P(g,'gain'),.1,t+.34);ramp(P(g,'gain'),0,t+.44);
    const cg=gain(.25);link(a,g);link(b,g);link(c,cg,g);link(g,lp,o);return{src:[a,b,c,vib],dur:.46};},
   pulse(t,o){const z=osc('triangle',jit(900,.08),t,t+.16),zg=env(gain(),t,.002,.22,.14),ns=noiseSrc(t,t+.04,1),hp=filter('highpass',1500,.7),ng=env(gain(),t,.001,.25,.03);
    expo(P(z,'frequency'),420,t+.13);link(z,zg,o);link(ns,hp,ng,o);return{src:[z,ns],dur:.16};},
   kinetic(t,o){const n=2+Math.floor(Math.random()*3),src=[],bp=filter('bandpass',jit(2200,.15),1);link(bp,o);
    for(let i=0;i<n;i++){const s=t+i*(.055+Math.random()*.02),ns=noiseSrc(s,s+.025,1),g=env(gain(),s,.001,.6,.02);link(ns,g,bp);src.push(ns);}
    return{src,dur:n*.075+.03};},
   plasma(t,o){const ns=noiseSrc(t,t+.34,1),bp=filter('bandpass',1400,2),ng=env(gain(),t,.01,.5,.32),a=osc('triangle',jit(560,.08),t,t+.3),ag=env(gain(),t,.01,.12,.26);
    if(bp)expo(bp.frequency,650,t+.3);expo(P(a,'frequency'),360,t+.26);link(ns,bp,ng,o);link(a,ag,o);return{src:[ns,a],dur:.34};},
   organic(t,o){const ns=noiseSrc(t,t+.32,1),bp=filter('bandpass',900,4),g=env(gain(),t,.02,.7,.3);
    if(bp){expo(bp.frequency,2400,t+.1);expo(bp.frequency,1200,t+.3);}link(ns,bp,g,o);return{src:[ns],dur:.32};},
   'ion-charge'(t,o){const a=osc('triangle',220,t,t+4.6),b=osc('sine',440,t,t+4.6),lp=filter('lowpass',600,1),g=gain(),trem=osc('sine',5,t,t+4.6),tg=gain(.25);
    expo(P(a,'frequency'),660,t+4.4);expo(P(b,'frequency'),1320,t+4.4);if(lp)expo(lp.frequency,3000,t+4.4);expo(P(trem,'frequency'),16,t+4.4);
    set(P(g,'gain'),0,t);ramp(P(g,'gain'),.04,t+.6);ramp(P(g,'gain'),.14,t+4.2);ramp(P(g,'gain'),0,t+4.55);
    const vca=gain(.75);link(trem,tg,P(vca,'gain'));link(a,lp);link(b,lp);link(lp,vca,g,o);return{src:[a,b,trem],dur:4.6};},
   'ion-fire'(t,o){const c=noiseSrc(t,t+.08,1),cg=env(gain(),t,.001,.6,.06),body=noiseSrc(t,t+1.6,1),lp=filter('lowpass',7000,.5),bg=env(gain(),t,.004,.7,1.5),
    ring=osc('sine',1250,t,t+.9),rg=env(gain(),t,.003,.06,.8);
    if(lp)expo(lp.frequency,300,t+1.4);link(c,cg,o);link(body,lp,bg,o);link(ring,rg,o);return{src:[c,body,ring],dur:1.6};},
   arc(t,o){const ns=noiseSrc(t,t+.3,1),bp=filter('bandpass',2400,.9),g=gain();
    set(P(g,'gain'),0,t);for(let s=.015;s<.27;s+=.015)ramp(P(g,'gain'),Math.random()<.45?.3*Math.random()+.05:0,t+s);ramp(P(g,'gain'),0,t+.29);
    link(ns,bp,g,o);return{src:[ns],dur:.3};},
   rail(t,o){const ns=noiseSrc(t,t+.03,1),hp=filter('highpass',1200,.7),tg=env(gain(),t,.001,.6,.025),a=osc('sine',jit(1800,.05),t,t+.6),b=osc('sine',2710,t,t+.6),rg=env(gain(),t,.002,.08,.55);
    link(ns,hp,tg,o);link(a,rg);link(b,rg);link(rg,o);return{src:[ns,a,b],dur:.6};},
   beam(t,o){const f=jit(440,.04),a=osc('sine',f,t,t+.56),b=osc('sine',f*1.5,t,t+.56),c=osc('triangle',f*2,t,t+.56),trem=osc('sine',11,t,t+.56),tg=gain(.3),vca=gain(.7),g=gain(),lp=filter('lowpass',2600,.5);
    link(trem,tg,P(vca,'gain'));set(P(g,'gain'),0,t);ramp(P(g,'gain'),.11,t+.06);ramp(P(g,'gain'),.09,t+.44);ramp(P(g,'gain'),0,t+.54);
    const cg=gain(.3);link(a,vca);link(b,vca);link(c,cg,vca);link(vca,g,lp,o);return{src:[a,b,c,trem],dur:.56};}
  };

  // ---- recorded samples ----
  // audio/manifest.json maps roles to files. Loops carry their loop points (the build pads each
  // loop with its own wrap-around, so any MP3 decoder delay still loops seamlessly). Groups say
  // what loads when: `core` at the first gesture, `fleet[N]` when fleet N is in the war, and
  // everything else on first use.
  const SMP={},LAZY={},LOOPS=new WeakMap(),LAST_TAKE=new WeakMap();
  // The recording provides texture, the authored envelope provides the discharge.
  // Preparing a compact mono buffer once avoids building a synthesizer for every bolt.
  const SHOT_CACHE=new WeakMap(),PROCEDURAL=new Map(),META=new WeakMap(),PREPARED=[],TAKE_IDS=new WeakMap();let preparedBytes=0,takeId=0;
  const takeKey=b=>{if(!b)return 0;if(!TAKE_IDS.has(b))TAKE_IDS.set(b,++takeId);return TAKE_IDS.get(b);};
  function recordingInfo(b){
   if(META.has(b))return META.get(b);let peak=0,onset=0,data=null;
   try{
    data=b.getChannelData(0);
    for(let i=0;i<data.length;i++)peak=Math.max(peak,Math.abs(data[i]));
    // Require several strong samples in a millisecond. A lone click in the encoder
    // pre-roll should not move the whole transient ahead of the recording.
    const sr=num(b.sampleRate,44100),n=Math.max(1,Math.round(.001*sr)),limit=Math.min(data.length,Math.round(sr*.25));
    const threshold=Math.max(.0001,peak*.055),required=Math.max(2,Math.ceil(n*.15));
    let strong=0;
    for(let i=0;i<limit;i++){
     if(Math.abs(data[i])>=threshold)strong++;
     if(i>=n&&Math.abs(data[i-n])>=threshold)strong--;
     if(strong>=required){onset=Math.max(0,i-n)/sr;break;}
    }
   }catch(e){}
   const m={peak,onset,data};META.set(b,m);return m;
  }
  function dischargeBuffer(style,size,fleet,recording=null,take=0,physical=null){
   const shape=SHOT_SHAPES[style]||SHOT_SHAPES.laser,cls=num(size,20)>=180?'c':num(size,20)>=45?'m':'f';
   const key=style+':'+cls+':'+num(fleet,0)+':'+take+':'+takeKey(physical);
   let cache=recording&&SHOT_CACHE.get(recording);if(recording&&!cache){cache=new Map();SHOT_CACHE.set(recording,cache);}
   const store=cache||PROCEDURAL;if(store.has(key))return store.get(key);
   const sr=num(ctx.sampleRate,44100),weight=cls==='c'?1.26:cls==='m'?1.1:1,dur=shape.duration*weight;
   const b=mk('createBuffer',1,Math.max(16,Math.ceil(sr*dur)),sr);if(!b||!b.getChannelData)return recording;
   const d=b.getChannelData(0),m=recording?recordingInfo(recording):null,input=m&&m.data,rs=recording?num(recording.sampleRate,sr):sr;
   const hit=physical?recordingInfo(physical):null,hs=physical?num(physical.sampleRate,sr):sr;
   const recGain=m&&m.peak>1e-5?Math.min(2,.62/m.peak):0,hitGain=hit&&hit.peak>1e-5?Math.min(2,.47/hit.peak):0;
   let seed=(num(fleet,0)*733+take*7919+Math.round(recGain*31991+hitGain*15371)+style.split('').reduce((a,c)=>a+c.charCodeAt(0)*37,193))>>>0;
   const rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/2147483648-1;};
   const pitch=(.91+(num(fleet,0)%9)*.022+.016*rand())/weight;
   // State-variable filters ring sympathetically with the attack. Normalise
   // their drive by bandwidth so changing the sample rate keeps the same body.
   const coeff=hz=>2*Math.sin(Math.PI*Math.min(.27,hz*pitch/sr));
   const decay=seconds=>Math.exp(-1/(seconds*weight*sr));
   const body=coeff(shape.body),mid=coeff(shape.sweep[1]),edge=coeff(shape.edge);
   const lowD=decay(.005),midD=decay(shape.width),highD=decay(.00055);
   const lowIn=Math.sqrt(2*(1-lowD)),midIn=Math.sqrt(2*(1-midD)),highIn=Math.sqrt(2*(1-highD));
   const bendD=decay(shape.sweep[2]),bodyD=decay(shape.decay),snapD=decay(.008),recordD=decay(shape.duration*.32);
   const second=shape.second?Math.round(sr*shape.second[0]*weight*(1+.055*rand())):-1;
   const gap=shape.gap||0,close=sr*.014*weight,open=sr*.002*weight;
   const rise=1-decay(.00038),snapGain=hitGain?.88:1,colour=1-Math.exp(-2*Math.PI*5750/sr);
   const [bass,voice,bright]=shape.mix;
   let lo=0,lb=.68,centre=0,cb=.84,hi=0,hb=1,air=0,warm=0,pk=0;
   let bend=coeff(shape.sweep[0])-mid,bodyEnv=1,echo=0,bounce=0,recEnv=1,strike=1;
   for(let i=0;i<d.length;i++){
    if(i===second){bounce=shape.second[1];bodyEnv+=bounce*.36;}
    echo+=rise*(bounce-echo);
    const snap=strike+echo;
    const t=i/sr,attack=Math.min(1,t/.00065),tail=Math.min(1,(d.length-1-i)/(.027*sr));
    let rec=0,contact=0;
    if(recGain){const at=(m.onset+t)*rs,j=Math.floor(at),k=at-j;rec=((input[j]||0)*(1-k)+(input[j+1]||0)*k)*recGain;}
    if(hitGain){const at=(hit.onset+t)*hs,j=Math.floor(at),k=at-j;contact=((hit.data[j]||0)*(1-k)+(hit.data[j+1]||0)*k)*hitGain;}
    // Retain the fleet voice, but give the shared physical layer and its
    // upper harmonics a shorter life. Only filtered texture reaches the mix.
    const grain=rand(),excite=grain*bodyEnv,point=mid+bend;
    lo+=body*lb;lb=lowD*lb-body*lo+excite*lowIn;
    centre+=point*cb;cb=midD*cb-point*centre+excite*midIn;
    hi+=edge*hb;hb=highD*hb-edge*hi+grain*highIn;
    const ring=(lb*bass+cb*voice)*(.68+.25*snap)+hb*bright*(snap*snapGain+.19*bodyEnv);
    const texture=rec*recEnv+contact*(.68*recEnv+.32*snap);
    air+=colour*(texture-air);warm+=colour*(air-warm);
    // Pull the first pulse down just before a second strike, including
    // the recordings. Otherwise a full-level take fills that gap.
    const notch=gap&&i<second?gap*smooth(0,close,close+i-second)*smooth(0,open,second-i):0;
    d[i]=(ring+warm)*attack*tail*tail*(1+.42*strike+.24*echo)*(1-notch);
    pk=Math.max(pk,Math.abs(d[i]));
    bend*=bendD;bodyEnv*=bodyD;bounce*=snapD;strike*=snapD;recEnv*=recordD;
   }
   // Round only the crests. A little third harmonic keeps low notes present
   // on small speakers, while every take leaves the same headroom for the mix.
   if(pk>0)for(let i=0;i<d.length;i++){const x=d[i]/pk;d[i]=.78*x*(1.34-.34*x*x);}
   return rememberBuffer(store,key,b);
  }
  // All prepared transients share one FIFO budget, including contact and blast layers.
  function rememberBuffer(store,key,b){
   store.set(key,b);
   const bytes=b.length*4*num(b.numberOfChannels,1);
   PREPARED.push({store,key,bytes});preparedBytes+=bytes;
   while(preparedBytes>12*1024*1024&&PREPARED.length){const old=PREPARED.shift();old.store.delete(old.key);preparedBytes-=old.bytes;}
   return b;
  }
  const DIRECT={weapons:[],impacts:[],details:[],flyby:[],explosions:[]},BURST=new Map();
  function direct(kind,pos,key,priority=0){
   const t=clock(),q=DIRECT[kind],near=pos.d<Math.min(pos.R*.24,700)||priority>=2;
   if(!q)return true;
   const window=kind==='flyby'?.7:kind==='explosions'?.12:kind==='details'?.2:.09;
   while(q.length&&t-q[0].t>window)q.shift();
   const cap=kind==='flyby'?2:kind==='details'?2:kind==='explosions'?5:near?5:2;
   const relevant=q.filter(e=>near||!e.near).length;
   const last=key!=null?BURST.get(key):null,spacing=kind==='weapons'?.027:kind==='impacts'?.042:.08;
   if(relevant>=cap||last!=null&&t-last<spacing){stats.directed++;stats.dropped++;return false;}
   q.push({t,near});if(key!=null){BURST.set(key,t);if(BURST.size>512){for(const [id,at] of BURST)if(t-at>2)BURST.delete(id);if(BURST.size>512)BURST.delete(BURST.keys().next().value);}}
   return true;
  }
  const isScore=role=>/^(music$|stinger$|score-)/.test(role);
  function pick(a){
   if(a.length<2)return a[0];
   const last=LAST_TAKE.get(a),n=Math.floor(Math.random()*(a.length-(last==null?0:1))),i=last!=null&&n>=last?n+1:n;
   LAST_TAKE.set(a,i);return a[i];
  }
  let manifest=null,base='',loadedAt=null,laterAsked=false,pendingFleets=null;
  const bytes={loaded:0,decoded:0},sampleBudget=clamp(num(opt.sampleBudgetBytes,64*1024*1024),4*1024*1024,64*1024*1024);
  const pcmSize=b=>num(b.length,0)*num(b.numberOfChannels,1)*4;
  const bank=new Map(),sourceFile=new WeakMap();
  let busy=0,ready=Promise.resolve(),finish=null;
  function want(role){
   const files=LAZY[role];if(!files||bank.has(role))return;
   // Adjacent drives vary the shared exhaust over one loop per fleet/class.
   // Repeated short sounds benefit most from several different recordings.
   const loop=manifest.loops?.[files[0]],frequent=/^(shot|hit-|whizz-|combat-|explosion[01]|whoosh-0|artillery)/.test(role);
   const limit=loop?(role==='combat-thruster'?2:1):frequent?4:2;
   bank.set(role,{role,files:files.slice(),limit,takes:[]});
   pump();
  }
  function releaseRole(job){
   bank.delete(job.role);
   if(SMP[job.role]===job.takes)delete SMP[job.role];
   while(job.takes.length)bytes.decoded-=pcmSize(job.takes.pop());
  }
  // Later arrivals (especially cockpit loops) can replace spare takes, never
  // the only recording of another active sound. Playing voices finish normally.
  function makeRoom(n){
   while(bytes.decoded+n>sampleBudget){
    let donor=null;
    for(const j of bank.values())if(j.takes.length>(donor?donor.takes.length:1))donor=j;
    if(!donor)break;
    const spare=donor.takes.pop();bytes.decoded-=pcmSize(spare);
    donor.files.unshift(sourceFile.get(spare));donor.full=true;
   }
  }
  async function loadTake(job){
   const {role,files,takes}=job,file=files.shift();
   try{
    const response=await fetch(base+file);if(response.ok===false||bank.get(role)!==job)return;
    const data=await response.arrayBuffer();bytes.loaded+=data.byteLength;
    if(bank.get(role)!==job)return;
    const buf=await ctx.decodeAudioData(data);
    if(!buf||bank.get(role)!==job)return;
    const n=pcmSize(buf);if(n>sampleBudget)return;
    if(!takes.length)makeRoom(n);
    if(bytes.decoded+n>sampleBudget){job.full=true;files.unshift(file);return;}
    bytes.decoded+=n;
    const lp=manifest.loops?.[file];if(lp)LOOPS.set(buf,lp);
    sourceFile.set(buf,file);takes.push(buf);SMP[role]=takes;
    if(unlocked&&role==='ambience')startBeds();
   }catch(e){} // A missing or corrupt file leaves the next take eligible.
  }
  // Limit simultaneous fetches and decodes on phones. Publish each take as
  // soon as it arrives, preferring roles with the fewest recordings so far.
  function pump(){
   while(busy<4){
    let job=null;
    for(const j of bank.values()){
     if(j.busy||j.full||!j.files.length||j.takes.length>=j.limit)continue;
     if(j.takes.length&&bytes.decoded>=sampleBudget)continue;
     if(!job||j.takes.length<job.takes.length)job=j;
     if(!job.takes.length)break;
    }
    if(!job)break;
    if(!finish)ready=new Promise(resolve=>{finish=resolve;});
    busy++;job.busy=true;
    loadTake(job).then(()=>{busy--;job.busy=false;pump();});
   }
   if(!busy&&finish){finish();finish=null;}
  }
  const B={amb:null,ambG:null};
  function useSamples(map){
   for(const k in map||{}){if(isScore(k))continue;const a=[].concat(map[k]).filter(Boolean);if(a.length)SMP[k]=a;}
   if(unlocked)startBeds();return Object.keys(SMP);
  }
  function loopPoints(b){return LOOPS.get(b)||null;}
  async function loadSamples(url){
   if(!ctx||typeof fetch!=='function'||typeof ctx.decodeAudioData!=='function')return[];
   try{
    const r=await fetch(url);if(!r.ok)return[];
    const man=await r.json();manifest=man;base=url.replace(/[^/]*$/,'');loadedAt=now();
    const groups=man.groups,core=groups?new Set(groups.core||[]):null;
    for(const [role,files] of Object.entries(man.roles||{})){
     if(isScore(role))continue;
     LAZY[role]=[].concat(files);
     if(core?core.has(role):!/^engine-/.test(role))want(role);
    }
    if(pendingFleets)prepare(pendingFleets);
    await ready;
    await limiterP;
    return Object.keys(SMP);
   }catch(e){return[];}
  }
  // Stream what a war needs: its fleets' guns, beams, engines and death styles.
  function prepare(fleets){
   pendingFleets=[].concat(fleets||[]).filter(f=>f!=null&&f>=0);
   if(!manifest||!manifest.groups)return Promise.resolve(0);
   const {fleet={},core=[],soon=[],later=[]}=manifest.groups,roles=new Set();
   for(const f of pendingFleets)for(const r of fleet[f]||[])roles.add(r);
   for(const r of soon)roles.add(r);
   const keep=new Set([...core,...later,...roles]);
   let freed=false;
   for(const r of Object.values(fleet).flat())if(!keep.has(r)&&bank.has(r)){releaseRole(bank.get(r));freed=true;}
   if(freed)for(const job of bank.values())job.full=false;
   for(const r of roles)want(r);
   pump();
   return ready.then(()=>[...roles].map(r=>SMP[r]?.length||0));
  }
  function has(role){if(SMP[role])return true;want(role);return false;}
  function sample(role,t,o,rate=1,g=1,loop=false,buf=null,offset=0,direct=false){
   const b=buf||SMP[role]&&pick(SMP[role]),s=b&&mk('createBufferSource');if(!s)return null;
   const lp=loop&&LOOPS.get(b);
   try{s.buffer=b;s.loop=loop;if(lp){s.loopStart=lp[0];s.loopEnd=lp[1];}}catch(e){}set(s.playbackRate,rate,t);const sg=direct?null:gain(g);if(sg)link(s,sg,o);else link(s,o);
   let off=offset;if(lp){const len=lp[1]-lp[0];off=lp[0]+((offset%len)+len)%len;}
   try{s.start(t,Math.max(0,off));}catch(e){try{s.start(t);}catch(_){}}return{src:s,dur:num(b.duration,1)/rate,g:sg,buf:b};
  }

  // Only environmental sound loops. Music, score stems and stingers never load or start.
  function startBeds(){
   if(!graph||!running())return;const t=now();
   if(SMP.ambience&&!B.amb){const r=sample('ambience',t+.05,graph.B.ambience,1,0,true);if(r){B.amb=r.src;B.ambG=r.g;B.ambTarget=.1*Math.pow(distant,1.7);aim(P(r.g,'gain'),B.ambTarget,t,.6);}}
  }
  function coda(){return false;}
  function stinger(){return false;}
  // Ducking: big hits push buses down for a moment, to keep their attacks distinct.
  let dipFrom=0,dipUntil=-1;
  function duck(buses,depth,hold,release=.6,t0=now()){
   if(!graph)return;
   // A shallower duck never interrupts the brief dip already in progress.
   for(const b of buses){const p=P(graph.D[b],'gain');if(!p||t0<dipUntil&&t0>=dipFrom)continue;call(p,'cancelScheduledValues',t0);aim(p,depth,t0,.03);aim(p,1,t0+hold,release);}
  }

  // ---- emitters and virtual voices ----
  // em: {id,bus,role,buf,loop,x,y,z,vx,vy,vz,ox,oy,oz,cone,R,level,prio,t0,dur,rate,gain,seen,voice,lp,air,phase}
  const EM=new Map();let frame=0;
  // Chrome's HRTF comes out ~3 dB louder than equal-power at the same gain (measured: +3.1..3.3 dB front
  // and side, +1.25 behind), so a voice handed between the two models would jump; HRTF voices are trimmed.
  const HRTF_TRIM=.708,trimOf=m=>m==='HRTF'?HRTF_TRIM:1;
  const groupOf=(b,e)=>b==='engines'?(e&&e.rumble?'rumble':'engines'):b==='impacts'?'impacts':'weapons';
  // rumble is a ceiling for capitals, not a reservation: fighters get whatever engine voices capitals don't use
  let rumbleUsed=0;const capOf=g=>g==='engines'?budget.engines-rumbleUsed:g==='rumble'?Math.min(budget.rumble||0,budget.engines):budget[g]||0;
  function emitter(id,o){let e=EM.get(id);if(!e){e={id,voice:null,old:[],t0:now(),seen:frame,rate:1,gain:1,level:1,prio:0,phase:0,air:true,...o};EM.set(id,e);}else{
   if(e.loop&&(o.role&&e.role!==o.role||o.buf&&e.buf!==o.buf)){if(e.voice){releaseVoice(e.voice);e.old.push(e.voice);e.voice=null;}e.buf=null;}
   Object.assign(e,o);
  }e.seen=frame;return e;}
  // One voice for one emitter: source -> gain -> air lowpass -> panner -> bus, plus a far-hall send.
  // Voice chains are pooled per group (gain -> air lowpass -> panner -> bus, plus a far-hall send):
  // a new shot creates only its buffer source. Building and tearing down four nodes for every one
  // of ~30 shots a second cost the render thread more than all the voices themselves (measured).
  const POOL={engines:[],rumble:[],weapons:[],impacts:[]};
  function acquire(group,model,e){
   const t=now(),pool=POOL[group];let slot=null;
   for(const s of pool)if(!s.busy&&t>=s.freeAt&&(!slot||s.model===model&&slot.model!==model))slot=s;
   if(!slot&&pool.length<Math.ceil((group==='engines'?budget.engines:capOf(group))*1.6)+2){
    const g=gain(0),lp=filter('lowpass',18000,.5),pn=panner(model,e);link(g,lp,pn,graph.B[group]);
    let fs=null;if(graph.farIn&&group!=='engines'&&group!=='rumble'){fs=gain(0);link(lp,fs,graph.farIn);}
    slot={g,lp,pn,fs,model,busy:false,freeAt:0,cut:0};pool.push(slot);
   }
   if(!slot)return null;
   slot.busy=true;
   if(slot.model!==model&&slot.pn&&'panningModel' in slot.pn){try{slot.pn.panningModel=model;}catch(er){}slot.model=model;}
   if(slot.pn&&'coneInnerAngle' in slot.pn){const c=e.cone||[360,360,1];try{slot.pn.coneInnerAngle=c[0];slot.pn.coneOuterAngle=c[1];slot.pn.coneOuterGain=c[2];}catch(er){}}
   call(slot.g.gain,'cancelScheduledValues',t);set(slot.g.gain,0,t);if(slot.fs){call(slot.fs.gain,'cancelScheduledValues',t);set(slot.fs.gain,0,t);}
   return slot;
  }
  function startVoice(e,model,fade,offset){
   const t=now(),b=e.buf||(SMP[e.role]&&pick(SMP[e.role]));if(!b)return null;e.buf=b;
   let slot=null,g,lp,pn,fs=null;
   if(e.inside){// the pilot's own guns and beams: dry, centred, not pooled (rare)
    g=gain(0);lp=filter('lowpass',e.cut||18000,.5);pn=null;link(g,lp,e.bus==='engines'?graph.insideEng:graph.insideSfx);
   }else{slot=acquire(groupOf(e.bus,e),model,e);if(!slot)return null;({g,lp,pn,fs}=slot);}
   const r=sample(null,t,g,e.rate*(e.dop||1),1,!!e.loop,b,offset,true);if(!r){if(slot)slot.busy=false;return null;}
   const v={src:r.src,g,lp,pn,fs,slot,model,t,cut:slot?slot.cut:0,end:e.loop?Infinity:t+Math.max(.05,(num(b.duration,1)-offset)/Math.max(.1,e.rate)),dying:false};
   const target=(e.cur||0)*trimOf(model);
   if(fade>0){set(g.gain,0,t);aim(g.gain,target,t,fade/3);}else set(g.gain,target,t);
   if(e.cone)orient(pn,e);
   stats.played++;return v;
  }
  function releaseVoice(v,fade=XFADE_OUT){
   if(!v||v.dying)return;v.dying=true;const t=now();
   call(v.g.gain,'cancelScheduledValues',t);aim(v.g.gain,0,t,fade/4);stop(v.src,t+fade+.05);v.end=Math.min(v.end,t+fade+.05);
   if(v.fs){call(v.fs.gain,'cancelScheduledValues',t);aim(v.fs.gain,0,t,fade/4);}
   freeSlot(v,v.end+.02);
  }
  function freeSlot(v,at){if(v.slot&&v.slot.busy){v.slot.busy=false;v.slot.freeAt=at;}if(v.slot)v.slot.cut=v.cut||v.slot.cut;}
  function orient(pn,e){if(!pn||!pn.orientationX)return;const o=toLocal(e.ox,e.oy,e.oz),q=pn.__or;if(q&&o[0]*q[0]+o[1]*q[1]+o[2]*q[2]>.9986)return;pn.__or=o;try{pn.orientationX.value=o[0];pn.orientationY.value=o[1];pn.orientationZ.value=o[2];}catch(er){}}
  // Loudness at the listener: what the voice budget ranks by.
  function audibility(e){
   const dx=e.x-L.x,dy=e.y-L.y,dz=e.z-L.z,d=Math.hypot(dx,dy,dz),ref=e.ref||e.R*.1,{u,g}=emitGain(d,e.R,ref);
   e.d=d;e.u=u;e.dg=g;
   // cone: behind the nozzles a ship is louder (the panner applies it; the ranking estimates it)
   let cone=1;if(e.cone&&d>1e-6){const c=(dx*e.ox+dy*e.oy+dz*e.oz)/d;cone=c<0?1:1-(1-e.cone[2])*c;}// c<0: listener is behind (in the exhaust)
   // ranked by the louder of now and 0.5 s ahead along its radial velocity: an incoming fighter
   // earns its voice before it arrives, not at the moment it passes
   let ahead=g;if(d>1e-6&&(e.vx||e.vy||e.vz)){const vr=(dx*((e.vx||0)-L.vx)+dy*((e.vy||0)-L.vy)+dz*((e.vz||0)-L.vz))/d;if(vr<0)ahead=emitGain(Math.max(0,d+vr*.5),e.R,ref).g;}
   const attack=!e.loop&&now()-e.t0<.05?1.65:1;
   e.aud=e.level*(e.inside?1:Math.max(g,ahead)*cone)*(1+e.prio)*attack;return e.aud;
  }
  function voiceParams(e,v,jump){
   if(!v||v.dying)return;const t=now();
   placePanner(v.pn,e.x,e.y,e.z,jump);if(e.cone)orient(v.pn,e);
   const dop=e.inside||e.noDoppler?1:doppler(e.x-L.x,e.y-L.y,e.z-L.z,(e.vx||0)-L.vx,(e.vy||0)-L.vy,(e.vz||0)-L.vz);e.dop=dop;
   // every write below happens only when the value has moved enough to hear (0.1% pitch, 0.25 dB, 0.5 dB send)
   const rate=clamp(e.rate*dop,.25,4);if(jump||!(Math.abs(rate-(v.rate||0))<.001*rate)){v.rate=rate;aim(v.src.playbackRate,rate,t,jump?.001:.05);}
   // air absorption: 18 kHz close, closing to ~1.2 kHz at the edge of hearing
   const cut=e.inside?e.cut||18000:Math.min(e.cut||18000,18000*Math.pow(1200/18000,e.u||0));
   // a plain value (an automated biquad frequency recomputes its coefficients every sample), only when it moves
   if(v.lp&&!(Math.abs(cut-(v.cut||0))<.03*cut)){v.cut=cut;if(v.slot)v.slot.cut=cut;try{v.lp.frequency.value=cut;}catch(er){}}
   // A very close pass can briefly rise above its normal engine level, then fall away.
   const lift=e.pass&&e.d>0?1+2.2*clamp(((e.ref||1)*3/e.d-1)/2,0,1):1;
   e.cur=e.gain*lift*(e.inside?1:e.dg)*(opt.mute&&opt.mute.includes(groupOf(e.bus,e))?0:1);
   const gv=e.cur*trimOf(v.model);if((!v.fading||t>v.t+XFADE_IN)&&!(Math.abs(gv-(v.gv??-1))<.029*Math.max(gv,1e-4))){v.gv=gv;aim(v.g.gain,gv,t,.04);}
   const fsv=.14*smooth(.15,.85,e.u||0)*e.gain;if(v.fs&&!(Math.abs(fsv-(v.fsv??-1))<.06*Math.max(fsv,1e-3))){v.fsv=fsv;aim(v.fs.gain,fsv,t,.1);}
  }
  // Every frame: rank each group's emitters, voice the top of each budget, hand off the rest.
  function allocate(){
   const t=now(),groups={engines:[],rumble:[],weapons:[],impacts:[]};
   for(const e of EM.values()){
    const gone=e.list?e.seen!==frame:(!e.loop&&t>e.t0+e.dur+.05)||(e.until!=null&&t>e.until);
    if(gone||e.dead){if(e.voice)releaseVoice(e.voice,e.release||XFADE_OUT);for(const o of e.old)releaseVoice(o);EM.delete(e.id);continue;}
    audibility(e);if(opt.solo!=null&&e.ship!==opt.solo)e.aud=0;
    if(e.voice&&e.voice.end<=t){freeSlot(e.voice,t);e.voice=null;if(!e.loop){e.dead=true;continue;}}
    groups[groupOf(e.bus,e)].push(e);
   }
   let hrtfLeft=budget.hrtf;const voiced=[];rumbleUsed=0;
   for(const k of ['rumble','engines','weapons','impacts']){
    const list=groups[k],cap=capOf(k);
    list.sort((a,b)=>(b.aud*(b.voice?HYSTERESIS:1))-(a.aud*(a.voice?HYSTERESIS:1)));
    for(let i=0;i<list.length;i++){
     const e=list[i],keep=i<cap&&e.aud>1e-4;
     if(!keep){if(e.voice){releaseVoice(e.voice,e.loop?XFADE_OUT:.024);e.voice=null;stats.handoffs++;}
      // a one-shot that missed its start stays virtual; loops wait for a voice
      continue;}
     voiced.push(e);if(k==='rumble')rumbleUsed++;
    }
   }
   // HRTF for the nearest few, equal-power for the rest; a model change is a crossfade.
   voiced.sort((a,b)=>a.d-b.d);
   // A voice that can't change model this frame (a one-shot, or a loop younger than 0.5 s) keeps its
   // HRTF slot, and counts first: before this, held one-shots let 11 HRTF voices run on a budget of 6.
   const held=e=>e.voice&&(!e.loop||t-e.voice.t<=.5);
   for(const e of voiced)if(held(e)&&e.voice.model==='HRTF')hrtfLeft--;
   for(const e of voiced){
    // HRTF for the nearest few that are not sweeping fast: Chrome's HRTF crossfades between azimuths
    // over tens of ms, so a fighter crossing 20 degrees a frame lagged ~100 ms behind its picture
    // (measured); equal-power follows every render quantum.
    const rx=e.x-L.x,ry=e.y-L.y,rz=e.z-L.z,wx=(e.vx||0)-L.vx,wy=(e.vy||0)-L.vy,wz=(e.vz||0)-L.vz,d2=Math.max(1,rx*rx+ry*ry+rz*rz);
    const omega=Math.hypot(ry*wz-rz*wy,rz*wx-rx*wz,rx*wy-ry*wx)/d2;e.omega=omega;
    const hold=e.voice&&e.voice.model==='HRTF'?3:2.4;// hysteresis, rad/s
    const want=held(e)?e.voice.model:perf.hrtf&&hrtfLeft>0&&!e.inside&&e.d<Math.max(300,e.R*.35)&&omega<hold?'HRTF':'equalpower';if(want==='HRTF'&&!held(e))hrtfLeft--;
    if(!e.voice){
     if(t<e.t0-.02)continue;// a whizz waits for its moment
     // Give a newly queued attack one allocation even on a slow phone frame.
     // Skip stale events after a stall and never restart a stolen voice.
     const age=t-e.t0,late=!e.loop&&age>(e.seen===frame?.15:.06);
     if(late){if(!e.list)e.dead=true;continue;}
     if(!e.loop&&age>.06)e.t0=t;
     e.cur=e.gain*(e.inside?1:e.dg);audibility(e);
     const fade=e.loop?(e.attack??XFADE_IN):0,off=e.loop?(t-e.t0)*e.rate+(e.phase||0):0;
     e.voice=startVoice(e,want,fade,off);if(e.voice){e.voice.fading=fade>0;voiceParams(e,e.voice,true);}continue;}
    if(e.voice.model!==want&&t-e.voice.t>.5&&e.loop){
     const old=e.voice,off=(t-e.t0)*e.rate+(e.phase||0);e.voice=startVoice(e,want,XFADE_IN,off);
     if(e.voice){e.voice.fading=true;voiceParams(e,e.voice,true);releaseVoice(old,XFADE_OUT);e.old.push(old);stats.modelSwaps++;}else e.voice=old;}
    voiceParams(e,e.voice,false);
   }
   for(const e of EM.values())e.old=e.old.filter(v=>v.end>t);
   // Ride only crowded volleys. A single attack stays full strength. Let
   // the first crack through and settle the sustained fire under the hits.
   let density=0;
   for(const e of voiced)if(e.bus==='weapons'&&!e.inside&&e.voice){
    density+=Math.min(1,(e.cur||0)*12)*(e.loop?.5:1);
   }
   const wg=Math.max(.41,1/Math.sqrt(1+Math.max(0,density-1.4)*.63));
   if(Math.abs(wg-(focus.w??1))>.02){const tc=wg<(focus.w??1)?.021:.135;focus.w=wg;aim(P(graph.wAuto,'gain'),wg,t,tc);}
   // Focus: a fighter passing within a few of its reference distances takes the foreground; the distant bed,
   // the bed and the capital rumble dip by up to 6 dB (0.15 s in, 0.6 s out), as a film mix would.
   let near=0;for(const e of voiced)if(e.bus==='engines'&&!e.rumble&&!e.inside&&e.d>0)near=Math.max(near,clamp(((e.ref||1)*3/e.d-1)/2,0,1));
   const fg=Math.pow(10,-6*near/20);
   if(Math.abs(fg-focus.v)>.02){const tc=fg<focus.v?.05:.2;focus.v=fg;for(const n of [graph.F.ambience,graph.B.rumble])aim(P(n,'gain'),opt.solo!=null&&n!==graph.B.rumble?0:fg,t,tc);}
  }
  const focus={v:1};
  function groupStats(){
   const t=now(),c={engines:0,rumble:0,weapons:0,impacts:0,hrtf:0,fading:0};
   for(const e of EM.values()){if(e.voice&&!e.voice.dying){const g=groupOf(e.bus,e);c[g]++;if(g==='rumble')c.engines++;if(e.voice.model==='HRTF')c.hrtf++;}for(const o of e.old)if(o.end>t)c.fading++;}
   return c;
  }

  // ---- ships: engines (and, for capitals, the hull) ----
  // list: [{id,x,y,z,vx,vy,vz,fx,fy,fz,len,fleet,cls,throttle,boost,braking}].
  // `speed` remains a fallback for old callers, never overrides an explicit throttle of zero.
  // A fighter's engine sits at its tail with a cone out of the nozzles. A capital is too big to
  // be a point: its nozzles are one emitter at the stern, and its hull a second one that rides
  // along the keel to the point nearest the ear, so a destroyer overhead is a wall that moves on.
  // Cached mono loops run at up to 16 kHz. The audible machinery is below 6 kHz.
  // A power crossfade keeps the level of uncorrelated exhaust steady through the join.
  function finishDrive(b,rms){
   const d=b.getChannelData(0),n=Math.round(b.sampleRate*.12),end=d.length-n;
   for(let i=0;i<n;i++){
    const q=i/n,k=q*q*(3-2*q);
    d[end+i]=(d[end+i]*(1-k)+d[i]*k)/Math.sqrt(1-2*k*(1-k));
   }
   let energy=0,peak=0;
   for(let i=n;i<d.length;i++){energy+=d[i]*d[i];peak=Math.max(peak,Math.abs(d[i]));}
   const scale=Math.min(3,rms/Math.sqrt(energy/end+1e-12),.86/(peak+1e-6));
   for(let i=0;i<d.length;i++)d[i]*=scale;
   LOOPS.set(b,[n/b.sampleRate,b.duration]);return b;
  }
  // A broad, noise-driven resonance. There is no continuously pitched oscillator
  // in the fallback motor, so a formation never resolves into a sustained chord.
  function driveBand(sr,hz,q){
   const w=2*Math.PI*Math.min(hz/sr,.4),a=Math.sin(w)/(2*q),b=a/(1+a),c=2*Math.cos(w)/(1+a),r=(1-a)/(1+a);
   let x1=0,x2=0,y1=0,y2=0;
   return x=>{const y=b*(x-x2)+c*y1-r*y2;x2=x1;x1=x;y2=y1;y1=y;return y;};
  }
  function fallbackDrive(fleet,cls){
   if(cls==='r'&&has('combat-rcs'))return 'combat-rcs';
   if(cls!=='b'&&cls!=='r'&&has('combat-thruster'))return 'combat-thruster';
   const hue=Math.abs(Math.floor(num(fleet,0)))%9,role='drive-fallback-'+cls+'-'+hue;if(SMP[role])return role;
   const sr=Math.min(num(ctx.sampleRate,44100),16000),b=mk('createBuffer',1,2*sr,sr);if(!b||!b.getChannelData)return null;
   const d=b.getChannelData(0),base=(cls==='c'?105:cls==='m'?143:191)*(1+.037*hue);
   const body=driveBand(sr,base,1.55),fan=driveBand(sr,base*(2.58+.09*hue),3.2),air=driveBand(sr,cls==='r'?3400:base*5,.84);
   let seed=127+hue*941;
   for(let i=0;i<d.length;i++){
    seed=(1664525*seed+1013904223)>>>0;const v=seed/2147483648-1;
    if(cls==='r')d[i]=air(v)*.23;
    else if(cls==='b'){const p=2*Math.PI*(960+20*hue)*i/sr;d[i]=.18*air(v)+.055*Math.sin(p)+.025*Math.sin(p*1.5);}
    else d[i]=1.28*body(v)+.8*fan(v)+.22*air(v);
   }
   SMP[role]=[finishDrive(b,cls==='r'?.057:cls==='b'?.078:.095)];return role;
  }
  // A source may have codec padding and a different rate from the output loop.
  function driveReader(b,sr,rate,offset){
   const data=b.getChannelData?.(0);if(!data||!data.length)return ()=>0;
   const points=loopPoints(b),inputRate=num(b.sampleRate,sr),step=rate*inputRate/sr;
   const start=points?Math.round(points[0]*inputRate):0,end=points?Math.round(points[1]*inputRate):data.length,len=Math.max(1,end-start);
   let p=start+offset*len;
   return ()=>{const i=Math.floor(p),k=p-i,v=(data[i]||0)*(1-k)+(data[i+1<end?i+1:start]||0)*k;p+=step;if(p>=end)p=start+(p-start)%len;return v;};
  }
  const DRIVE_CACHE=new Map();let builtDriveFrame=-1;
  function driveBuffer(role,cls,fleet,id=0,cabin=false){
   if(!has('combat-thruster')||!SMP[role])return null;
   const takes=SMP[role],jets=SMP['combat-thruster'],hue=Math.abs(Math.floor(num(fleet,0)));
   const take=role==='combat-thruster'?hue:Math.abs(Math.floor(num(id,0)))%2;
   const raw=takes[take%takes.length],fresh=jets[(hue+take)%jets.length];
   const key=cls+':'+takeKey(raw)+':'+takeKey(fresh);
   const cached=DRIVE_CACHE.get(key);if(cached){cached.used=frame;return cached.buf;}
   // A camera cut can expose a whole fleet in one frame. Let the original loops
   // play immediately, then prepare one new exterior blend per update. Never
   // evict a loop that is still in use just to regenerate it on the next frame.
   if(!cabin&&builtDriveFrame===frame)return null;
   if(DRIVE_CACHE.size>=32){
    for(const [k,v] of DRIVE_CACHE)if(v.used<frame-1){DRIVE_CACHE.delete(k);break;}
    if(DRIVE_CACHE.size>=32)return null;
   }
   builtDriveFrame=frame;
   const sr=Math.min(num(ctx.sampleRate,44100),16000),b=mk('createBuffer',1,sr*2,sr);if(!b||!b.getChannelData)return null;
   const d=b.getChannelData(0),heavy=cls==='c',medium=cls==='m';
   const machinery=driveReader(raw,sr,1,.11),jet=driveReader(fresh,sr,heavy?.87:medium?.96:1.1,.38);
   // Most exhaust recordings are almost entirely under 230 Hz. A faster read of
   // the same pressure fluctuations and a little rectified hull vibration give
   // them an audible register on small speakers without a second live source.
   const fan=driveReader(fresh,sr,(heavy?3.15:medium?3.58:4.02)+.09*(hue%5),.67);
   const shell=driveBand(sr,heavy?350:medium?470:630,1.2),breath=driveBand(sr,heavy?720:medium?1050:1480,1.55);
   const lp=1-Math.exp(-2*Math.PI*(heavy?1420:medium?1980:2600)/sr),hp=1-Math.exp(-2*Math.PI*(heavy?56:medium?78:110)/sr);
   let low=0,high=0,seed=347+71*hue;
   for(let i=0;i<d.length;i++){
    const motor=.67*machinery()+.48*jet();
    low+=lp*(motor-low);high+=hp*(low-high);
    seed=(1664525*seed+1013904223)>>>0;
    d[i]=low-high+.55*fan()+.65*shell(Math.abs(low))+.105*breath(seed/2147483648-1);
   }
   finishDrive(b,.1);DRIVE_CACHE.set(key,{buf:b,used:frame});return b;
  }
  function engineRole(fleet,cls){
   for(const c of [cls,cls==='m'?'c':'m',cls==='f'?'m':'f'])if(c&&(SMP[`eng-${c}-${fleet}`]||LAZY[`eng-${c}-${fleet}`]))return has(`eng-${c}-${fleet}`)?`eng-${c}-${fleet}`:fallbackDrive(fleet,cls);
   return has('engine-'+fleet)?'engine-'+fleet:fallbackDrive(fleet,cls||'f');
  }
  // A quick pressure response leads the slower spool. A sudden throttle opening
  // has a brief brighter edge. Constant power settles without repeated accents.
  function driveResponse(state,s,cls,t){
   const dt=clamp(t-state.t,0,.25),heavy=cls==='c',medium=cls==='m';
   const target=clamp(num(s.throttle,num(s.thrust,num(s.speed,.5))),0,1);
   const k=1-Math.exp(-dt/(heavy?.14:medium?.085:.046));
   state.pressure+=(target-state.pressure)*k;
   state.boost+=(clamp(num(s.boost,0),0,1)-state.boost)*k;
   state.t=t;state.burn=driveStep(state.burn,target,dt,cls);
   const burn=state.burn,rise=Math.max(0,state.pressure-burn),boost=state.boost*burn;
   const drift=Math.sin(1.37*t+state.phase)+.6*Math.sin(2.17*t+state.phase*3);
   state.rate=(heavy?.72:medium?.79:.84)+(heavy?.11:medium?.2:.31)*burn+.068*boost+.047*rise+.006*drift;
   state.power=(.026+.94*Math.pow(burn,1.25)+.51*rise+.22*boost)*(1+.031*drift);
   state.cut=(heavy?770:1100)+(heavy?2560:medium?3850:5100)*burn+3100*rise+2200*boost;
  }
  const DRIVES=new Map();
  function ships(list){
   if(!running())return 0;let n=0;const t=now();
   for(const s of list||[]){
    const cls=s.cls||'f',role=engineRole(s.fleet,cls)||fallbackDrive(s.fleet,cls);if(!role)continue;
    const len=Math.max(1,num(s.len,20)),R=range('drive',len),f=[num(s.fx,1),num(s.fy,0),num(s.fz,0)];
    const brake=clamp(num(s.braking,0),0,1),rcs=Math.max(brake,clamp(num(s.maneuver,0),0,1));
    let state=DRIVES.get(s.id);
    if(!state){
     const phase=(num(s.id,0)*2.399963)%6.283185;
     state={burn:0,pressure:0,boost:0,t:t-1/30,phase,pitch:1+.037*Math.sin(phase)};DRIVES.set(s.id,state);
    }
    driveResponse(state,s,cls,t);state.seen=frame;
    const {burn,boost,power,cut}=state,rate=state.rate*state.pitch,lvl=cls==='c'?.7:cls==='m'?.75:1;
    const tail=len*(cls==='c'?.45:.4),nx=s.x-f[0]*tail,ny=s.y-f[1]*tail,nz=s.z-f[2]*tail;
    const combined=driveBuffer(role,cls,s.fleet,s.id);
    // Reserve the full close-pass lift for a ship actually crossing the listener.
    // A chase camera parked in the exhaust should not sustain that peak level.
    const speed=Math.hypot(num(s.vx,0)-L.vx,num(s.vy,0)-L.vy,num(s.vz,0)-L.vz);
    const ref=cls==='c'?Math.min(len,1200)*.3:Math.max(12,len*3);
    const close=cls==='c'?0:1-smooth(ref,ref*3,Math.hypot(nx-L.x,ny-L.y,nz-L.z));
    const sustain=1-.4*close*(1-smooth(40,240,speed));
    emitter('n'+s.id,{ship:s.id,list:true,bus:'engines',role,freshRole:combined||role==='combat-thruster'?'combat-thruster':null,...(combined?{buf:combined}:{}),loop:true,x:nx,y:ny,z:nz,vx:s.vx,vy:s.vy,vz:s.vz,ox:-f[0],oy:-f[1],oz:-f[2],cone:[110,250,cls==='c'?.45:.55],
     R,ref,level:lvl*(.16+.84*power),gain:(cls==='f'?.83:cls==='m'?.5:.46)*power*sustain,pass:cls!=='c',rate,prio:0,rumble:cls==='c',phase:state.phase,cut,burn,braking:brake,boost});n++;
    if(rcs>.025){const r=fallbackDrive(0,'r');if(r){emitter('r'+s.id,{ship:s.id,list:true,bus:'engines',role:r,loop:true,x:s.x,y:s.y,z:s.z,vx:s.vx,vy:s.vy,vz:s.vz,
     R:Math.min(R,120+len*2),ref:Math.max(12,len),level:.34*rcs,gain:.16*Math.pow(rcs,1.2),rate:.8+.18*rcs,prio:.05,phase:state.phase%1.5,cut:2400+2500*rcs,attack:.025,release:.09});n++;}}
    if(cls==='c'){// the hull: two decorrelated rumbles either side of the keel point nearest the ear, so a
     // destroyer overhead is wide as well as deep; darker than the nozzles and with no cone
     const ax=L.x-s.x,ay=L.y-s.y,az=L.z-s.z,k=clamp(ax*f[0]+ay*f[1]+az*f[2],-len*.5,len*.5),sx=-f[2],sz=f[0],sl=Math.hypot(sx,sz)||1,w=Math.min(len,1200)*.16;
     for(const [side,id] of [[-1,'h'],[1,'g']])emitter(id+s.id,{ship:s.id,list:true,bus:'engines',role,loop:true,x:s.x+f[0]*k+side*w*sx/sl,y:s.y+f[1]*k,z:s.z+f[2]*k+side*w*sz/sl,vx:s.vx,vy:s.vy,vz:s.vz,
      R:R*.8,ref:Math.min(len,1200)*.25,level:.31,gain:.019+.044*burn,rate:rate*(side<0?.84:.8),prio:0,rumble:true,phase:state.phase+(side<0?3.1:5.3),cut:720+1040*burn});n+=2;}
   }
   for(const [id,s] of DRIVES)if(s.seen!==frame&&t-s.t>2)DRIVES.delete(id);
   return n;
  }

  // ---- weapons ----
  // A shot is a short-lived emitter at the muzzle. Near (inside 35% of its hearing radius) it
  // plays the crisp recording; further out, the thumpier far one. Takes are picked at random with
  // a little pitch and gain variation, so no two shots are identical.
  function shot(style,x,y,z,fleet,size,g=1,o={}){
   if(!running())return false;
   style=({bio:'organic',shell:'kinetic',flak:'kinetic',ion:'arc'})[o.category]||SHOT_SHAPES[o.category]&&o.category||style;
   if(style==='ion-charge')return weapon(style,x,y,z,g,fleet,size);
   style=SHOT_SHAPES[style]?style:'laser';
   const kind=style==='beam'||style==='phaser'?'beam':/^(arc|rail|ion-)/.test(style)?null:'shot';
   const near=kind==='beam'?'beam-'+fleet:'shot-'+fleet,farR=kind==='beam'?'beamfar-'+fleet:'shotfar-'+fleet;
   const R=range(kind==='beam'?'beam':'gun',size),dx=x-L.x,dy=y-L.y,dz=z-L.z,d=Math.hypot(dx,dy,dz);
   if(!o.own&&d>=R){stats.culled++;return false;}
   const big=num(size,20)>=180;
   if(!direct('weapons',{d,R},o.ship==null?null:'gun:'+o.ship+':'+(o.barrel??style),o.own?2:big?1:0))return false;
   const u=d/R,special=['weapon-'+style+'-'+fleet,'weapon-'+style].find(has);
   const role=special||(kind==null?(has(style)?style:null):u>.38&&has(farR)?farR:has(near)?near:(has(style)?style:null));
   const freshRole=/^(kinetic|rail)$/.test(style)?'combat-cannon':'combat-pulse',physical=has(freshRole)?pick(SMP[freshRole]):null;
   const buf=dischargeBuffer(style,size,fleet,role?pick(SMP[role]):null,role?0:Math.floor(Math.random()*3),physical);
   if(!buf)return weapon(style,x,y,z,g,fleet,size);
   emitter('w'+(++seq),{bus:'weapons',role:role||style,freshRole:physical?freshRole:null,buf,x,y,z,vx:0,vy:0,vz:0,R,ref:38+5*Math.sqrt(Math.max(1,num(size,20))),level:1+(big?.65:0),prio:o.own?1:big?.7:0,gain:clamp(num(g,1),0,2)*(o.own?.83:1.12)*(big?1.13:1)*jit(1,.07),rate:jit(big?.94:1,.025),dur:buf.duration||.4,inside:!!o.own,cut:o.own?11000:18000,release:.025});
   stats.transients++;
   if(d<100||o.own)duck(['engines','ambience'],.78,.035,.085);
   return true;
  }
  let seq=0;
  // Beams hold: while the page keeps a beam in the list it sounds; its attack is the fleet's beam
  // recording, its body the sustained loop, and when it leaves the list the loop releases over 0.35 s.
  // list: [{key,ax,ay,az,bx,by,bz,fleet,len}] (the emitter sits at the point of the beam nearest the ear)
  function beams(list){
   if(!running())return 0;let n=0;
   for(const b of list||[]){
    const id='b'+b.key,loop=has('beamloop-'+b.fleet)?'beamloop-'+b.fleet:fallbackDrive(b.fleet,'b');if(!loop)continue;
    const ex=b.bx-b.ax,ey=b.by-b.ay,ez=b.bz-b.az,l2=ex*ex+ey*ey+ez*ez||1,k=clamp(((L.x-b.ax)*ex+(L.y-b.ay)*ey+(L.z-b.az)*ez)/l2,0,1);
    const x=b.ax+ex*k,y=b.ay+ey*k,z=b.az+ez*k,R=range('beam',b.len)*1.1,fresh=!EM.has(id);if(fresh)stats.beams++;
    emitter(id,{list:true,bus:'weapons',role:loop,loop:true,x,y,z,vx:0,vy:0,vz:0,R,ref:30+5*Math.sqrt(Math.max(1,num(b.len,20))),level:.8,gain:.19,prio:num(b.len,20)>=180?.5:.1,attack:.045,release:.35,phase:Math.random()*2});n++;
    if(fresh&&Math.hypot(x-L.x,y-L.y,z-L.z)<R&&direct('weapons',{d:Math.hypot(x-L.x,y-L.y,z-L.z),R},'beam:'+b.key)){
     const role=has('beam-'+b.fleet)?'beam-'+b.fleet:null,buf=dischargeBuffer('beam',b.len,b.fleet,role?pick(SMP[role]):null,0,has('combat-pulse')?pick(SMP['combat-pulse']):null);
     if(buf)emitter('a'+(++seq),{bus:'weapons',role:role||'beam',buf,x:b.ax,y:b.ay,z:b.az,vx:0,vy:0,vz:0,R,ref:30+5*Math.sqrt(Math.max(1,num(b.len,20))),level:1.2,prio:.35,gain:.62,rate:jit(1,.025),dur:buf.duration||.5,release:.024});
    }
   }
   return n;
  }

  // ---- impacts, whizz-bys, damage, debris ----
  // kind: 'hull' (light), 'heavy', 'shield-ring' (deflectors ring), 'shield-hum', 'shield-crackle'
  // (a machine barrier crackles), 'sparks', 'debris', 'groan'. Heard only near the ear.
  const IMPACT_ROLE={hull:'hit-light',heavy:'hit-heavy','shield-ring':'shield-ring','shield-hum':'shield-hum','shield-crackle':'shield-crackle',sparks:'sparks',debris:'debris',groan:'groan'};
  // Contact is a short excitation of the struck material. The three modes are
  // damped resonances in Hz. Later impulses are buckling, glancing or shedding
  // fragments. One mono buffer keeps every part at the same point on the hull.
  const CONTACT={
   hull:           {len:.23,modes:[337,765,1732],decay:.036,echo:[.016,.058]},
   heavy:          {len:.46,modes:[203,358,841],decay:.065,echo:[.033,.104]},
   'shield-ring':  {len:.39,modes:[477,791,1317],decay:.087,echo:[.024]},
   'shield-hum':   {len:.33,modes:[281,302,589],decay:.066,echo:[.048,.095]},
   'shield-crackle':{len:.25,modes:[451,1088,2185],decay:.022,echo:[.012,.041,.092]},
   sparks:         {len:.16,modes:[977,1771,2875],decay:.009,echo:[.029,.039,.083]},
   debris:         {len:.52,modes:[321,947,2047],decay:.035,echo:[.067,.163,.293]},
   groan:          {len:1.05,modes:[205,286,470],decay:.14,echo:[.135,.222,.38]},
   pressure:       {len:.47,modes:[194,317,526],decay:.052,echo:[.029,.078,.136]}
  };
  const CONTACT_CACHE=new Map();
  function contactBuffer(kind,scale,body,detail){
   const key=kind+':'+scale+':'+takeKey(body)+':'+takeKey(detail);
   if(CONTACT_CACHE.has(key))return CONTACT_CACHE.get(key);
   const spec=CONTACT[kind],pressure=kind==='pressure',groan=kind==='groan';
   const weight=scale===2?1.18:scale===1?1:.86,sr=Math.min(24000,num(ctx.sampleRate,44100));
   const len=Math.ceil(sr*spec.len*weight),b=mk('createBuffer',1,len,sr);
   if(!b||!b.getChannelData)return body||detail;
   const d=b.getChannelData(0),impulse=new Float32Array(len),decay=spec.decay*weight;
   let seed=5371+spec.modes[1]*73+scale*971;
   // Excite each mode with the same seeded, uneven burst. A long, diffuse
   // pressure front and a series of dry metallic taps use different envelopes.
   const fall=Math.exp(-1/(sr*decay*(pressure?.88:groan?.7:.28)));
   let level=1,at=0,next=spec.echo[0]*weight*sr;
   for(let i=0;i<len;i++){
    if(i>=next){level=pressure?.85-.16*at:.62-.13*at;next=(spec.echo[++at]??spec.len)*weight*sr;}
    seed=(1664525*seed+1013904223)>>>0;impulse[i]=(seed/2147483648-1)*level;level*=fall;
   }
   for(let j=0;j<3;j++){
    const w=2*Math.PI*spec.modes[j]/(weight*sr),r=Math.exp(-1/(sr*decay*(1-j*.18)));
    const a=2*r*Math.cos(w),a2=r*r,k=Math.sin(w)*(.48-.065*j)/Math.sqrt(sr*decay);
    let x=0,y=0;
    for(let i=0;i<len;i++){const z=a*x-a2*y+k*impulse[i];y=x;x=z;d[i]+=z;}
   }
   // The source takes range from sub-heavy to nearly all treble. Retain their
   // transients and texture around the plate response, with softer top octaves.
   const imprint=(take,g,stretch)=>{
    if(!take)return;
    const m=recordingInfo(take);if(!m.data||!m.peak)return;
    const rate=num(take.sampleRate,sr),step=rate/(stretch*sr),src=m.data.length?m.data:take.getChannelData(0);
    const gain=g*Math.min(2,.75/m.peak),end=Math.min(len,Math.floor((src.length-m.onset*rate-1)/step));
    const k=1-Math.exp(-2*Math.PI*160/sr);
    let p=m.onset*rate,lp=0,sub=0;
    for(let i=0;i<end;i++,p+=step){
     const n=Math.floor(p),v=src[n]+(src[n+1]-src[n])*(p-n);
     lp+=.61*((step>1.4?.5*v+.25*(src[n]+src[n+1]):v)-lp);
     sub+=k*(lp-sub);
     d[i]+=(lp-.9*sub)*gain*(1-i/len)*Math.min(1,(end-i)/80);
    }
   };
   imprint(body,kind.startsWith('shield')?.29:.53,weight*1.08);
   imprint(detail,.4,weight);
   let pk=0,low=0,mid=0,bass=0;
   const k1=1-Math.exp(-2*Math.PI*(pressure?590:3110)/sr),k2=1-Math.exp(-2*Math.PI*125/sr),hp=1-Math.exp(-2*Math.PI*57/sr);
   for(let i=0;i<len;i++){
    mid+=k1*(impulse[i]-mid);low+=k2*(mid-low);
    const x=d[i]+(mid-low)*(pressure?1.18:groan?.08:.32)+low*(pressure?1.5:.48);
    bass+=hp*(x-bass);
    d[i]=(x-bass)*Math.min(1,i/(sr*(groan?.07:.001)),(len-1-i)/(sr*.024));
    pk=Math.max(pk,Math.abs(d[i]));
   }
   if(pk>0)for(let i=0;i<len;i++)d[i]*=.78/pk;
   return rememberBuffer(CONTACT_CACHE,key,b);
  }
  function impact(kind,x,y,z,size=20,g=1){
   if(!running()||!Object.prototype.hasOwnProperty.call(IMPACT_ROLE,kind))return false;
   const role=IMPACT_ROLE[kind],recorded=has(role),mass=Math.max(1,num(size,20)),heavy=kind==='heavy';
   const R=kind==='groan'?range('drive',mass)*.7:kind==='debris'?range('debris',mass):range('hit',mass)*(heavy?1.6:1),d=Math.hypot(x-L.x,y-L.y,z-L.z);
   if(d>=R){stats.culled++;return false;}
   const detail=kind==='sparks'||kind==='debris'||kind==='groan';
   if(!direct(detail?'details':'impacts',{d,R},null,heavy?1:0))return false;
   const freshRole=kind==='debris'?'combat-debris':'combat-impact';
   const physical=kind!=='groan'&&kind!=='sparks'&&has(freshRole)?pick(SMP[freshRole]):null;
   const take=recorded?pick(SMP[role]):null,scale=mass>=180?2:mass>=45?1:0;
   const buf=kind==='groan'&&take?take:contactBuffer(kind,scale,take,physical);
   if(!buf)return false;
   const cluster=detail?1:1+.38*(DIRECT.impacts.length-1);
   const rate=jit(1,detail?.12:.07),gain=clamp(num(g,1),0,2)*(detail?.3:heavy?.76:.52)/cluster;
   emitter('i'+(++seq),{bus:'impacts',role,freshRole:physical?freshRole:null,buf,x,y,z,vx:0,vy:0,vz:0,R,ref:36+.18*mass,level:detail?.48:heavy?1.6:1.1,prio:detail?0:heavy?.8:.35,gain:gain*jit(1,.07),rate,dur:(buf.duration||.4)/rate,release:.024});
   stats.hits++;if(/^shield/.test(kind))stats.shields++;
   return true;
  }
  // A bolt that passes close by: a moving emitter along its path, lined up so the whizz peaks
  // at its closest approach (tca seconds from now), with its own Doppler.
  const PEAK=new WeakMap();
  function peakAt(b){
   if(!b)return 0;if(PEAK.has(b))return PEAK.get(b);let at=num(b.duration,1)*.4;
   try{const d=b.getChannelData(0),sr=num(b.sampleRate,44100),w=Math.max(1,Math.floor(sr*.05));let best=-1;
    for(let i=0;i+w<=d.length;i+=w){let e=0;for(let j=i;j<i+w;j++)e+=d[j]*d[j];if(e>best){best=e;at=(i+w/2)/sr;}}}catch(e){}
   PEAK.set(b,at);return at;
  }
  const WH=new Map();
  function whizz(x,y,z,vx,vy,vz,tca,kinetic){
   if(!running())return false;const role=kinetic&&has('whizz-k')?'whizz-k':has('whizz-e')?'whizz-e':null;if(!role)return false;
   const at=clamp(num(tca,0),0,1),R=range('whizz'),d=Math.hypot(x+vx*at-L.x,y+vy*at-L.y,z+vz*at-L.z);
   if(d>=R||!direct('details',{d,R},null))return false;
   const buf=pick(SMP[role]),pk=peakAt(buf),t=now(),lead=Math.max(0,num(tca,0)-pk);
   const e=emitter('z'+(++seq),{bus:'impacts',role,buf,x,y,z,vx,vy,vz,R,ref:30,level:1.3,prio:.2,gain:.38*jit(1,.08),rate:jit(1,.025),dur:num(buf.duration,1)+lead});
   e.t0=t+lead;e.moving={x,y,z,vx,vy,vz,t0:t};stats.whizz++;return true;
  }
  // Damaged ships near the ear hiss and spark. list: [{id,x,y,z,len,hull(0..1)}]
  function damage(list){
   if(!running())return 0;let n=0;const c=clock();
   for(const s of list||[]){
    const hurt=1-clamp(num(s.hull,1),0,1);if(hurt<.35)continue;
    if(has('vent')){emitter('v'+s.id,{list:true,bus:'impacts',role:'vent',loop:true,x:s.x,y:s.y,z:s.z,vx:0,vy:0,vz:0,R:range('hit',s.len),ref:Math.max(15,s.len*.5),level:.3+hurt*.25,gain:.035+.09*hurt,phase:(s.id*.73)%3});n++;}
    const k='sp'+s.id;if(!(recent[k]>c)){recent[k]=c+.6+Math.random()*2.2*(1.2-hurt);impact('sparks',s.x+(Math.random()-.5)*s.len*.4,s.y,s.z+(Math.random()-.5)*s.len*.4,s.len,.35+.5*hurt);}
   }
   return n;
  }
  function moveEmitters(){
   const t=now();for(const e of EM.values())if(e.moving){const m=e.moving,k=t-m.t0;e.x=m.x+m.vx*k;e.y=m.y+m.vy*k;e.z=m.z+m.vz*k;}
  }

  // ---- legacy one-shot weapon (the synth path, and shared hardware without a per-shot emitter) ----
  function weapon(style,x,y,z,g=1,fleet,size){
   if(!running())return false;
   style=R[style]?style:'laser';
   const kind=style==='beam'||style==='phaser'?'beam':/^(arc|rail|ion-)/.test(style)?null:'shot';
   const own=fleet!=null&&kind?kind+'-'+fleet:null,role=own&&SMP[own]?own:SMP[style]?style:null;
   const ion=/^ion-/.test(style),pos=place(x,y,z,range(ion?'ion':kind==='beam'?'beam':'gun',size));
   if(!pos.heard){stats.culled++;return false;}
   const big=style==='ion-fire',base=big?3:1,prio=base+(1-pos.u)*.9;
   const build=style==='ion-charge'?R[style]:(t,o)=>{const fresh=/^(kinetic|rail)$/.test(style)?'combat-cannon':'combat-pulse',b=dischargeBuffer(style,size,fleet,role?pick(SMP[role]):null,role?0:Math.floor(Math.random()*3),has(fresh)?pick(SMP[fresh]):null);
    const r=b&&sample(null,t,o,jit(1,.025),1,false,b);return r?{src:[r.src],dur:r.dur}:R[style](t,o);};
   const v=voice(style,prio,pos,clamp(num(g,1),0,2)*(big?1:.66)*pos.gain,pos.cutoff,build);
   if(!v)return false;
   if(big&&pos.u<.6)duck(['weapons','engines'],.35+.4*pos.u,.9,.8);// an ion strike clears the air
   if(style!=='ion-charge')return true;
   return {cancel(){if(!v.killed&&v.end>now())kill(v);},get active(){return !v.killed&&v.end>now();}};
  }

  // A rising intake leaves a small gap before the .75 s release.
  // Use the details budget so a crowd of charging ships cannot bury the shot.
  function precharge(id,x,y,z,size){
   if(!running())return false;
   const pos=place(x,y,z,Math.min(950,range('gun',size)));
   if(!pos.heard||!direct('details',pos,'charge:'+id))return false;
   return !!voice('intake',.8,pos,.26*pos.gain,pos.cutoff,(t,o)=>{
    const a=osc('triangle',190,t,t+.69),g=gain(0);
    ramp(P(a,'frequency'),780,t+.64);
    ramp(P(g,'gain'),.48,t+.58);ramp(P(g,'gain'),0,t+.68);
    link(a,g,o);return{src:[a],dur:.69};
   });
  }

  // Secondary hardware has a distinct transient and body, so a torpedo tube cannot sound
  // like the same fleet's point-defence laser. Uses the existing bounded one-shot pool.
  function ordnance(category,x,y,z,fleet,size,artillery=false,own=false,signature=null){
   if(!running())return false;
   const R0=range(artillery?'artillery':'gun',size),pos=place(x,y,z,R0);
   if(!own&&!pos.heard){stats.culled++;return false;}
   const kind=category||'shell',heavy=artillery||kind==='torpedo',g=(heavy?.92:.62)*(own?.72:pos.gain);
   if(!direct('weapons',pos,null,own?2:heavy?1:0))return false;
   const v=voice('ordnance-'+kind,heavy?2.2:1.2,pos,g,pos.cutoff,(t,o)=>{
    const src=[],add=r=>{if(r)src.push(...r.src);};let dur=heavy?.75:.42;
    const burst=(at,length,f,q,level)=>{const n=noiseSrc(t+at,t+at+length,1),bp=filter('bandpass',f,q),eg=env(gain(),t+at,.002,level,length);link(n,bp,eg,o);src.push(n);};
    const recorded=[(artillery?'artillery-':'launch-')+kind,'weapon-'+kind,...(/^(flak|rail|shell)$/.test(kind)?['combat-cannon']:[])].find(has);
    if(recorded){const r=shapedSample(recorded,t,o,jit(1,.03),.8,heavy?.7:.36);if(r)src.push(r.src);}
    // Signature replaces the generic launch envelope within this voice.
    if(signature==='ion'){
     burst(0,.018,3600,.85,.82);burst(.016,.19,640,2,.65);
    }else if(signature==='sweep'){
     burst(0,.22,440,.65,.62);burst(.07,.32,1600,.8,.48);
    }else if(signature==='siege'){
     burst(0,.03,2400,.65,.9);burst(.018,.36,175,.75,.84);
    }else if(signature==='salvo'||kind==='missile'||kind==='torpedo'){
     burst(0,.026,2100,.7,.8);burst(.025,heavy?.52:.25,heavy?420:950,.55,.55);
     if(heavy)burst(.08,.24,180,.65,.45);
    }else if(kind==='flak'){
     const n=3+Math.floor(Math.random()*2);for(let i=0;i<n;i++)burst(i*(.035+Math.random()*.02),.045,2600+Math.random()*1300,.8,.65);dur=.34;
    }else if(kind==='rail'){
     add(R.rail(t,o));burst(.014,heavy?.46:.23,heavy?240:500,.65,.65);
    }else if(kind==='bio'){
     add(R.organic(t,o));burst(.035,.5,360,1.4,.55);
    }else if(kind==='plasma'||kind==='pulse'||kind==='ion'){
     add(R[kind==='ion'?'arc':kind](t,o));if(heavy)burst(.02,.6,300,.65,.8);
    }else{
     burst(0,.023,3400,.6,1);burst(.008,heavy?.45:.22,210,.55,.85);burst(.018,.13,850,.6,.45);
    }
    if(heavy){burst(.04,.32,145,.5,.42);duck(['engines','ambience'],.52,.12,.16,t);}
    return{src,dur};
   });
   return !!v;
  }

  // A recording's body can be long. Locate the useful part of swells such as a
  // hull flexing or a shock arriving, then shape the window down to true zero.
  function shapedSample(role,t,o,rate,level,duration,lead=null){
   const b=typeof role==='string'?SMP[role]&&pick(SMP[role]):role;
   if(!b)return null;
   const offset=lead==null?recordingInfo(b).onset:Math.max(0,peakAt(b)-lead*rate);
   const dur=Math.min(duration,(num(b.duration,1)-offset)/rate);
   if(!(dur>.003))return null;
   const out=gain(0);if(!out)return null;
   link(out,o);const r=sample(null,t,out,rate,1,false,b,offset,true);if(!r)return null;
   const attack=lead==null?.0015:lead*.68,hold=lead==null?.024:lead+.035;
   set(out.gain,0,t);ramp(out.gain,level,t+Math.min(attack,dur*.3));
   set(out.gain,level,t+Math.min(hold,dur*.42));
   expo(out.gain,level*.021,t+dur*.94);ramp(out.gain,0,t+dur);
   stop(r.src,t+dur+.006);return{src:r.src,dur};
  }

  // An entire formation can tear through the same point in one frame. Keep
  // the first front clear, then scale down coincident fronts, including ones
  // arriving from a different distance. The one-shot pool owns their lifetime.
  function massGain(at){
   let overlap=0;
   for(const v of voices)if(!v.killed&&v.front!=null)overlap+=v.strength*(1-smooth(.04,.32,Math.abs(at-v.front)));
   return 1/(1+overlap*.81);
  }

  function explosion(tier,x,y,z,boom,profile){
   if(!running())return false;
   tier=clamp(Math.round(num(tier,0)),0,3);
   const pos=place(x,y,z,range('explosion',tier)),d=pos.d,delay=Math.min(1.6,d/12000);
   if(!pos.heard)return farThunder(tier,pos,delay);
   const big=tier>=2;
   if(!direct('explosions',pos,null,big?2:0))return false;
   const cutoff=pos.cutoff*TIER.tone[tier],front=now()+delay,room=massGain(front);
   const strength=TIER.gain[tier]*pos.gain,g=strength*room;
   const failure=profile||['reactor','magazine','crystal','organic'][Math.floor(Math.random()*4)];
   const crystal=failure==='crystal',organic=failure==='organic',magazine=failure==='magazine';
   const rate=jit((crystal?1.19:organic?.83:1)*(tier===0?1.15:tier===3?.88:1),.052);
   const close=pos.u<.54&&room>.38,signature=boom&&has('boom-'+boom)?'boom-'+boom:null;
   const v=voice('explosion'+tier,(big?3:2)+(1-pos.u)*.9,pos,g,cutoff,(t0,o)=>{
    const t=t0+delay,src=[],dur=TIER.dur[tier];let end=0;
    const layer=(role,at,level,length,speed=1,lead=null)=>{
     const r=shapedSample(role,t+at,o,speed,level,length,lead);
     if(r){src.push(r.src);end=Math.max(end,at+r.dur);}return !!r;
    };
    const plate=contactBuffer('pressure',Math.min(tier,2));
    const hit=(at,level,speed)=>layer(plate,at,level,.46,speed);
    // A short, focused crack followed by the slower flex of the hull. The
    // pressure layer remains audible on speakers that lose the recordings' sub.
    if(close&&!layer('xcrack',0,.54,.13,rate)){
     const s=noiseSrc(t,t+.05),f=filter('bandpass',2150*rate,.84);
     link(s,f,env(gain(),t,.0015,.7,.048),o);src.push(s);end=.05;
    }
    const physical=has('combat-explosion');
    const recorded=layer('explosion'+tier,.01,physical?.38:.56,Math.min(dur,.48+tier*.33),rate);
    if(physical)layer('combat-explosion',.018,.42,Math.min(dur,.64),jit(rate,.055));
    hit(.004,recorded?(close?1.12:.75):.98,rate);
    if(signature&&close)layer(signature,.064,.25,Math.min(.72,dur),jit(1,.06));
    // Leave gaps between failures. Magazines run down a keel, a reactor
    // buckles once after a pause, and brittle shards separate very quickly.
    if(big&&room>.38&&pos.u<.72){
     const rupture=(at,level,speed)=>{
      if(!layer('explosion1',at,level,.45,speed))hit(at,level*1.38,speed);
     };
     if(magazine){
      rupture(.18,.32,jit(1.22,.07));rupture(.34,.42,jit(.97,.08));rupture(jit(.71,.1),.34,jit(1.06,.08));
     }else if(crystal){
      rupture(.13,.36,1.32);layer('xdebris',.25,.35,.64,jit(1.28,.1))||hit(.25,.33,1.52);
     }else if(organic){
      layer('vent',.09,.24,.95,.68);rupture(.33,.4,.74);
     }else{
      hit(.46,.67,.88);rupture(.48,.51,.91);
     }
     const tail=tier===3?'age-end':organic?'groan':crystal?'xtail':'capital-break';
     if(!layer(tail,magazine?.95:.77,tier===3?.32:.24,tier===3?3.45:1.86,jit(.98,.08),tier===3?.69:.29)){
      if(!layer('xtail',.84,.24,1.78,.94,.28)){
       hit(.91,.19,.62);
       if(tier===3&&src.length<9)hit(1.74,.17,.76);
      }
     }
    }
    if(tier>=1&&close)layer(has('combat-debris')?'combat-debris':'xdebris',jit(big?.64:.29,.13),.3,Math.min(.84,dur),jit(crystal?1.33:.91,.12));
    return{src,dur:delay+end+.01};
   },false,'explosions');
   if(!v)return false;
   v.front=front;v.strength=strength;
   // The visible flash precedes the pressure front at a distance. Use the
   // last few milliseconds of travel to part the volley before the hit.
   const clearAt=Math.max(now(),front-.055);
   const dip=!!(big&&pos.u<.4&&silenceAfter(clearAt,tier,pos.u));
   if(!big&&pos.u<.24&&room>.7){
    duck(['engines','ambience'],.64,.08,.13,front);
    // Leave a notch in a close volley for the collapse, then restore its tail.
    if(tier===1||pos.u<.075)duck(['weapons'],.56,.12,.085,clearAt);
   }
   return{delay,cutoff,gain:g,tier,distance:d,far:false,dip,failure};
  }
  // Give the rupture a short opening. Bring the weapons back before the
  // engine bed, so a second close action remains distinct as the hull falls.
  let lastDip=-1e9;
  function silenceAfter(t,tier,u){
   if(!graph||t-lastDip<6)return false;
   lastDip=t;stats.dips++;
   const depth=.24+.29*smooth(0,.4,u),hold=tier===3?.43:.31;
   duck(['weapons','impacts'],depth,hold*.72,.16,t+.017);
   duck(['engines','ambience'],depth,hold,.24,t+.017);
   dipFrom=t;dipUntil=t+hold+.73;
   return true;
  }
  function farThunder(tier,pos,delay){
   const k=1-(pos.d-pos.R)/(1.5*pos.R);
   if(tier<1||k<=0){stats.culled++;return false;}
   const role=tier>=2&&has('xtail')?'xtail':'explosion'+tier;
   // The direct sound has already faded to zero at the hearing radius.
   // Bring in the distant roll smoothly on the other side of that boundary.
   const g=TIER.gain[tier]*.16*k*k*smooth(1,1.1,pos.d/pos.R),cutoff=450;
   if(g<.0001){stats.culled++;return false;}
   const v=voice('thunder',1+k*.5,{...pos,u:1},g,cutoff,(t0,o)=>{
    const rumble=SMP[role]?role:contactBuffer('pressure',2);
    const r=shapedSample(rumble,t0+delay,o,jit(SMP[role]?.91:.57,.055),1,1.18+tier*.27,.18);
    return r?{src:[r.src],dur:delay+r.dur}:{src:[],dur:0};
   },true,'explosions');
   return v?{delay,cutoff,gain:g,tier,distance:pos.d,far:true}:false;
  }

  // Handle the first fleet while files decode and never repeat an old cue.
  // A snap, a spinning gate and a sustained burn have different opening speeds.
  // The same motion runs outward for the reverse recordings used by departures.
  const ARRIVAL_SWEEP={
   hyper:  {high:2430,low:285,len:.43,apex:.055},
   jump:   {high:1090,low:195,len:.94,apex:.245},
   warp:   {high:3110,low:410,len:.49,apex:.078},
   conduit:{high:1890,low:293,len:.84,apex:.155},
   rift:   {high:812, low:228,len:.86,apex:.181},
   rocket: {high:1320,low:417,len:.81,apex:.112}
  };
  function arrival(style,x,y,z,size,exit){
   if(!running()||!Object.prototype.hasOwnProperty.call(ARRIVAL_SWEEP,style))return false;
   const pos=place(x,y,z,range('gun',size)*1.6);if(!pos.heard){stats.culled++;return false;}
   const role=(exit?'exit-':'arrive-')+style,ready=has(role),big=num(size,20)>=180;
   if(!ready&&!noise)return false;
   const gate=style==='jump'||style==='conduit',front=now();
   const strength=(big?.81:.54)*pos.gain*(gate?.65:style==='rocket'?.82:1);
   const v=voice(role,1.5+(1-pos.u)+(big?1:0),pos,strength*massGain(front),Math.min(gate?4200:6700,pos.cutoff),(t,o)=>{
    const {high,low,len,apex}=ARRIVAL_SWEEP[style],rate=jit(big?.92:1.08,.05);
    const b=ready?pick(SMP[role]):null,lead=exit?len*.52:apex;
    // Reversed recordings have up to a second of near silence. Keep just the
    // intake leading into their crest so the flash and its sound stay together.
    const offset=b?Math.max(0,peakAt(b)-lead):0;
    const dur=Math.min(len,b?Math.max(.02,num(b.duration,len)-offset):len)/rate;
    const peak=Math.min(lead/rate,dur*.65),out=gain(),p=P(out,'gain');
    set(p,0,t);ramp(p,exit?.19:.68,t+Math.min(.014,peak*.4));ramp(p,1,t+peak);
    ramp(p,style==='rocket'?.69:.38,t+peak+(dur-peak)*.42);
    expo(p,.018,t+dur*.96);ramp(p,0,t+dur);link(out,o);
    const from=(exit?low:high)*rate,to=(exit?high:low)*rate,src=[];
    if(b){
     // Modulating the source makes its own moving sidebands. This keeps
     // low, rumbling takes audible on a phone without adding a separate note.
     const m=gain(style==='rocket'?.57:.72),r=sample(null,t,m,rate,1,false,b,offset,true);
     if(!r)return{src,dur:0};
     link(m,out);stop(r.src,t+dur+.005);src.push(r.src);
     const bend=f=>170+f*.32;
     const sweep=osc('sine',bend(from),t,t+dur);
     if(sweep){
      expo(sweep.frequency,bend(to),t+dur*.86);
      link(sweep,gain(style==='rocket'?.16:style==='rift'?.84:.65),m.gain);src.push(sweep);
     }
    }else{
     // Split one shared noise take into a moving lip and a slower wake.
     const s=noiseSrc(t,t+dur,rate),lip=filter('bandpass',from,1.25),wake=filter('lowpass',470*rate,-2);
     expo(P(lip,'frequency'),to,t+dur*.84);
     expo(P(wake,'frequency'),(exit?940:190)*rate,t+dur);
     link(s,lip,gain(.92),out);link(s,wake,gain(1.64),out);src.push(s);
    }
    return{src,dur};
   },true,'explosions');
   if(v){v.front=front;v.strength=strength;stats.arrivals++;}
   return !!v;
  }

  // ---- fly-bys ----
  // With emitters the passing ship's own engine already swells, pans and drops in pitch; the
  // page's predicted pass adds only the whoosh (opts.layer). Called without it, as before, it
  // plays the fleet engine with a Doppler drop too (no per-ship emitters: file://, tests).
  // The long recordings can peak well after the prediction window ends.
  // Cut a soft-edged passage around the loudest 50 ms, with a quicker approach
  // than wake. Both bands meet at the same instant, even on a very late cue.
  function passBuffer(raw,big,rate,approach){
   const sr=Math.min(num(ctx.sampleRate,44100),24000),tail=big?1.06:.69;
   const b=mk('createBuffer',1,Math.ceil((approach+tail)*sr),sr);if(!b||!b.getChannelData)return null;
   const d=b.getChannelData(0),source=raw&&recordingInfo(raw).data,pk=peakAt(raw),inputRate=raw?num(raw.sampleRate,sr):sr;
   const read=at=>{const p=at*inputRate,i=Math.floor(p);return i>=0&&i+1<source.length?source[i]+(source[i+1]-source[i])*(p-i):0;};
   const body=driveBand(sr,big?335:465,1.1),air=driveBand(sr,big?850:1690,1.15);
   const up=1-Math.exp(-2*Math.PI*(big?85:140)/sr);
   let seed=Math.floor(Math.random()*4294967296),sub=0;
   for(let i=0;i<d.length;i++){
    const t=i/sr-approach,q=t<0?-t/approach:t/tail;
    const envelope=1-q*q*(3-2*q);
    seed=(1664525*seed+1013904223)>>>0;const v=seed/2147483648-1;
    // Slow the shrill small-craft pass in parallel for body. Bring a heavy
    // hull's low wash up into the low midrange with a faster pressure layer.
    const x=source?read(pk+t*rate):0;
    const detail=source?read(pk+t*rate*(big?3.18:.49)):0;
    sub+=up*(x-sub);
    const wake=body(detail+.38*v);
    d[i]=envelope*((big?.79:.56)*(x-sub)+(big?.63:.37)*wake+.23*air(v));
   }
   return b;
  }
  function flyby(x,y,z,vx,vy,vz,fleet,size,tca,opts){
   if(!running())return false;
   const layer=!!(opts&&opts.layer);
   if(layer){
    if(opt.flybyLayer===false)return false;
    tca=clamp(num(tca,.5),0,2);
    const big=num(size,30)>150,wh='whoosh-'+(big?1:0),recorded=has(wh);
    const Rr=range('flyby',size),pc=place(num(x,0)+num(vx,0)*tca,num(y,0)+num(vy,0)*tca,num(z,0)+num(vz,0)*tca,Rr);if(!pc.heard){stats.culled++;return false;}
    if(!direct('flyby',pc,opts.ship==null?null:'pass:'+opts.ship))return false;
    const speed=Math.hypot(num(vx,0),num(vy,0),num(vz,0)),rush=smooth(150,650,speed);
    const raw=recorded?pick(SMP[wh]):null,rate=jit((big?.88:size>=45?.94:1.01)+.12*rush,.035);
    const approach=Math.max(.008,Math.min(tca,big?.57:.34,.82*Math.sqrt(Math.max(0,Rr*Rr-pc.d*pc.d))/Math.max(1,speed)));
    const buf=passBuffer(raw,big,rate,approach);if(!buf)return false;
    const t=now(),lead=Math.max(0,tca-approach),wx=num(vx,0)+L.vx,wy=num(vy,0)+L.vy,wz=num(vz,0)+L.vz;
    // The recording carries its own pitch sweep. Only the position follows the
    // world-space trajectory here. The live engine supplies its usual Doppler.
    const e=emitter('f'+(++seq),{ship:opts.ship,bus:'engines',role:wh,buf,x,y,z,vx:wx,vy:wy,vz:wz,R:Rr,ref:Math.max(32,num(size,20)*2.3),level:1.4,prio:1,gain:(big?.71:.58)*(.86+.26*rush),rate:1,noDoppler:true,dur:buf.duration});
    duck(['ambience'],.55,approach+.13,.22,t+lead);
    e.t0=t+lead;e.moving={x:num(x,0),y:num(y,0),z:num(z,0),vx:wx,vy:wy,vz:wz,t0:t};return {tca,gain:pc.gain,distance:pc.d};
   }
   const Rr=range('flyby',size),at=k=>[num(x,0)+num(vx,0)*k,num(y,0)+num(vy,0)*k,num(z,0)+num(vz,0)*k];
   tca=clamp(num(tca,.5),0,2);
   const pc=place(...at(tca),Rr);if(!pc.heard){stats.culled++;return false;}
   const p0=place(x,y,z,Rr*4),p1=place(...at(tca+1.2),Rr*4);
   const eng=!layer&&fleet!=null?'engine-'+fleet:null;if(eng&&!SMP[eng])want(eng);
   const big=num(size,30)>150,wh=SMP['whoosh-'+(big?1:0)]?'whoosh-'+(big?1:0):null;
   if(!(eng&&SMP[eng])&&!wh)return false;
   const sp=Math.hypot(num(vx,0),num(vy,0),num(vz,0)),dop=clamp(sp/5000,.04,.2),out=tca+1.3;
   const v=voice('flyby',2.4+(1-pc.u)*.9,{...pc,pan:0},pc.gain*(big?1.1:.9)*(layer?.8:1),Math.max(3000,pc.cutoff),(t,o)=>{
    const src=[],pan=mk('createStereoPanner');if(pan){const pp=P(pan,'pan');set(pp,p0.pan,t);ramp(pp,pc.pan,t+tca);ramp(pp,p1.pan,t+out);}
    const bus=pan||o;if(pan)link(pan,o);
    if(eng&&SMP[eng]){
     const e=gain(0);link(e,bus);const ep=P(e,'gain');set(ep,0,t);ramp(ep,.9,t+tca);ramp(ep,0,t+out);
     const r=sample(eng,t,e,1+dop,1,true);if(r){const pr=P(r.src,'playbackRate');set(pr,1+dop,t+Math.max(0,tca-.2));ramp(pr,1-dop,t+tca+.25);stop(r.src,t+out+.05);src.push(r.src);}
    }
    if(wh){const b=pick(SMP[wh]),st=t+Math.max(0,tca-peakAt(b)),r=sample(wh,st,bus,1,.8,false,b);if(r)src.push(r.src);}
    return{src,dur:out};
   },true,'engines');
   return v?{tca,gain:pc.gain,distance:pc.d}:false;
  }

  // ---- the synth engine drone (legacy: the followed ship when there are no recordings) ----
  function droneBuild(style,speed){
   const t=now(),out=gain(0),lp=filter('lowpass',900,.5),src=[],sp=clamp(num(speed,.5),0,1);
   if(!out)return null;link(lp,out,graph.B.engines);
   const d={out,lp,src,style,oscs:[],noise:null,ng:null};
   const add=(type,f,g)=>{const o=osc(type,f,t),og=gain(g);link(o,og,lp);if(o){src.push(o);d.oscs.push({o,f});}};
   const nz=(g,type,f,q)=>{const n=noiseSrc(t,null,1),bf=filter(type,f,q),ng=gain(g);link(n,bf,ng,lp);if(n)src.push(n);d.noise=bf;d.ng=ng;};
   if(style==='turbine'){add('sine',220,.2);add('sine',330,.08);nz(.12,'bandpass',1200,1.2);}
   else if(style==='organic'){add('triangle',180,.2);add('triangle',181.5,.18);nz(.1,'bandpass',700,1.5);}
   else if(style==='roar'){add('triangle',160,.15);nz(.2,'bandpass',600,.8);}
   else {d.style='hum';add('sine',174,.2);add('sine',261,.08);}
   d.base=.06;d.aud=1;aim(out.gain,.06,t,.3);droneSpeed(d,sp);return d;
  }
  function droneSample(role,sp){
   const t=now(),out=gain(0),lp=filter('lowpass',2000,.5);
   if(!out)return null;link(lp,out,graph.B.engines);
   const r=sample(role,t,lp,1,1,true);if(!r)return null;
   const d={out,lp,src:[r.src],style:role,oscs:[],smp:r.src,noise:null,ng:null,base:.1,aud:1};
   droneSpeed(d,sp);return d;
  }
  function droneSpeed(d,sp){
   if(d.smp){glide(P(d.smp,'playbackRate'),.88+sp*.3,.4);if(d.lp)glide(d.lp.frequency,(1400+sp*7000)*Math.max(.15,d.aud),.3);d.base=.1+sp*.08;glide(d.out.gain,d.base*d.aud,.3);return;}
   const k=d.style==='turbine'?1+sp*.6:d.style==='roar'?1+sp*.4:1+sp*.25;
   d.oscs.forEach(({o,f})=>glide(o.frequency,f*k,.3));
   if(d.lp)glide(d.lp.frequency,700+sp*(d.style==='turbine'?1800:900),.3);
   if(d.noise&&d.style==='turbine')glide(d.noise.frequency,1000+sp*1600,.3);
   if(d.ng)glide(d.ng.gain,(d.style==='roar'?.2:.1)+sp*.12,.3);
   glide(d.out.gain,d.base*d.aud,.3);
  }
  function engineDrone(key,style,speed01,fleet,x,y,z,size){
   if(!running())return false;
   const aud=x==null?1:place(x,y,z,range('engine',size)).gain;
   const own=fleet!=null?'engine-'+fleet:null;if(own&&!SMP[own])want(own);
   const kind=own&&SMP[own]?own:style;
   if(drone&&key!=null&&drone.key===key&&drone.kind===kind){drone.aud=aud;droneSpeed(drone,clamp(num(speed01,.5),0,1));return true;}
   if(drone){const d=drone,t=now();call(d.out.gain,'cancelScheduledValues',t);aim(d.out.gain,0,t,.15);ramp(d.out.gain,0,t+.6);d.src.forEach(s=>stop(s,t+.65));drone=null;}
   if(key==null)return true;
   const d=kind===own?droneSample(own,clamp(num(speed01,.5),0,1)):droneBuild(style,speed01);if(!d)return false;
   d.key=key;d.kind=kind;if(!d.smp)d.style=style;d.aud=aud;droneSpeed(d,clamp(num(speed01,.5),0,1));drone=d;return true;
  }

  // ---- cockpit: Take control and Crew views ----
  // Inside: the ship's own engine as a low, filtered rumble through the hull, the cabin bed, the
  // pilot's own guns dry and centred, and the outside world muffled. Leaving crossfades back.
  const CK={on:false,hull:null,key:null,eng:null,bed:null,rcs:null,engLP:null,burn:0,pressure:0,boost:0,t:0,phase:0};
  // A sustained burn only needs new automation when the change is audible.
  function cabinTarget(src,key,param,value,t,tc,threshold){
   if(Math.abs(value-(src[key]??-1))<threshold)return;
   src[key]=value;aim(param,value,t,tc);
  }
  function cockpit(state){
   if(!running())return false;const t=now(),on=!!state,cls=state&&state.cls||'f';
   if(!on&&!CK.on)return true;
   const hull=on?state.fleet+':'+cls:null,role=on?engineRole(state.fleet,cls):null;
   const combined=on?driveBuffer(role,cls,state.fleet,0,true):null,key=on?role+':'+takeKey(combined):null;
   if(on!==CK.on){CK.on=on;glide(graph.outsideLP.frequency,on?1280:20000,.21);glide(graph.outsideG.gain,on?.52:1,.21);glide(graph.inside.gain,on?1:0,.18);}
   const release=k=>{
    const r=CK[k];if(!r)return;
    call(r.g.gain,'cancelScheduledValues',t);aim(r.g.gain,0,t,.085);stop(r.src,t+.55);CK[k]=null;
   };
   // A late recording replaces just its motor, without restarting the cabin bed
   // or carrying a previous pilot's full-throttle state into another cockpit.
   if(hull!==CK.hull){
    CK.hull=hull;CK.t=t-1/30;CK.burn=CK.pressure=CK.boost=0;
    release('bed');release('rcs');release('eng');CK.engLP=null;
   }
   if(key!==CK.key||on&&!CK.eng){
    release('eng');CK.key=key;
    if(on&&role){
     CK.engLP=filter('lowpass',450,.7);
     const shell=filter('peaking',cls==='f'?520:335,1.1);set(P(shell,'gain'),2.2,t);
     link(CK.engLP,shell,graph.insideEng);
     CK.eng=sample(role,t,CK.engLP||shell||graph.insideEng,cls==='f'?.8:.7,0,true,combined,Math.random()*1.5);
    }
   }
   if(!on)return true;
   if(!CK.bed){
    const bed=cls==='f'?'cockpit-f':'cockpit-c';
    if(has(bed)){
     const hp=filter('highpass',76,.6);link(hp,graph.insideEng);
     CK.bed=sample(bed,t,hp||graph.insideEng,1,0,true,null,Math.random()*3);
     if(CK.bed)aim(CK.bed.g.gain,.11,t,.3);
    }
   }
   driveResponse(CK,state,cls,t);
   if(CK.eng){
    cabinTarget(CK.eng,'rate',CK.eng.src.playbackRate,.88*CK.rate,t,.055,.001);
    cabinTarget(CK.eng,'level',CK.eng.g.gain,.019+.54*CK.power,t,.047,.0015);
    cabinTarget(CK.eng,'cut',P(CK.engLP,'frequency'),280+.24*CK.cut,t,.06,8);
   }
   const rcs=Math.max(clamp(num(state.braking,0),0,1),clamp(num(state.maneuver,0),0,1));
   if(rcs>.025){
    const jet=fallbackDrive(0,'r');
    if(CK.rcs&&CK.rcs.role!==jet)release('rcs');
    if(jet&&!CK.rcs){
     const lp=filter('lowpass',3150,.6);link(lp,graph.insideEng);
     CK.rcs=sample(jet,t,lp||graph.insideEng,.77,0,true);
     if(CK.rcs)CK.rcs.role=jet;
    }
   }
   if(CK.rcs)cabinTarget(CK.rcs,'level',CK.rcs.g.gain,.11*rcs,t,.025,rcs?.001:1e-6);
   return true;
  }

  // Keep menus responsive while a paused battle fades to silence. A new
  // battle reuses the graph but must not inherit engines from the last fleet.
  let frozen=false;
  function freeze(on){
   if(!graph||frozen===!!on)return;
   frozen=!!on;glide(graph.scene.gain,frozen?0:1,frozen?.045:.075);
  }
  function beginBattle(fleets){
   if(!graph)return;
   freeze(false);cockpit(null);setDistant(0);setSlowMo(false);
   for(const e of EM.values())if(e.voice)releaseVoice(e.voice,.16);
   EM.clear();DRIVES.clear();BURST.clear();
   for(const list of Object.values(DIRECT))list.length=0;
   for(const id of Object.keys(recent))delete recent[id];
   for(const v of voices)if(!v.killed)kill(v);
   for(const n of Object.values(graph.D))glide(n.gain,1,.06);
   focus.w=1;glide(graph.wAuto.gain,1,.05);
   dipFrom=0;dipUntil=-1;lastDip=-1e9;
   M.level=M.target=0;
   prepare(fleets);
  }

  // Short switch contacts under a resonant glass confirmation. A launch
  // starts with two relay clicks and an air rush as the fleet is built.
  let lastClick=-1;
  function ui(kind){
   if(!running())return false;
   const t=now();
   if(kind==='click'||kind==='tick'){
    if(t-lastClick<.045)return false;
    lastClick=t;
   }
   const g=gain(.8);link(g,graph.B.ui);
   const ping=(f,at,dur,level)=>{
    const start=t+at;
    for(const [r,v,tail] of [[1,1,1],[2.014,.19,.36],[3.81,.06,.17]]){
     const len=dur*tail,source=osc('sine',f*r,start,start+len+.008);
     link(source,env(gain(),start,.0025,level*v,len),g);
    }
   };
   const touch=(at,hz,decay,level,endHz=hz)=>{
    const start=t+at,bp=filter('bandpass',hz,.95);
    if(endHz!==hz)expo(P(bp,'frequency'),endHz,start+decay);
    link(noiseSrc(start,start+decay+.005),bp,env(gain(),start,.002,level,decay),g);
   };
   if(kind==='launch'){
    touch(0,1880,.04,.25);touch(.068,720,.085,.28);
    touch(.086,260,.83,.73,1420);touch(.195,510,.58,.24,250);
    ping(329.63,.072,.39,.085);ping(493.88,.21,.46,.052);
   }else if(kind==='confirm'){
    touch(0,1550,.04,.17);ping(659.25,0,.17,.22);ping(987.77,.096,.29,.17);
   }else if(kind==='open'||kind==='close'){
    const up=kind==='open';
    touch(0,up?800:1710,.14,.21,up?1710:800);
    ping(up?659.25:493.88,.024,.13,.077);
   }else{
    const f=kind==='tick'?1100:830;
    touch(0,2260,.019,.19);ping(f,0,.038,.069);touch(.012,700,.03,.12);
   }
   return true;
  }

  // Distant fire fills the space between nearby events without covering their transients.
  let distant=0;
  function setDistant(v){distant=clamp(num(v,0),0,1);const target=.1*Math.pow(distant,1.7);if(B.ambG&&Math.abs(target-(B.ambTarget??-1))>.0005){B.ambTarget=target;aim(P(B.ambG,'gain'),target,now(),distant>.1?.5:.2);}}
  function setIntensity(v){M.target=clamp(num(v,0),0,1);}
  // The page calls this every frame; only a change moves anything (each glide cancels what is scheduled).
  function setSlowMo(on){on=!!on;if(on===slow)return;slow=on;if(!graph)return;glide(P(graph.sfxLP,'frequency'),slow?900:20000,.2);}

  function update(dt){
   if(!running())return;const t=now();prune(t);
   listenerVelocity(num(dt,0));moveEmitters();allocate();frame++;
   // Stream cockpit beds as the battle heats up. Musical roles are rejected by want().
   if(!laterAsked&&manifest&&manifest.groups&&loadedAt!=null&&(t-loadedAt>20||M.target>.3)){laterAsked=true;for(const r of manifest.groups.later||[])want(r);}
   const k=1-Math.exp(-Math.max(0,num(dt,0))/2);M.level+=(M.target-M.level)*k;

  }
  // List emitters (ships(), beams(), damage()) are declared each frame before update(); one that is
  // not declared again before the next update() has left the list and its voice is released.

  const api={
   unlock,beginBattle,freeze,setVolume,setListener,weapon,precharge,ordnance,explosion,flyby,range,setDistant,loadSamples,useSamples,prepare,engine:engineDrone,ui,setIntensity,setSlowMo,stinger,update,
   ships,beams,shot,impact,whizz,damage,arrival,cockpit,coda,
   get unlocked(){return unlocked;},
   get running(){return running();},
   get state(){return audioState();},
   onStateChange(listener){stateListeners.add(listener);return ()=>stateListeners.delete(listener);},
   get hasSamples(){return Object.keys(SMP).length>0;},
   set quality(q){budget=BUDGETS[q]||BUDGETS.High;},
   resetListenerMotion(){L.px=null;L.vx=L.vy=L.vz=0;},
   get output(){return output;},
   set output(mode){setOutput(mode);},
   get headphones(){return perf.hrtf;},
   set headphones(v){setOutput(v?'headphones':'speakers');},
   get budgets(){return {...budget};},
   volumes:all=>all?{...vol,...mixVol}:{...vol},
   stats(){prune();const g=groupStats();return{voices:voices.filter(v=>!v.killed).length,maxVoices,dropped:stats.dropped,culled:stats.culled,played:stats.played,peak:stats.peak,
    engines:g.engines,weapons:g.weapons,impacts:g.impacts,hrtf:g.hrtf,fading:g.fading,emitters:EM.size,handoffs:stats.handoffs,modelSwaps:stats.modelSwaps,bytes:bytes.loaded,decodedBytes:bytes.decoded,sampleBudget,preparedBytes,limiter:!!(graph&&graph.limiter),whizz:stats.whizz,hits:stats.hits,shields:stats.shields,arrivals:stats.arrivals,beams:stats.beams,dips:stats.dips,directed:stats.directed,transients:stats.transients,cockpit:CK.on,focus:+(focus.v||1).toFixed(2)};},
   suspend(){paused=true;publishState();try{ctx?.suspend?.()?.catch(()=>{});}catch(e){}},
   resume(){paused=false;if(unlocked)resumeContext();publishState();},
   styles:WEAPONS.slice(),
   _debug:{EM,L,graph:()=>graph,meters(){const o={},buf=new Float32Array(2048);if(!graph)return o;const e={};for(const k in graph.meters){graph.meters[k].getFloatTimeDomainData(buf);let s2=0;for(let i=0;i<buf.length;i++)s2+=buf[i]*buf[i];e[k]=s2/buf.length;}
    for(const k in e)if(k.endsWith('L')){const b=k.slice(0,-1),l=e[k],r=e[b+'R'];o[b]=+(10*Math.log10((l+r)/2+1e-12)).toFixed(1);o[b+'Pan']=l+r>1e-12?+((r-l)/(r+l)).toFixed(2):0;}return o;}}
  };
  return api;
 }
 const API={create,doppler,micBlend,distGain,driveStep,BUDGETS,SOUND_SPEED,DOP_LO,DOP_HI};
 if(typeof module!=='undefined'&&module.exports)module.exports=API;else root.ArmadaAudio=API;
})(typeof window==='object'?window:globalThis);
