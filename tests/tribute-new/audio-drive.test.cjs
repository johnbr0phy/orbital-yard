// Drive synthesis and pass timing with a small deterministic PCM source.
// Exercise the real sample buffers and automation targets without an audio device.
const test=require('node:test'),assert=require('node:assert/strict');
const Audio=require('../../armada-audio-new.js');
const sr=16000;
function buffer(ch,n,rate){
 const data=new Float32Array(n);
 return {length:n,sampleRate:rate,numberOfChannels:ch,duration:n/rate,getChannelData:()=>data};
}
function tone(hz,seconds=3,envelope=()=>1){
 const b=buffer(1,Math.round(seconds*sr),sr),d=b.getChannelData(0);
 for(let i=0;i<d.length;i++)d[i]=.13*Math.sin(i/sr*2*Math.PI*hz)*envelope(i/sr);
 return b;
}
function setup(){
 const sources=[],node=()=>({connect(to){this.next=to;},start(){},stop(t){this.stopped=t;},gain:{},frequency:{},Q:{},playbackRate:{}});
 const context={sampleRate:sr,currentTime:0,destination:node(),createBuffer:buffer,createGain:node,createBiquadFilter:node,
  createBufferSource(){const s=node();sources.push(s);return s;}};
 const a=Audio.create({context,hrtf:false,quality:'Low'});a.unlock();a.setListener(0,0,0,0,0,-1);
 const update=()=>{a.update(1/30);context.currentTime+=1/30;};
 return {a,context,sources,update};
}
const ship=(id,extra={})=>({id,fleet:0,cls:'f',x:4,y:0,z:-22,vx:0,fx:1,len:10,throttle:1,...extra});

test('a sub-heavy recording gains audible overtones in a single bounded, seamless drive voice',()=>{
 const {a,update}=setup(),raw=tone(100);
 a.useSamples({'eng-f-0':raw,'combat-thruster':tone(100)});
 a.ships([ship(0)]);update();
 const e=a._debug.EM.get('n0'),src=e.voice.src,d=src.buffer.getChannelData(0),start=Math.round(src.loopStart*sr);
 assert.equal(a.stats().engines,1);assert.equal(src.buffer.duration,2);assert.equal(src.loopEnd,2);
 assert.ok(d.every(Number.isFinite));
 // A pure 100 Hz input should leave the low register audible and add pressure near 400 Hz.
 const strength=hz=>{
  let x=0,y=0;
  for(let i=start;i<start+sr;i++){const p=2*Math.PI*hz*i/sr;x+=d[i]*Math.cos(p);y+=d[i]*Math.sin(p);}
  return 2*Math.hypot(x,y)/sr;
 };
 assert.ok(strength(100)>.04);assert.ok(strength(402)>.04);
 assert.ok(Math.abs(d.at(-1)-d[start-1])<1e-4,'the tail continues into the loop start');
 for(let i=0;i<100;i++){a.ships([ship(0)]);update();}
 assert.equal(e.voice.src,src,'a held burn does not retrigger the motor');
});

test('a camera cut spreads blend preparation across frames and reuses the finished buffers',()=>{
 const {a,update}=setup(),list=Array.from({length:6},(_,id)=>ship(id,{fleet:id}));
 const samples={'combat-thruster':tone(120)};
 for(const {fleet} of list)samples['eng-f-'+fleet]=tone(130+fleet);
 a.useSamples(samples);
 for(let frame=0;frame<list.length;frame++){
  a.ships(list);update();
  assert.equal([...a._debug.EM.values()].filter(e=>e.buf?.duration===2).length,frame+1);
  assert.ok(a.stats().engines<=4);
 }
 const buffers=list.map(s=>a._debug.EM.get('n'+s.id).buf);
 a.ships(list);update();
 list.forEach((s,i)=>assert.equal(a._debug.EM.get('n'+s.id).buf,buffers[i]));
});

test('close crossings rise above a matched-speed chase and identical engines run out of phase',()=>{
 const {a,update}=setup(),list=[ship(1),ship(2)];
 for(let i=0;i<45;i++){a.ships(list);update();}
 const one=a._debug.EM.get('n1'),two=a._debug.EM.get('n2'),chase=one.cur;
 assert.notEqual(one.phase,two.phase);assert.ok(Math.abs(one.rate-two.rate)>.01);
 list[0].vx=380;a.ships(list);update();
 assert.ok(one.cur>1.5*chase);
});

test('a late heavy pass lands at the crossing, including when the original peak is more than a second away',()=>{
 const {a,context,update}=setup();
 a.useSamples({'whoosh-1':tone(135,2.4,t=>4*Math.exp(-(((t-1.5)/.045)**2)))});
 assert.ok(a.flyby(-45,0,-20,300,0,0,5,350,.15,{layer:true,ship:7}));
 update();
 const e=[...a._debug.EM.values()][0],d=e.buf.getChannelData(0);
 assert.ok(e.voice);assert.equal(e.dop,1);assert.ok(Math.abs(d[0])<1e-6&&Math.abs(d.at(-1))<1e-6);
 let best=0,peak=0;
 for(let i=0;i<d.length;i+=160){
  let sum=0;for(let j=i;j<Math.min(i+160,d.length);j++)sum+=d[j]*d[j];
  if(sum>best){best=sum;peak=(i+80)/sr;}
 }
 assert.ok(Math.abs(e.t0+peak-.15)<.05,'heard at '+(e.t0+peak));
 context.currentTime=.3;update();assert.ok(e.x>0,'the wake follows the receding ship');
});

test('cockpit boost opens the motor and switching ships clears the previous thrust',()=>{
 const {a,update,sources}=setup(),pilot={fleet:0,cls:'f',throttle:1};
 const step=(s,n)=>{for(let i=0;i<n;i++){a.cockpit(s);update();}};
 step(pilot,50);
 const motor=sources.find(s=>s.loop),rate=motor.playbackRate.value,level=motor.next.gain.value;
 step({...pilot,boost:1},12);
 assert.ok(motor.playbackRate.value>rate+.03);assert.ok(motor.next.gain.value>level*1.1);
 step({...pilot,fleet:1,throttle:0},1);
 assert.ok(motor.stopped>0);assert.ok(sources.at(-1).next.gain.value<level*.1);
 a.cockpit(null);assert.ok(sources.at(-1).stopped>0);
});
