// The object-based mix (Version 5): virtual voices and crossfades, budgets, Doppler, HRTF and
// equal-power, the listener blend, held beams, loop seams, loudness and the fal.ai ledger.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const ArmadaAudio=require('../../armada-audio-new.js');
const root=path.join(__dirname,'../..');

// Fake AudioContext with PannerNodes: records creation, automation and stops.
function fakeContext(){
 const ctx={currentTime:0,sampleRate:8000,destination:{connect(){},disconnect(){}},created:{},stops:[],sources:[],panners:[],gains:[]};
 const param=v=>({value:v,events:[],setValueAtTime(x,t){this.value=x;this.events.push(['set',x,t]);},linearRampToValueAtTime(x,t){this.events.push(['ramp',x,t]);},
  exponentialRampToValueAtTime(x,t){if(!(x>0))throw new RangeError('exp ramp to non-positive');this.events.push(['exp',x,t]);},setTargetAtTime(x,t,c){this.events.push(['target',x,t,c]);},cancelScheduledValues(t){this.events.push(['cancel',t]);}});
 const node=(kind,params,extra)=>{ctx.created[kind]=(ctx.created[kind]||0)+1;const n={kind,connections:[],connect(to){this.connections.push(to);},disconnect(){this.connections=[];},start(t,o){n.started=[t,o];},stop(t){n.stopAt=t;ctx.stops.push(t);},...extra};for(const [k,v] of Object.entries(params||{}))n[k]=param(v);return n;};
 Object.assign(ctx,{
  createGain:()=>{const g=node('gain',{gain:1});ctx.gains.push(g);return g;},createOscillator:()=>node('osc',{frequency:440,detune:0}),
  createBufferSource:()=>{const s=node('buffer',{playbackRate:1});ctx.sources.push(s);return s;},
  createBiquadFilter:()=>node('filter',{frequency:350,Q:1,gain:0}),createStereoPanner:()=>node('stereo',{pan:0}),
  createPanner:()=>{const p=node('panner',{positionX:0,positionY:0,positionZ:0,orientationX:1,orientationY:0,orientationZ:0},{panningModel:'equalpower',coneInnerAngle:360,coneOuterAngle:360,coneOuterGain:0});ctx.panners.push(p);return p;},
  createDynamicsCompressor:()=>node('comp',{threshold:-24,knee:30,ratio:12,attack:.003,release:.25}),createConvolver:()=>node('conv',{}),createWaveShaper:()=>node('shaper',{}),
  createBuffer:(ch,len,sr)=>({length:len,sampleRate:sr,duration:len/sr,numberOfChannels:ch,getChannelData:(()=>{const d=new Float32Array(len);return()=>d;})()}),
  resume(){return Promise.resolve();},suspend(){return Promise.resolve();}
 });
 return ctx;
}
const buf=(n,sr=8000)=>({duration:n,length:n*sr,sampleRate:sr,numberOfChannels:1,getChannelData:()=>new Float32Array(n*sr)});
const loops=['eng-f-5','eng-m-5','eng-c-5','beamloop-5'];
function setup(o={}){
 const ctx=fakeContext(),a=ArmadaAudio.create({context:ctx,...o});a.unlock();a.setListener(0,0,0,0,0,-1);
 const map={'shot-5':[buf(.3),buf(.35)],'beam-5':buf(.5),'hit-light':buf(.4),'whizz-e':buf(1),'whoosh-0':buf(1.5)};for(const r of loops)map[r]=buf(8);
 a.useSamples(map);return {ctx,a};
}
const fighter=(id,x,z,extra={})=>({id,x,y:0,z,vx:0,vy:0,vz:0,fx:1,fy:0,fz:0,len:10,fleet:5,cls:'f',speed:.6,...extra});
const step=(ctx,a,list,n=1,dt=1/30)=>{for(let i=0;i<n;i++){if(list)a.ships(typeof list==='function'?list(i):list);a.update(dt);ctx.currentTime+=dt;}};

test('engine voice budgets: 8 on High and Ultra, 6 on Medium, 4 on Low, whatever the number of ships',()=>{
 for(const [q,n] of [['High',8],['Ultra',8],['Medium',6],['Low',4]]){
  const {ctx,a}=setup({quality:q});const ships=Array.from({length:20},(_,i)=>fighter(i,(i-10)*20,-60-i*5));
  step(ctx,a,ships,3);assert.equal(a.stats().engines,n,q);assert.equal(a.stats().emitters,20);
 }
 assert.deepEqual(ArmadaAudio.BUDGETS.High,{engines:8,rumble:3,weapons:16,impacts:12,hrtf:6});
 assert.deepEqual(ArmadaAudio.BUDGETS.Low,{engines:4,rumble:1,weapons:8,impacts:6,hrtf:2});
});

test('weapon and impact budgets hold under a flood of shots and hits, and a capital battery is never dropped for fighters',()=>{
 for(const [q,w,im] of [['High',16,12],['Low',8,6]]){
  const {ctx,a}=setup({quality:q});
  for(let k=0;k<60;k++){a.shot('laser',(k%30-15)*15,0,-100-k,5,10);a.impact('hull',(k%30-15)*10,0,-80,10);a.update(1/60);ctx.currentTime+=.012;
   const s=a.stats();assert.ok(s.weapons<=w&&s.impacts<=im,JSON.stringify(s));}
  assert.ok(a.stats().weapons>0,'the battle remains audible');
  assert.ok(a.stats().directed>0,'dense salvos leave room between attacks instead of filling every voice');
  ctx.currentTime+=.5;assert.equal(a.shot('laser',0,0,-600,5,1000),true,'a destroyer battery 600 units away');a.update(1/30);
  const big=[...a._debug.EM.values()].find(e=>e.bus==='weapons'&&e.x===0&&e.z===-600);assert.ok(big&&big.voice&&!big.voice.dying,'the capital shot took a voice from a fighter');
 }
});

