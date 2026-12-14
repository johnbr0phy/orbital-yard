const test=require('node:test'),assert=require('node:assert/strict');
const Audio=require('../../armada-audio-new.js');
function buffer(channels,length,sampleRate){
 const data=new Float32Array(length);
 return {numberOfChannels:channels,length,sampleRate,duration:length/sampleRate,getChannelData:()=>data};
}
function scene(sampleRate=48000){
 const sources=[],filters=[];
 const param=()=>({events:[],setValueAtTime(v,t){this.events.push([v,t]);},
  linearRampToValueAtTime(v,t){this.events.push([v,t]);},exponentialRampToValueAtTime(v,t){this.events.push([v,t]);}});
 const node=()=>({gain:param(),frequency:param(),Q:param(),playbackRate:param(),connect(n){this.out=n;},
  start(t,offset){this.at=t;this.offset=offset;},stop(t){this.end=t;}});
 const context={currentTime:0,sampleRate,createBuffer:buffer,createGain:node,createOscillator:node,
  createBufferSource(){const s=node();sources.push(s);return s;},
  createBiquadFilter(){const f=node();filters.push(f);return f;}};
 const a=Audio.create({context,quality:'Low',output:'phone'});a.unlock();
 return {a,context,sources,filters};
}

test('drive motion follows the flash with and without recordings, in either direction',()=>{
 const {a,context,sources,filters}=scene(),take=buffer(1,96000,48000);
 take.getChannelData(0).fill(.5,57600,60000); // 50 ms crest at 1.225 s
 const times={hyper:.055,warp:.078,jump:.245,conduit:.155,rift:.181,rocket:.112};
 for(const exit of [false,true])for(const loaded of [false,true]){
  const shapes=new Set();
  for(const [style,flash] of Object.entries(times)){
   if(loaded)a.useSamples({[(exit?'exit-':'arrive-')+style]:take});
   context.currentTime+=2;
   const n=sources.length;
   assert.ok(a.arrival(style,0,0,-25,700,exit));assert.equal(sources.length,n+1);
   const src=sources.at(-1),edge=filters.findLast(f=>f.type===(loaded?'peaking':'bandpass'));
   const levels=(loaded?edge.out:edge.out.out).gain.events;
   const peak=levels.find(([v])=>v===1)[1]-src.at;
   if(!exit)assert.ok(Math.abs(peak-flash)<1e-6,style);
   if(loaded)assert.ok(Math.abs((1.225-src.offset)/src.playbackRate.events[0][0]-peak)<1e-6);
   const f=edge.frequency.events;
   assert.equal(f[0][0]<f.at(-1)[0],exit);
   assert.ok(f.some(([,t])=>Math.abs(t-src.at-peak)<1e-6));
   assert.ok(levels.every(([v,t],i)=>v>=0&&t<=src.end&&(!i||t>=levels[i-1][1])));
   assert.equal(levels.at(-1)[0],0);
   shapes.add(levels.map(([v])=>v).join(','));
  }
  assert.equal(shapes.size,6,'each drive has a distinct rhythm');
 }
});

test('deflectors ring above the buzzing field and machine shields strike again after a gap',()=>{
 for(const sr of [8000,48000]){
  const {a,context}=scene(sr);
  const hit=kind=>{
   context.currentTime+=2;assert.ok(a.impact('shield-'+kind,0,0,-20,80));
   return [...a._debug.EM.values()].at(-1).buf;
  };
  const rms=(b,start,end,band=false)=>{
   const d=b.getChannelData(0),r=b.sampleRate;
   let sum=0,low=0;
   for(let i=Math.round(start*r);i<Math.round(end*r);i++){
    low+=(1-Math.exp(-2*Math.PI*360/r))*(d[i]-low);
    sum+=(band?d[i]-low:d[i])**2;
   }
   return Math.sqrt(sum/((end-start)*r));
  };
  const brightness=b=>rms(b,.075,.19,true)/rms(b,.075,.19);
  const ring=hit('ring'),hum=hit('hum'),crackle=hit('crackle');
  assert.ok(brightness(ring)>brightness(hum)*1.25);
  assert.ok(rms(crackle,.14,.15)>10*rms(crackle,.12,.14));
  assert.ok(rms(ring,.18,.21)>3*rms(crackle,.18,.21));
 }
});
