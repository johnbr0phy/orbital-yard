// Inspect the actual mono buffers queued by shot(). The small context leaves
// out playback so these checks need neither an audio device nor decoded MP3s.
const test=require('node:test'),assert=require('node:assert/strict');
const Audio=require('../../armada-audio-new.js');

function buffer(channels,length,sampleRate){
 const data=new Float32Array(length);
 return {length,sampleRate,duration:length/sampleRate,numberOfChannels:channels,getChannelData:()=>data};
}
function bench(sampleRate=48000){
 const context={sampleRate,currentTime:0,createBuffer:buffer},audio=Audio.create({context});
 audio.unlock();
 function render(style,size=14){
  context.currentTime+=1;
  assert.ok(audio.shot(style,0,0,-20,5,size));
  return [...audio._debug.EM.values()].at(-1).buf;
 }
 return {audio,render};
}
const styles=['laser','pulse','kinetic','plasma','organic','phaser','beam','arc','rail','ion-fire'];
function power(b,from,to){
 const x=b.getChannelData(0),i0=Math.round(from*b.sampleRate),i1=Math.round(to*b.sampleRate);
 let sum=0;for(let i=i0;i<i1;i++)sum+=x[i]*x[i];
 return sum/(i1-i0);
}

test('all dry fallback attacks start promptly and ease to zero at low, mobile and desktop rates',()=>{
 for(const rate of [8000,32000,44100,48000]){
  const {render}=bench(rate);
  for(const style of styles){
   const b=render(style),x=b.getChannelData(0),label=style+' at '+rate;
   assert.equal(b.numberOfChannels,1);
   assert.ok(x.every(Number.isFinite),label);
   assert.ok(x[0]===0&&x.at(-1)===0,label+' has silent endpoints');
   let peak=0,at=0;
   for(let i=0;i<x.length;i++)if(Math.abs(x[i])>peak){peak=Math.abs(x[i]);at=i;}
   assert.ok(peak>.77&&peak<.79,label+' retains headroom');
   assert.ok(at/rate<.03,label+' peaks during the initial attack');
   const start=power(b,0,.015),tail=power(b,b.duration-.015,b.duration);
   assert.ok(start>.008&&tail<.004*start,label+' has a strong attack and a clean tail');
  }
 }
});

// First 64 ms, uniform 15.625 Hz bins. Compare the energy in the midrange
// and upper treble, independent of peak normalisation or the output mix.
function bands(b){
 const data=b.getChannelData(0),n=Math.round(.064*b.sampleRate);
 let mid=0,treble=0,total=0;
 for(let k=0;k<=n/2;k++){
  const hz=k*b.sampleRate/n,c=2*Math.cos(2*Math.PI*k/n);
  let a=0,z=0;for(let i=0;i<n;i++){const y=data[i]+c*a-z;z=a;a=y;}
  const energy=a*a+z*z-c*a*z;
  total+=energy;
  if(hz>=300&&hz<=4000)mid+=energy;
  if(hz>=7000)treble+=energy;
 }
 return {mid:mid/total,treble:treble/total};
}

test('distinct resonances carry the fallback through small speakers without a common hiss',()=>{
 const {audio,render}=bench(32000);
 // A silent take selects a repeatable variant of each fallback.
 const silent=buffer(1,3200,32000);
 audio.useSamples(Object.fromEntries(styles.map(style=>['weapon-'+style,silent])));
 for(const style of styles){
  const {mid,treble}=bands(render(style));
  assert.ok(mid>.25,style+' has too little midrange '+mid);
  assert.ok(treble<.1,style+' has too much treble '+treble);
 }
});

test('a double pulse still has a gap when the supplied recording is continuous',()=>{
 const {audio,render}=bench();
 const source=buffer(1,12000,48000);
 source.getChannelData(0).forEach((_,i,x)=>x[i]=.5*Math.sin(2*Math.PI*726*i/48000));
 audio.useSamples({'shot-5':source});
 const b=render('pulse'),between=power(b,.026,.03);
 assert.ok(power(b,.005,.015)>4*between&&power(b,.035,.042)>2*between);
 assert.equal(render('pulse'),b,'repeats reuse prepared PCM');
 assert.equal(audio.stats().preparedBytes,b.length*4);
 const big=render('pulse',600);
 assert.ok(big.duration>b.duration*1.2,'larger ships have their own longer take');
});

test('a stray sample in the pre-roll cannot separate a recording from its attack',()=>{
 const {audio,render}=bench(48000);
 const source=buffer(1,11025,44100),data=source.getChannelData(0);
 for(let i=4410;i<data.length;i++)data[i]=.45*Math.sin(2*Math.PI*800*i/44100);
 audio.useSamples({'shot-5':source});
 const clean=render('laser').getChannelData(0),padded=buffer(1,source.length,44100);
 padded.getChannelData(0).set(data);padded.getChannelData(0)[18]=.25;
 audio.useSamples({'shot-5':padded});
 const withClick=render('laser').getChannelData(0);
 assert.notEqual(clean,withClick);
 assert.deepEqual(clean,withClick);
});

test('preparing many distinct recordings evicts the oldest take within 12 MiB',()=>{
 const {audio,render}=bench(),budget=12*1024*1024;
 const first=buffer(1,48,48000);
 function prepare(take){
  audio.useSamples({'weapon-ion-fire':take});
  return render('ion-fire',600);
 }
 const initial=prepare(first),size=initial.length*4;
 assert.equal(prepare(first),initial);
 for(let bytes=size;bytes<=budget;bytes+=size){
  prepare(buffer(1,48,48000));
  assert.ok(audio.stats().preparedBytes<=budget);
 }
 assert.ok(audio.stats().preparedBytes>budget-size,'the cache holds up to the limit');
 assert.notEqual(prepare(first),initial,'evicted takes rebuild on demand');
});