test('handoffs crossfade: the weakest voice fades out over 150-300 ms and the newcomer fades in, nothing is cut',()=>{
 const {ctx,a}=setup({quality:'Low'});
 const far=[1,2,3,4].map(i=>fighter(i,i*30,-300));step(ctx,a,far,5);assert.equal(a.stats().engines,4);
 const voice=id=>a._debug.EM.get('n'+id).voice;
 const weakest=voice(4),g=weakest.g.gain;
 step(ctx,a,[...far,fighter(9,0,-40)],2);// a much nearer ship arrives
 assert.equal(a.stats().engines,4);assert.ok(weakest.dying,'the weakest voice yielded');
 const out=g.events.filter(e=>e[0]==='target'&&e[1]===0).at(-1);assert.ok(out,'faded, not cut');
 assert.ok(out[3]*4>=.15&&out[3]*4<=.3,'fade-out over 150-300 ms: '+out[3]*4);
 assert.ok(weakest.src.stopAt>=out[2]+.15,'stopped only after its fade');
 const incoming=voice(9).g.gain.events;assert.ok(incoming.some(e=>e[0]==='set'&&e[1]===0),'new loop starts from silence');
 assert.ok(incoming.some(e=>e[0]==='target'&&e[1]>0&&e[3]*3>=.15-1e-9&&e[3]*3<=.3),'and fades in over 150 ms');
 assert.ok(a.stats().handoffs>=1);
});

test('capital rumble is capped so a sky of destroyers cannot starve the fighters, and uses the voices fighters leave free',()=>{
 const {ctx,a}=setup();
 const caps=[0,1,2,3].map(i=>({...fighter(100+i,i*300,-400),len:1000,cls:'c'}));
 const fs=Array.from({length:10},(_,i)=>fighter(i,(i-5)*25,-90));
 step(ctx,a,[...caps,...fs],3);const e=[...a._debug.EM.values()].filter(e=>e.voice&&!e.voice.dying);
 const rumble=e.filter(x=>x.rumble).length,fighters=e.filter(x=>x.bus==='engines'&&!x.rumble).length;
 assert.equal(rumble,3);assert.equal(fighters,5);assert.equal(a.stats().engines,8);
 const {ctx:c2,a:a2}=setup();step(c2,a2,fs,3);assert.equal(a2.stats().engines,8,'no capitals near: all 8 voices for fighters');
});

test('Doppler: approaching raises pitch, receding lowers it, a crossing at closest approach is neutral, extremes are clamped',()=>{
 const d=ArmadaAudio.doppler;
 assert.ok(d(0,0,-100,0,0,200)>1,'coming at me');assert.ok(d(0,0,-100,0,0,-200)<1,'going away');
 assert.equal(d(0,0,-100,200,0,0),1,'passing across');assert.equal(d(0,0,0,500,0,0),1,'at the ear');
 assert.equal(d(0,0,-100,0,0,1e6),ArmadaAudio.DOP_HI);assert.equal(d(0,0,-100,0,0,-1e6),ArmadaAudio.DOP_LO);
 assert.ok(ArmadaAudio.DOP_HI<=1.26&&ArmadaAudio.DOP_LO>=.77,'never chipmunks: within about 4 semitones either way');
 // a real pass through the engine: pitch above 1 on the way in, below 1 on the way out
 const {ctx,a}=setup();const dops=[];
 for(let i=0;i<30;i++){step(ctx,a,[fighter(1,-300+i*20,-30,{vx:600})]);dops.push(a._debug.EM.get('n1').dop);}
 assert.ok(dops[2]>1.05&&dops[27]<.95,'up on the way in, down on the way out: '+dops.map(v=>v.toFixed(2)));
 for(let i=1;i<30;i++)assert.ok(dops[i]<=dops[i-1]+1e-9,'the pitch only ever falls through a pass');
 const src=ctx.sources.filter(s=>s.buffer&&s.buffer.duration===8),first=src[0].playbackRate.events.filter(e=>e[0]==='target')[0];
 assert.ok(first&&first[1]>a._debug.EM.get('n1').rate*1.05,'and the voice plays it: '+(first&&first[1]));
});

test('HRTF for the nearest few slow emitters, equal-power for the rest and for fast sweeps; speakers mode never uses HRTF',()=>{
 const {ctx,a}=setup({quality:'Low'});// 2 HRTF voices on Low
 step(ctx,a,[fighter(1,0,-30),fighter(2,10,-60),fighter(3,-10,-120)],3);
 const m=id=>a._debug.EM.get('n'+id).voice.model;
 assert.deepEqual([m(1),m(2),m(3)],['HRTF','HRTF','equalpower']);assert.equal(a.stats().hrtf,2);
 // the nearest one starts sweeping across at 600 u/s, 30 units out: HRTF can't keep up, so it hands over to equal-power
 step(ctx,a,i=>[fighter(1,-20+i*20,-30,{vx:600}),fighter(2,10,-60),fighter(3,-10,-120)],25);
 assert.equal(m(1),'equalpower');assert.ok(a.stats().modelSwaps>=1,'the switch is a crossfade to a second voice');
 const {ctx:c2,a:a2}=setup({quality:'High',hrtf:false});step(c2,a2,[fighter(1,0,-30)],3);assert.equal(a2._debug.EM.get('n1').voice.model,'equalpower');
 a2.headphones=true;assert.equal(a2.headphones,true);
});

test('an HRTF voice is trimmed 3 dB so a hand-over between HRTF and equal-power does not jump in level',()=>{
 const run=hrtf=>{const {ctx,a}=setup({quality:'High',hrtf});step(ctx,a,[fighter(1,0,-30)],15);const v=a._debug.EM.get('n1').voice;return [v.model,v.gv];};
 const [mh,gh]=run(true),[me,ge]=run(false);
 assert.deepEqual([mh,me],['HRTF','equalpower']);assert.ok(Math.abs(gh/ge-.708)<.01,'ratio '+gh/ge);
});
test('the HRTF budget holds while guns start and stop close by: held one-shots count against it',()=>{
 const {ctx,a}=setup({quality:'Low'});let max=0;// 2 HRTF voices on Low
 // each new gun is nearer than the ones still ringing, so it wins an HRTF slot the held ones never gave back
 for(let i=0;i<60;i++){a.shot('laser',10,0,-(80-(i%8)*8),5,10,1);a.ships([]);a.update(1/30);ctx.currentTime+=1/30;max=Math.max(max,a.stats().hrtf);}
 assert.ok(max<=2,'max HRTF voices '+max);
});
test('panners hear direction in camera space and are moved only when the direction turns',()=>{
 const {ctx,a}=setup();step(ctx,a,[fighter(1,50,0)],2);// straight to the right of an ear facing -z
 const pn=a._debug.EM.get('n1').voice.pn;assert.ok(pn.positionX.value>.99,'right is +x: '+pn.positionX.value);
 a.setListener(0,0,0,1,0,0);step(ctx,a,[fighter(1,50,0)],2);assert.ok(pn.positionZ.value<-.99,'turn to face it: it is ahead (-z)');
 const before=pn.positionX.value;step(ctx,a,[fighter(1,50,.2)],2);assert.equal(pn.positionX.value,before,'a quarter-degree change does not move the panner');
});

