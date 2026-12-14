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