// Use a common silent recording to select a repeatable variant. Different
// pitch envelopes should survive even if all fleets have the same material.
test('Imperial and Rebel discharges bend down to distinct notes by hull and mount',()=>{
 const sr=32000,context={sampleRate:sr,currentTime:0,createBuffer:buffer},a=Audio.create({context});
 const shared=buffer(1,6400,sr);a.unlock();a.useSamples({'shot-5':shared,'shot-6':shared});
 function fire(fleet,size,hero=false){
  context.currentTime++;
  assert.ok(a.shot('laser',0,0,-20,fleet,size,.7,{hero}));
  return [...a._debug.EM.values()].at(-1).buf;
 }
 function dominant(b,start,length){
  const x=b.getChannelData(0);let peak=0,hz=0;
  for(let f=50;f<2200;f+=10){
   const c=2*Math.cos(2*Math.PI*f/sr);let u=0,v=0;
   for(let i=Math.round(start*sr);i<Math.round((start+length)*sr);i++){
    const next=x[i]+c*u-v;v=u;u=next;
   }
   const p=u*u+v*v-c*u*v;if(p>peak){peak=p;hz=f;}
  }
  return hz;
 }
 const shots=[fire(5,14),fire(6,14),fire(6,34,true),fire(5,880),fire(6,600)];
 const tail=shots.map(b=>dominant(b,.084,.027));
 for(const [i,b] of shots.entries()){
  assert.ok(dominant(b,.005,.012)>2*tail[i],String(tail));
  assert.ok(b.getChannelData(0).every(Number.isFinite));
 }
 assert.ok(tail[1]>tail[0]*1.6&&tail[3]<tail[0]&&tail[4]<tail[1]&&tail[4]>tail[3],String(tail));
 assert.equal(fire(6,34),shots[1]);
 assert.equal(fire(6,34,true),shots[2]);
 assert.ok(shots[2].duration>shots[1].duration&&shots[2].duration<shots[4].duration);
});

test('near misses peak at the predicted crossing, with or without a long recording',()=>{
 for(const sr of [8000,48000]){
  const context={sampleRate:sr,currentTime:0,createBuffer:buffer},a=Audio.create({context});
  a.unlock();a.setListener(0,0,0,0,0,-1);
  const raw=buffer(1,sr,sr);
  raw.getChannelData(0).forEach((_,i,x)=>{if(i>sr*.75)x[i]=.7*Math.sin(i*.41);});
  function pass(fleet,eta){
   context.currentTime++;
   assert.ok(a.whizz(-1000*eta,0,-18,1000,0,0,eta,false,fleet));
   const e=[...a._debug.EM.values()].at(-1),b=e.buf;
   assert.ok(b.getChannelData(0).every(Number.isFinite));
   assert.ok(Math.abs(e.t0-context.currentTime+.049-eta)<1e-5);
   assert.ok(power(b,.04,.06)>power(b,.135,.155)*12);
   return b;
  }
  const dry=pass(5,.05);
  assert.equal(dry,pass(5,.45));
  a.useSamples({'whizz-e':raw});
  const wet=pass(5,.24);
  assert.notEqual(wet,dry);assert.notEqual(wet,pass(6,.24));
  assert.ok(!a.whizz(0,0,-800,10,0,0,.25,false,6));
 }
});

test('fighter wire falls at least 20 dB by 100–150 ms with a silent recording',()=>{
 for(const sampleRate of [32000,44100,48000]){
  const context={sampleRate,currentTime:0,createBuffer:buffer},a=Audio.create({context,output:'phone'});
  const silent=buffer(1,.2*sampleRate,sampleRate);
  a.unlock();a.useSamples({'shot-5':silent,'shot-6':silent});
  for(const fleet of [5,6]){
   context.currentTime++;
   assert.ok(a.shot('laser',0,0,-30,fleet,14));
   const b=[...a._debug.EM.values()].at(-1).buf;
   assert.ok(power(b,.005,.015)>100*power(b,.1,.15),'wire '+fleet+' at '+sampleRate);
  }
 }
});

test('simultaneous barrels share a discharge while a separate close ship and pilot stay audible',()=>{
 const context={sampleRate:32000,currentTime:0,createBuffer:buffer,createGain:()=>({gain:{}})};
 const a=Audio.create({context,quality:'Low',output:'phone'});a.unlock();
 const fire=(ship,barrel,d,own=false)=>a.shot('laser',0,0,-d,5,14,.8,{ship,barrel,own});
 assert.ok(fire(1,0,860));
 assert.equal(fire(2,0,860),false,'distant ships from one fleet share a volley');
 assert.ok(fire(1,0,30),'a close pass cuts through the distant volley');
 assert.equal(fire(1,1,30),false,'a paired barrel shares the same attack');
 assert.ok(fire(2,1,30));
 assert.ok(fire(1,1,30,true));
 assert.equal(a.stats().transients,4);
 context.currentTime+=.1;
 assert.ok(fire(1,1,30),'the next burst speaks again');
 context.currentTime+=.22;
 assert.ok(fire(3,0,860));
 a.beginBattle([]);
 assert.ok(fire(3,0,860),'restart releases the previous fleet’s volley');
});