test('the listener blend: the camera near its subject hears from the camera; a wide shot hears up to 80% of the way to the subject',()=>{
 const b=ArmadaAudio.micBlend;
 assert.equal(b(0,0,0,0,0,-1000).k,0);assert.deepEqual(b(1,2,3).k,0,'no subject: the camera');
 const w=b(0,0,0,0,0,-10000);assert.ok(Math.abs(w.k-.8)<1e-9);assert.ok(Math.abs(w.z+8000)<1e-6);
 let last=-1;for(let d=0;d<8000;d+=250){const k=b(0,0,0,d,0,0).k;assert.ok(k>=last);last=k;}
 const mid=b(0,0,0,0,0,-3600);assert.ok(mid.k>0&&mid.k<.8);
});

test('a beam sounds for as long as it fires: attack, a held loop, then a release when it stops',()=>{
 const {ctx,a}=setup();const beam={key:'7:m1',ax:0,ay:0,az:-200,bx:400,by:0,bz:-200,fleet:5,len:300};
 a.beams([beam]);a.update(1/30);ctx.currentTime+=1/30;
 const e=a._debug.EM.get('b7:m1'),v=e.voice;assert.ok(v&&v.src.loop,'a held loop');
 assert.ok([...a._debug.EM.keys()].some(k=>k[0]==='a'),'with the fleet beam recording as its attack');
 for(let i=0;i<90;i++){a.beams([beam]);a.update(1/30);ctx.currentTime+=1/30;}// three seconds of fire
 assert.equal(v.src.stopAt,undefined,'still sounding after 3 s');assert.equal(a._debug.EM.get('b7:m1').voice,v,'the same voice throughout');
 const t=ctx.currentTime;a.beams([]);a.update(1/30);
 assert.ok(v.dying&&Math.abs(v.src.stopAt-(t+.35+.05))<1e-6,'released over 0.35 s when it stops');
 assert.ok(v.g.gain.events.some(e=>e[0]==='target'&&e[1]===0&&Math.abs(e[3]-.35/4)<1e-9));
});

test('held beams keep their phase, share one mono render per fleet and bend once on ignition',()=>{
 const {ctx,a}=setup({quality:'Low',output:'phone'});
 const list=[10,10,11,12,23,24,25].map((fleet,key)=>({key,fleet,ax:-40,ay:0,az:-30,bx:40,by:0,bz:-30,len:220}));
 const step=()=>{a.beams(list);a.update(1/30);ctx.currentTime+=1/30;};
 step();
 const beams=list.map(b=>a._debug.EM.get('b'+b.key)),phase=beams.map(e=>e.phase),initial=beams.map(e=>e.rate);
 const voice=beams[0].voice;
 assert.equal(beams[0].buf,beams[1].buf);
 assert.equal(beams.filter(e=>e.buf).length,2,'only one new fleet is prepared per frame');
 for(let i=0;i<30;i++)step();
 assert.deepEqual(beams.map(e=>e.phase),phase);
 assert.equal(beams[0].voice,voice);
 assert.equal(a.stats().weapons,7,'one loop per mount once attacks finish');
 assert.equal(a.stats().beams,7);
 assert.ok(initial[0]<.8*beams[0].rate,'Federation rises');
 assert.ok(initial[2]>1.2*beams[2].rate,'Klingon falls');
 assert.ok(Math.abs(initial[3]-beams[3].rate)<.06,'Borg holds');
 for(const {voice:{src}} of beams){
  const b=src.buffer,x=b.getChannelData(0),start=Math.round(src.loopStart*b.sampleRate);
  assert.equal(b.numberOfChannels,1);
  assert.ok(Math.abs(x.at(-1)-x[start-1])<.0001,'crossfade continues into the loop');
  let power=0;
  for(let i=start;i<x.length;i++)power+=x[i]*x[i];
  const rms=Math.sqrt(power/(x.length-start));
  assert.ok(rms>.09&&rms<.11);
 }
 // Measure pulse strength from one second of squared amplitude.
 function pulse(e,hz){
  const b=e.buf,x=b.getChannelData(0),sr=b.sampleRate;
  let re=0,im=0,sum=0;
  for(let i=0;i<sr;i++){
   const p=2*Math.PI*i*hz/sr,w=x[i+Math.round(.13*sr)]**2;
   re+=w*Math.cos(p);im+=w*Math.sin(p);sum+=w;
  }
  return Math.hypot(re,im)/sum;
 }
 assert.ok(pulse(beams[3],8)>.18&&pulse(beams[0],8)<.08,'Borg rotor');
 assert.ok(pulse(beams[2],27)>.17,'Klingon buzz');
 assert.ok(pulse(beams[5],15)>.16&&pulse(beams[6],5)>.16&&pulse(beams[4],5)<.08,'distinct newer fleets');
});

test('a late beam recording blends into the hold without another ignition',()=>{
 const {ctx,a}=setup({hrtf:false});
 const list=[{key:'late',fleet:10,ax:0,ay:0,az:-40,bx:80,by:0,bz:-40,len:60}];
 const step=()=>{a.beams(list);a.update(1/30);ctx.currentTime+=1/30;};
 step();const e=a._debug.EM.get('blate'),original=e.voice;
 const raw=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
 raw.getChannelData(0).forEach((_,i,x)=>x[i]=.2*Math.sin(2*Math.PI*350*i/ctx.sampleRate));
 a.useSamples({'beamloop-10':raw});step();
 assert.ok(original.dying&&e.voice!==original);
 assert.notEqual(e.buf,raw);assert.notDeepEqual(e.buf.getChannelData(0),original.src.buffer.getChannelData(0));
 assert.equal(ctx.sources.filter(s=>!s.loop).length,1);
 assert.equal(a.stats().beams,1);
});

test('slow motion changes the effect filter once without cancelling a battle-bed duck',()=>{
 const {ctx,a}=setup();const g=a._debug.graph(),bed=g.D.engines.gain,lp=g.sfxLP.frequency;
 a.setSlowMo(true);const n=lp.events.length;a.explosion(2,0,0,-500);const m=bed.events.length;
 for(let i=0;i<30;i++){a.setSlowMo(true);ctx.currentTime+=1/30;}
 assert.equal(lp.events.length,n,'no filter automation while the state holds');assert.equal(bed.events.length,m);
 a.setSlowMo(false);assert.ok(lp.events.length>n);assert.equal(bed.events.length,m);
 assert.equal(g.music,undefined,'there is no music bus');
});
test('a close capital strike briefly clears the battle bed while preserving the explosion tail',()=>{
 const {ctx,a}=setup();a.useSamples({explosion2:buf(4),ringing:buf(4)});const g=a._debug.graph();
 const near=a.explosion(2,0,0,-500);assert.ok(near&&near.dip);
 for(const bus of ['weapons','engines','impacts','ambience']){
  const events=g.D[bus].gain.events,ducks=events.filter(e=>e[0]==='target'&&e[1]<1);
  assert.ok(ducks.some(e=>e[1]>=.24&&e[1]<=.55),'clear the bed without muting it');
  assert.ok(events.some(e=>e[0]==='target'&&e[1]===1&&e[2]<.6),'restore battle quickly');
 }
 assert.ok(!g.D.explosions.gain.events.some(e=>e[0]==='target'&&e[1]<1),'blast tail remains audible');
 ctx.currentTime+=7;const far=a.explosion(2,0,0,-6000);assert.ok(far&&!far.dip);
});

test('every engine, beam, cockpit and score loop in the manifest is seamless as decoded: the audio after the loop end is the audio at the loop start',{skip:spawnSync('ffmpeg',['-version']).status!==0&&'ffmpeg missing'},()=>{
 const man=JSON.parse(fs.readFileSync(path.join(root,'audio/manifest.json'),'utf8'));const files=Object.keys(man.loops);
 assert.ok(files.length>=80,files.length+' loops');
 const bad=[];
 for(const f of files){
  const [s,e]=man.loops[f],r=spawnSync('ffmpeg',['-v','error','-i',path.join(root,'audio',f),'-f','f32le','-ac','1','-ar','32000','-'],{maxBuffer:1<<28});
  const x=new Float32Array(r.stdout.buffer,r.stdout.byteOffset,r.stdout.length>>2),a0=Math.round(s*32000),b0=Math.round(e*32000),n=2048;
  if(b0+n+32>x.length||a0<32){bad.push(f+' too short');continue;}
  // The padding repeats the loop's own start after its end, so the two windows must line up exactly
  // (best lag 0 within +-1 ms) and match (correlation >= 0.9; MP3 codes the two copies independently,
  // so they differ by coding noise, never by a time offset, which is what a seam would be).
  const corr=lag=>{let xy=0,xx=0,yy=0;for(let i=0;i<n;i++){const u=x[a0+i],v=x[b0+lag+i];xy+=u*v;xx+=u*u;yy+=v*v;}return xy/Math.sqrt(xx*yy+1e-20);};
  let best=0,arg=0;for(let l=-32;l<=32;l++){const c=corr(l);if(c>best){best=c;arg=l;}}
  const c0=corr(0);if(arg!==0||c0<.9)bad.push(f+' lag '+arg+' corr '+c0.toFixed(3));
 }
 assert.deepEqual(bad,[]);
});

test('every loop\'s wrap is inside its own normal movement: the level step across the seam is no bigger than its 95th-percentile step between neighbouring 100 ms windows',()=>{
 const rep=JSON.parse(fs.readFileSync(path.join(root,'audio/build-report.json'),'utf8')),man=JSON.parse(fs.readFileSync(path.join(root,'audio/manifest.json'),'utf8'));
 const shipped=new Set(Object.values(man.roles).flat()),bad=[];let n=0;
 for(const [role,takes] of Object.entries(rep))for(const t of takes){if(!t.seam||t.rejected||!shipped.has(t.take))continue;n++;if(Math.abs(t.seam[0])>t.seam[1]+1e-9)bad.push(t.take+' '+t.seam);}
 assert.ok(n>=150,n+' loops measured');assert.deepEqual(bad,[]);
});

test('the first gesture loads under 10 MB: the core set, the two largest fleets and the soon group; the rest waits until needed',()=>{
 const man=JSON.parse(fs.readFileSync(path.join(root,'audio/manifest.json'),'utf8')),g=man.groups;
 const size=roles=>[...new Set(roles.flatMap(r=>[].concat(man.roles[r]||[])))].reduce((n,f)=>n+fs.statSync(path.join(root,'audio',f)).size,0);
 const fleets=Object.values(g.fleet).map(size).sort((x,y)=>y-x);
 const first=size(g.core)+fleets[0]+fleets[1]+size(g.soon);
 assert.ok(first<10e6,'first gesture '+(first/1e6).toFixed(2)+' MB');
 for(const r of ['score-battle','score-victory','score-defeat','cockpit-f','cockpit-c'])assert.ok(g.later.includes(r)&&!g.core.includes(r)&&!g.soon.includes(r),r);
});
test('loudness: the 90-second war is -16 LUFS within 1.5 LU, and no scene clips or passes -1 dBTP',()=>{
 const dir=path.join(root,'bench/audio/scenes/after');
 const war=JSON.parse(fs.readFileSync(path.join(dir,'10.report.json'),'utf8'));
 assert.ok(Math.abs(war.integrated_lufs+16)<=1.5,'war '+war.integrated_lufs+' LUFS');
 for(const f of fs.readdirSync(dir).filter(f=>/^\d\d\.report\.json$/.test(f))){
  const r=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));assert.equal(r.clipped_samples,0,f);assert.ok(r.true_peak_dbtp<=-1,f+' '+r.true_peak_dbtp+' dBTP');
 }
});

test('the fal.ai ledger stops at $9.50 of the $10 and every generation is logged with its prompt, length and cost; no prompt names a franchise',()=>{
 const self=spawnSync('python3',[path.join(root,'scripts/fal_ledger.py'),'--selftest'],{encoding:'utf8'});assert.equal(self.status,0,self.stderr);
 const rows=fs.readFileSync(path.join(root,'bench/audio/ledger.csv'),'utf8').trim().split(/\r?\n/);
 const head=rows.shift().split(',');assert.deepEqual(head.slice(0,8),['when','model','role','take','seconds','cost_usd','running_total_usd','status']);
 let run=0;const names=/\b(star ?wars|star ?trek|babylon|warhammer|jedi|sith|tie|x-wing|klingon|romulan|borg|minbari|vorlon|federation|empire|rebels?|predator|xenomorph|tyranids?|space marines?|tesla|dominion|mondoshawan|yautja|engineers)\b/i;
 const csv=line=>{const out=[];let cur='',q=false;for(let i=0;i<line.length;i++){const ch=line[i];if(q){if(ch==='"'&&line[i+1]==='"'){cur+='"';i++;}else if(ch==='"')q=false;else cur+=ch;}else if(ch==='"')q=true;else if(ch===','){out.push(cur);cur='';}else cur+=ch;}out.push(cur);return out;};
 for(const line of rows){const c=csv(line);
  run+=+c[5];assert.ok(Math.abs(run-+c[6])<1e-3,'running total at '+c[2]);assert.ok(+c[4]>0&&c[9].length>10,c[2]);if(/not used/.test(c[7]))continue;// generated and paid for, but kept out of the build (see AUDIO.md)
  assert.ok(!names.test(c[9]),'franchise name in '+c[2]+': '+c[9]);}
 assert.ok(run<=9.5+1e-9,'total $'+run.toFixed(4));
});


test('Speakers mode applies to nearby ordnance and other one-shot sources',()=>{
 const {ctx,a}=setup({hrtf:false});
 assert.equal(a.ordnance('missile',0,0,-50,5,80),true);a.explosion(2,0,0,-80);
 assert.ok(ctx.panners.length>=2);assert.ok(ctx.panners.every(p=>p.panningModel==='equalpower'));
});

test('effect and engine volume controls gate every dry and wet path',()=>{
 const {ctx,a}=setup();const g=a._debug.graph();
 a.shot('laser',0,0,-900,5,80);a.ships([fighter(1,0,-180)]);a.update(.1);
 function paths(from){const out=[];function visit(n,seen){if(!n||seen.includes(n))return;if(n===ctx.destination){out.push(seen);return;}for(const next of n.connections||[])visit(next,[...seen,n]);}visit(from,[]);return out;}
 for(const k of ['weapons','impacts','explosions']){
  const ps=paths(g.B[k]);assert.ok(ps.length>=2,k+' has dry and reverberant paths');
  assert.ok(ps.every(p=>p.includes(g.sfx)||p.includes(g.exVol)||p.includes(g.wetSfx)),k+' respects the effects volume');
 }
 for(const k of ['engines','ambience','rumble'])assert.ok(paths(g.B[k]).every(p=>p.includes(g.engVol)),k+' respects engine volume');
 assert.ok(paths(g.farIn).every(p=>p.includes(g.wetSfx)),'distant effects also respect volume');
 a.setVolume('sfx',0);a.setVolume('engines',0);
 for(const node of [g.sfx,g.exVol,g.wetSfx,g.engVol,g.insideSfx,g.insideEng])assert.equal(node.gain.events.filter(e=>e[0]==='target').at(-1)[1],0);
});

test('engine sound follows delivered thrust, spools with mass and stays quiet during a fast coast',()=>{
 const {ctx,a}=setup({hrtf:false});const moving=fighter(1,0,-40,{speed:1,vx:400,throttle:0});
 step(ctx,a,[moving],30);const idle=a._debug.EM.get('n1').gain;
 step(ctx,a,[{...moving,throttle:1}],1);const first=a._debug.EM.get('n1').burn;
 assert.ok(first>0&&first<.3,'one frame does not jump to full engine output');
 step(ctx,a,[{...moving,throttle:1}],40);const powered=a._debug.EM.get('n1');assert.ok(powered.burn>.97&&powered.gain>idle*10);
 const loud=powered.gain;step(ctx,a,[moving],50);const coast=a._debug.EM.get('n1');
 assert.ok(coast.gain<loud*.08,'fast drift returns to idle');assert.ok(coast.cut<2400,'quiet exhaust also loses its high roar');
 const cap=ArmadaAudio.driveStep(0,1,.1,'c'),fighterBurn=ArmadaAudio.driveStep(0,1,.1,'f');
 assert.ok(cap<fighterBurn*.5,'a capital drive takes longer to spool');
 step(ctx,a,[{...moving,braking:1}],20);assert.ok(a._debug.EM.get('n1').burn<.02,'counter-thrust does not roar through the rear drive');
 assert.ok(a._debug.EM.get('r1')?.gain>0,'separate maneuvering jets provide the restrained counter-thrust sound');
});

test('missing recordings still provide spatial engines, sustained beams and a working cockpit',()=>{
 const ctx=fakeContext(),a=ArmadaAudio.create({context:ctx,quality:'Low',hrtf:false});a.unlock();a.setListener(0,0,0,0,0,-1);
 step(ctx,a,[fighter(1,0,-30,{fleet:99,throttle:.8})],5);
 const e=a._debug.EM.get('n1');assert.ok(e.voice&&e.voice.src.loop,'procedural drive stays in the same bounded engine pool');
 const beam={key:'fallback',ax:0,ay:0,az:-60,bx:100,by:0,bz:-60,fleet:99,len:35};
 a.beams([beam]);a.update(1/30);assert.ok(a._debug.EM.get('bfallback').voice.src.loop,'a held beam has a sustained procedural body');
 a.cockpit({fleet:99,cls:'f',throttle:.8});assert.equal(a.stats().cockpit,true);
 a.useSamples({'eng-f-99':buf(7)});step(ctx,a,[fighter(1,0,-30,{fleet:99,throttle:.8})],2);
 assert.equal(a._debug.EM.get('n1').voice.src.buffer.duration,7,'the real recording replaces the fallback when it arrives');
 assert.ok(a.stats().engines<=4);
});

test('fleet arrivals sound on time while loading, then use the recording without replaying past cues',()=>{
 const {ctx,a}=setup({maxVoices:2});
 assert.equal(a.arrival('hyper',0,0,-90000,700),false);
 a.suspend();assert.equal(a.arrival('hyper',0,0,-35,700),false);a.resume();
 assert.equal(ctx.sources.length,0,'inaudible and paused cues allocate no source');
 assert.ok(a.arrival('hyper',0,0,-35,700));
 const first=ctx.sources[0];
 assert.equal(first.started[0],ctx.currentTime);
 assert.ok(first.stopAt>0&&first.stopAt<1,'the temporary sweep ends on its own');
 assert.equal(ctx.sources.length,1);
 assert.ok(a.arrival('hyper',0,0,-35,700));
 assert.equal(a.arrival('hyper',0,0,-35,700),false,'simultaneous arrivals respect the voice cap');
 assert.equal(a.stats().arrivals,2);
 const take=buf(.5);a.useSamples({'arrive-hyper':take});
 ctx.currentTime=1;a.update(1/30);
 assert.equal(a.stats().voices,0);assert.equal(ctx.sources.length,2,'loading the take causes no replay');
 assert.ok(a.arrival('hyper',0,0,-35,700));
 assert.equal(ctx.sources.length,3);assert.equal(ctx.sources.at(-1).buffer,take);
});

test('discharges have an immediate dry attack, bounded tail and different weapon character',()=>{
 const {ctx,a}=setup({hrtf:false}),captures=[];
 for(const style of ['laser','pulse','kinetic','plasma','rail']){
  ctx.currentTime+=.5;assert.equal(a.shot(style,0,0,-30,5,14,1,{category:style,ship:5}),true);a.update(.05);
  const e=[...a._debug.EM.values()].filter(e=>e.id.startsWith('w')).at(-1),d=e.buf.getChannelData(0),sr=e.buf.sampleRate;
  let peak=0,at=0,tail=0;for(let i=0;i<d.length;i++){if(Math.abs(d[i])>peak){peak=Math.abs(d[i]);at=i;}if(i>d.length-sr*.015)tail+=d[i]*d[i];}
  assert.ok(peak>.7&&peak<=.79,style+' preserves attack headroom');assert.ok(at/sr<.03,style+' attack is audible immediately');
  assert.ok(e.buf.duration<.4,style+' tail is compact');assert.ok(Math.sqrt(tail/(sr*.015))<peak*.12,style+' ends cleanly');
  captures.push(d);
 }
 const difference=(a,b)=>{let s=0;for(let i=0;i<Math.min(a.length,b.length);i++)s+=Math.abs(a[i]-b[i]);return s/Math.min(a.length,b.length);};
 assert.ok(captures.every((d,i)=>!i||difference(d,captures[i-1])>.02),'categories are audibly different waveforms');
});

test('distant salvos cannot occupy the space reserved for a close attack',()=>{
 const {ctx,a}=setup({quality:'Low',hrtf:false});
 let far=0;for(let i=0;i<40;i++)far+=!!a.shot('laser',i,0,-1000,5,14,1,{ship:i});
 assert.ok(far<=2&&a.stats().directed>=38,'distant simultaneous fire is summarized');
 assert.equal(a.shot('rail',0,0,-30,5,700,1,{ship:90,own:true}),true);
 a.update(1/30);const close=[...a._debug.EM.values()].find(e=>e.z===-30);assert.ok(close.voice&&!close.voice.dying,'the close heavy attack is voiced immediately');
 ctx.currentTime+=1;a.update(1);assert.equal(a.stats().weapons,0,'discharges leave silence after their tails');
});

test('pause suppresses new attacks and emitters, then a mobile resume accepts the next gesture',()=>{
 const {ctx,a}=setup();a.suspend();const before=a.stats().played;
 a.unlock();assert.equal(a.shot('laser',0,0,-30,5,12),false,'an unrelated gesture does not resume a paused battle');
 assert.equal(a.shot('laser',0,0,-30,5,12),false);assert.equal(a.impact('hull',0,0,-30,12),false);
 assert.equal(a.explosion(2,0,0,-30),false);assert.equal(a.ordnance('shell',0,0,-30,5,500,true),false);
 assert.equal(a.ships([fighter(1,0,-30)]),0);a.update(.1);assert.equal(a.stats().played,before);
 a.resume();assert.equal(a.shot('laser',0,0,-30,5,12),true);a.update(.1);assert.ok(a.stats().played>before);
 a.setVolume('master',0);a.unlock();assert.equal(a.volumes().master,0,'unlock never overrides mute');
});

test('retained decoded recordings obey a fixed memory budget and leave procedural fallback available',async()=>{
 const ctx=fakeContext(),previous=global.fetch;ctx.decodeAudioData=async()=>buf(100);
 const roles=Object.fromEntries(Array.from({length:10},(_,i)=>['sample'+i,['s'+i+'.mp3']]));
 global.fetch=async url=>url.endsWith('manifest.json')?{ok:true,json:async()=>({roles,groups:{core:Object.keys(roles)}})}:{ok:true,arrayBuffer:async()=>new ArrayBuffer(64)};
 try{const a=ArmadaAudio.create({context:ctx,sampleBudgetBytes:4*1024*1024});a.unlock();await a.loadSamples('audio/manifest.json');
  assert.ok(a.stats().decodedBytes<=4*1024*1024,'retained decoded PCM is bounded');assert.ok(a.stats().decodedBytes>0);
  assert.equal(a.shot('plasma',0,0,-30,99,20),true,'unloaded hardware still has a fallback');
 }finally{global.fetch=previous;}
});

test('fresh ElevenLabs material is used under fleet identity with one voice per discharge and drive',()=>{
 const {ctx,a}=setup({hrtf:false});a.useSamples({'combat-pulse':buf(.4),'combat-cannon':buf(.3),'combat-impact':buf(.3),'combat-thruster':buf(5),'combat-rcs':buf(2)});
 a.shot('laser',0,0,-30,5,14);a.update(.03);const gun=[...a._debug.EM.values()].find(e=>e.id.startsWith('w'));
 assert.equal(gun.role,'shot-5','the fleet gun still supplies its body');assert.equal(gun.freshRole,'combat-pulse');assert.ok(gun.voice);
 ctx.currentTime+=.1;a.shot('kinetic',0,0,-30,5,14);a.impact('hull',0,0,-30,14);a.update(.03);
 assert.ok([...a._debug.EM.values()].some(e=>e.freshRole==='combat-cannon'));
 assert.ok([...a._debug.EM.values()].some(e=>e.freshRole==='combat-impact'));
 step(ctx,a,[fighter(1,0,-35,{throttle:.8,maneuver:.6})],3);
 const drive=a._debug.EM.get('n1');assert.equal(drive.role,'eng-f-5');assert.equal(drive.freshRole,'combat-thruster');
 assert.equal(drive.voice.src.buffer.duration,2,'fleet and fresh exhaust share one cached loop');
 assert.equal(a._debug.EM.get('r1').role,'combat-rcs','reaction control uses the new jet recording');
});

test('all 21 new effects ship with provenance, loop validation and bounded downloads',()=>{
 const man=JSON.parse(fs.readFileSync(path.join(root,'audio/manifest.json'))),report=JSON.parse(fs.readFileSync(path.join(root,'audio/combat-import-report.json'))),provenance=JSON.parse(fs.readFileSync(path.join(root,'bench/audio/elevenlabs-combat-2026-12-02.json')));
 const counts={'combat-pulse':4,'combat-cannon':2,'artillery-shell':4,'combat-thruster':4,'combat-explosion':2,'combat-debris':2,'combat-impact':2,'combat-rcs':1};
 assert.equal(report.shipped_takes,21);assert.equal(provenance.records.length,21);assert.ok(report.shipped_bytes<750000);
 for(const [role,n] of Object.entries(counts)){
  assert.equal(man.roles[role].length,n,role);assert.ok(man.groups.core.includes(role));
  for(const take of report.roles[role]){assert.ok(!take.rejected);assert.equal(take.clip,0);assert.match(take.sha256,/^[a-f0-9]{64}$/);}
 }
 for(const r of provenance.records){assert.ok(r.prompt.length>100);assert.match(r.source_sha256,/^[a-f0-9]{64}$/);}
 assert.ok(!/https?:\/\//.test(JSON.stringify(provenance)),'the audit record never retains signed download URLs');
});

test('ionic intake stays local, clears before release and shares the detail cap',()=>{
 for(const hrtf of [true,false]){
  const {ctx,a}=setup({quality:'Low',maxVoices:12,hrtf});
  assert.equal(a.precharge(0,0,0,-1500,450),false);
  const accepted=Array.from({length:60},(_,i)=>a.precharge(i,40,0,-60,450));
  assert.equal(accepted.filter(Boolean).length,2);
  assert.ok(ctx.stops.some(t=>t>.6&&t<.75));
  a.suspend();assert.equal(a.precharge(61,40,0,-60,450),false);
  a.resume();ctx.currentTime=.75;
  for(const style of ['ion','salvo','sweep','siege']){
   assert.ok(a.ordnance('missile',40,0,-60,5,450,style==='siege',false,style));
   ctx.currentTime+=.15;
  }
  assert.ok(a.stats().voices<=12);
 }
});

test('a phone starts in the small speaker mix and both manual stereo choices persist',()=>{
 const store=new Map(),originalMedia=global.matchMedia,originalStorage=global.localStorage;
 global.matchMedia=()=>({matches:true});
 global.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 try{
  const {a,ctx}=setup(),g=a._debug.graph(),cut=g.hp.frequency.value;
  assert.equal(a.output,'phone');assert.equal(a.headphones,false);assert.ok(cut>=100);
  assert.ok(g.presence.gain.value>0&&g.air.gain.value<0);
  a.output='headphones';
  assert.equal(a.headphones,true);assert.equal(setup().a.output,'headphones');
  assert.ok(g.hp.frequency.events.find(e=>e[0]==='target'&&e[1]<50));
  a.headphones=false;assert.equal(setup().a.output,'speakers');
  a.output='phone';assert.equal(setup().a.output,'phone');assert.equal(ctx.created.comp,1);
  a.output='invalid';assert.equal(a.output,'phone');
  assert.ok(g.comp.connections.includes(g.master),'master volume follows compression');
 }finally{
  if(originalMedia===undefined)delete global.matchMedia;else global.matchMedia=originalMedia;
  if(originalStorage===undefined)delete global.localStorage;else global.localStorage=originalStorage;
 }
});

test('one slow frame still voices its fresh attack but a stalled page cannot replay old shots',()=>{
 const {a,ctx}=setup();
 a.shot('pulse',0,0,-22,5,14);ctx.currentTime+=.105;a.update(.105);
 assert.equal(a.stats().weapons,1);assert.equal(ctx.sources.at(-1).started[1],0);
 ctx.currentTime+=1;a.update(1);const played=a.stats().played;
 a.shot('pulse',0,0,-22,5,14);ctx.currentTime+=.35;a.update(.35);
 assert.equal(a.stats().played,played);
 a.setListener(10,0,0,0,0,-1);a.update(.05);assert.ok(a._debug.L.vx>0);
 a.resetListenerMotion();a.setListener(30,0,0,0,0,-1);a.update(.05);
 assert.equal(a._debug.L.vx,0,'a camera cut cannot be heard as sudden acceleration');
});

test('pause fades the scene but keeps the confirmation available, restart releases the old fleet',()=>{
 const {ctx,a}=setup(),graph=a._debug.graph();
 step(ctx,a,[fighter(1,0,-45)]);
 const motor=a._debug.EM.get('n1').voice;
 a.shot('pulse',0,0,-25,5,18);
 a.cockpit({fleet:5,cls:'f',throttle:1});
 a.freeze(true);
 const n=graph.scene.gain.events.length;
 a.freeze(true);
 assert.equal(graph.scene.gain.events.length,n);
 assert.ok(graph.scene.gain.events.some(e=>e[0]==='target'&&e[1]===0));
 assert.equal(a.ui('confirm'),true);
 assert.ok(graph.B.ui.connections.includes(graph.pre));
 a.beginBattle([9,13]);assert.equal(a.stats().emitters,0);
 assert.ok(motor.dying);assert.equal(a.stats().cockpit,false);
 assert.equal(graph.scene.gain.events.at(-1)[1],1);
 assert.equal(a.ui('launch'),true);
});

test('dense nearby volleys clear space without suppressing an isolated or cockpit attack',()=>{
 const {a,ctx}=setup({output:'phone'});
 const volume=a._debug.graph().wAuto.gain;
 a.shot('laser',0,0,-40,5,14,1,{ship:0});
 a.update(.01);
 assert.equal(volume.events.filter(e=>e[0]==='target').length,0);
 ctx.currentTime+=.01;
 for(let i=1;i<=4;i++)a.shot('laser',i,0,-40,5,14,1,{ship:i});
 a.update(.01);
 assert.ok(volume.events.at(-1)[1]<.65);
 ctx.currentTime+=.6;
 a.shot('laser',0,0,-40,5,14,1,{ship:1,own:true});a.update(.1);
 assert.equal(volume.events.at(-1)[1],1);
 assert.equal([...a._debug.EM.values()].find(e=>e.inside).voice.lp.connections[0],a._debug.graph().insideSfx);
});

test('a new battle retires cockpit loops, emitters and scheduled attacks before reusing ship IDs',()=>{
 const {a,ctx}=setup({tribute:true});a.useSamples({'cockpit-f':buf(3),'combat-rcs':buf(2)});
 const ship=fighter(1,0,-35,{throttle:1});step(ctx,a,[ship],30);
 a.cockpit(ship);const charge=a.weapon('ion-charge',0,0,-120);
 a.explosion(2,0,0,-3000);a.shot('laser',0,0,-30,5,14,1,{ship:1});a.ships([ship]);a.update(.03);
 assert.ok(a.stats().cockpit&&a.stats().engines&&a.stats().weapons&&charge.active);
 a.setVolume('master',.42);a.beginBattle([]);
 assert.ok(!a.stats().cockpit&&!charge.active);
 assert.equal(a.stats().emitters,0);assert.equal(a.stats().voices,0);
 assert.ok(ctx.sources.every(s=>s.stopAt<=ctx.currentTime+.56),'all previous battle sources stop after their short fade');
 assert.equal(a.volumes().master,.42);assert.ok(a.hasSamples);
 assert.ok(a.shot('laser',0,0,-30,5,14,1,{ship:1}),'no stale cooldown on the same gun ID');
 step(ctx,a,[{...ship,throttle:0}]);assert.equal(a._debug.EM.get('n1').burn,0);
});

test('Tribute New uses edited recordings directly, without synthesized attacks or duplicate voices',()=>{
 const {a,ctx}=setup({tribute:true,hrtf:false});
 const clips={'weapon-laser-5':buf(.39),'launch-torpedo':buf(1),'artillery-rail':buf(1.06),
  'ion-charge':buf(2.2),'ion-fire':buf(3.2),intake:buf(.67),'ui-tick':buf(.12),'hit-heavy':buf(.51)};
 a.useSamples(clips);
 const one=(play,role)=>{
  const n=ctx.sources.length;assert.ok(play(),role);
  assert.equal(ctx.sources.length,n+1,role);assert.equal(ctx.sources.at(-1).buffer,clips[role],role);
 };
 one(()=>a.ui('tick'),'ui-tick');
 one(()=>a.precharge(5,0,0,-15,220),'intake');
 one(()=>a.ordnance('torpedo',0,0,-50,5,20),'launch-torpedo');
 one(()=>a.ordnance('rail',0,0,-500,5,800,true),'artillery-rail');
 const charge=a.weapon('ion-charge',0,0,-120,1,5,800,5);
 assert.ok(charge.active);
 assert.equal(ctx.sources.at(-1).buffer,clips['ion-charge']);
 assert.equal(ctx.sources.at(-1).playbackRate.value,clips['ion-charge'].duration/5);
 charge.cancel();assert.equal(charge.active,false);
 one(()=>a.weapon('ion-fire',0,0,-30),'ion-fire');
 one(()=>{a.shot('laser',0,0,-30,5,14);a.update(.03);return true;},'weapon-laser-5');
 one(()=>{a.impact('heavy',0,0,-30,30);a.update(.03);return true;},'hit-heavy');
 assert.equal(a.stats().preparedBytes,0);
 assert.equal(ctx.created.osc||0,0);
});

test('Tribute New routes cockpit beams and ordnance inside and moves held beams outside on exit',()=>{
 const {a,ctx}=setup({tribute:true});
 const g=a._debug.graph(),beam={key:'pilot',ax:0,ay:0,az:-20,bx:0,by:0,bz:-300,fleet:5,len:15,own:true};
 a.cockpit(fighter(1,0,-20));a.beams([beam]);a.update(.03);
 const held=a._debug.EM.get('bpilot'),attack=[...a._debug.EM.values()].find(e=>e.id.startsWith('a'));
 const old=held.voice;
 for(const e of [held,attack]){
  assert.ok(e.inside);assert.ok(e.voice.lp.connections.includes(g.insideSfx));
 }
 const missile=buf(.8);a.useSamples({'launch-missile':missile});
 assert.ok(a.ordnance('missile',0,0,-10,5,15,false,true));
 const src=ctx.sources.at(-1);assert.equal(src.buffer,missile);
 assert.ok(src.connections[0].connections[0].connections.includes(g.insideSfx));
 ctx.currentTime+=.04;a.cockpit(null);a.beams([{...beam,own:false}]);a.update(.04);
 assert.ok(old.dying);assert.ok(held.voice.pn);assert.ok(!held.inside);
 assert.equal(a.stats().beams,1);
});
