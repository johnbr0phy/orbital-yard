// Exercise the actual buffers, source timing and voice limits without an audio device.
const test=require('node:test'),assert=require('node:assert/strict');
const Audio=require('../../armada-audio-new.js');
function buffer(channels,length,sampleRate){
 const data=new Float32Array(length);
 return {numberOfChannels:channels,length,sampleRate,duration:length/sampleRate,getChannelData:()=>data};
}
function scene(rate=48000){
 const sources=[],modulators=[];
 const param=()=>({events:[],setValueAtTime(v,t){this.events.push([v,t]);},linearRampToValueAtTime(v,t){this.events.push([v,t]);},
  exponentialRampToValueAtTime(v,t){this.events.push([v,t]);}});
 const node=()=>({connect(n){this.output=n;},disconnect(){}});
 const source=list=>{const s={...node(),playbackRate:param(),frequency:param(),start(t,offset){this.at=t;this.offset=offset;},stop(t){this.end=t;}};list.push(s);return s;};
 const context={currentTime:0,sampleRate:rate,createBuffer:buffer,createGain:()=>({...node(),gain:param()}),
  createBufferSource:()=>source(sources),createOscillator:()=>source(modulators)};
 const a=Audio.create({context,quality:'Low',maxVoices:12,output:'phone'});a.unlock();
 return {a,context,sources,modulators};
}
function contact(scene,kind,size){
 const {context,a}=scene;context.currentTime+=2;
 assert.ok(a.impact(kind,0,0,-20,size));a.update(.03);
 const e=[...a._debug.EM.values()].at(-1);
 assert.ok(e.voice);assert.equal(e.voice.src.buffer,e.buf);
 return e.buf;
}
test('a single cached contact voice carries the material response and hull size',()=>{
 for(const rate of [8000,44100,48000]){
  const s=scene(rate);let count=0;
  for(const kind of ['hull','heavy','shield-ring','shield-hum','shield-crackle','debris','sparks','groan']){
   const small=contact(s,kind,18),large=contact(s,kind,600),memory=s.a.stats().preparedBytes;
   assert.equal(contact(s,kind,600),large,'repeat uses the prepared buffer');
   assert.equal(s.a.stats().preparedBytes,memory);assert.ok(small.duration<large.duration);
   assert.equal(s.sources.length,count+=3);assert.equal(s.modulators.length,0);
   const data=large.getChannelData(0);
   assert.equal(large.numberOfChannels,1);assert.ok(data.every(Number.isFinite));
   assert.ok(data[0]===0&&data.at(-1)===0);
   let peak=0;for(const v of data)peak=Math.max(peak,Math.abs(v));
   assert.ok(peak>.7&&peak<.8);
  }
  assert.ok(s.a.stats().preparedBytes<1024*1024);
 }
});

test('a sub-heavy recording excites the plate in the phone speaker range',()=>{
 const s=scene(),b=buffer(1,48000,48000),x=b.getChannelData(0);
 for(let i=0;i<x.length;i++)x[i]=.6*Math.sin(i*2*Math.PI*70/b.sampleRate);
 s.a.useSamples({'hit-heavy':b});
 const heavy=contact(s,'heavy',600),data=heavy.getChannelData(0);
 // First 100 ms, measure power in the 240–1800 Hz band by summing DFT bins.
 const n=heavy.sampleRate/10;let energy=0,mid=0;
 for(let i=0;i<n;i++)energy+=data[i]**2;
 for(let k=24;k<=180;k++){
  const c=2*Math.cos(2*Math.PI*k/n);let a=0,b=0;
  for(let i=0;i<n;i++){const y=data[i]+c*a-b;b=a;a=y;}
  mid+=2*(a*a+b*b-c*a*b)/n;
 }
 assert.ok(mid/energy>.12,'audible midrange fraction '+mid/energy);
});

// Measure energy above two one-pole lowpasses. These are relative
// colour and timing checks on the actual mono buffers, before the bus EQ.
function material(b){
 const sr=b.sampleRate,d=b.getChannelData(0),k=1-Math.exp(-2*Math.PI*235/sr),h=1-Math.exp(-2*Math.PI*1250/sr);
 let low=0,mid=0,total=0,phone=0,bright=0,late=0;
 for(let i=0;i<d.length;i++){
  const v=d[i];low+=k*(v-low);mid+=h*(v-mid);
  total+=v*v;phone+=(v-low)**2;bright+=(v-mid)**2;
  if(i>.09*sr)late+=v*v;
 }
 return {phone:phone/total,brightness:bright/phone,late:late/total};
}

test('a glancing strike sheds bright fragments while buckled plating carries a second load',()=>{
 for(const rate of [8000,44100,48000]){
  const s=scene(rate);
  for(const size of [18,600]){
   const glancing=material(contact(s,'hull',size)),buckled=material(contact(s,'heavy',size));
   assert.ok(glancing.brightness>buckled.brightness*1.2);
   assert.ok(glancing.late<.08&&buckled.late>.2);
   assert.ok(buckled.phone>.3);
  }
 }
});

test('a volley on one patch of hull coalesces without masking heavy or spatially separated hits',()=>{
 const {a,context,sources}=scene();
 assert.ok(a.impact('hull',0,0,-100,20));
 for(let j=1;j<30;j++)assert.equal(a.impact('hull',j,0,-100,20),false);
 assert.ok(a.impact('heavy',4,0,-100,20));
 assert.ok(a.impact('hull',100,0,-100,20));
 a.update(.03);assert.equal(sources.length,3);
 context.currentTime+=.06;
 assert.ok(a.impact('hull',0,0,-100,20));
});

test('the long structural groan is recut around a late crest and promptly releases its voice',()=>{
 const s=scene(),take=buffer(1,5*48000,48000),d=take.getChannelData(0);
 for(let i=3*48000;i<3.18*48000;i++)d[i]=.72*Math.sin(i*2*Math.PI*775/48000);
 s.a.useSamples({groan:take});
 const b=contact(s,'groan',600);
 assert.ok(b.duration<1.3);assert.notEqual(b,take);
 const x=b.getChannelData(0);let y=0,z=0;
 for(let i=.34*b.sampleRate|0;i<.5*b.sampleRate;i++){
  const phase=i*2*Math.PI*775/(1.18*1.08*b.sampleRate);
  y+=x[i]*Math.sin(phase);z+=x[i]*Math.cos(phase);
 }
 assert.ok(Math.hypot(y,z)>.006*b.sampleRate,'the recorded crest survives the trim');
 s.context.currentTime+=1.6;s.a.update(.03);assert.equal(s.a.stats().impacts,0);
});

test('burst pressure has a distinct material, size and decay before any recordings arrive',()=>{
 for(const rate of [8000,48000]){
  const {a,context,sources}=scene(rate);
  const strike=(tier,style)=>{
   context.currentTime+=5;
   const n=sources.length,event=a.explosion(tier,0,0,-60,null,style);
   const b=sources[n].buffer,d=b.getChannelData(0);
   assert.ok(Math.abs(sources[n].at-context.currentTime-event.delay)<.003);
   assert.ok(d.every(Number.isFinite)&&d[0]===0&&d.at(-1)===0);
   assert.ok(!sources.slice(n).some(s=>s.loop),'no looping noise under the attack');
   assert.ok(material(b).phone>.28);
   return b;
  };
  const crystal=material(strike(2,'crystal')),reactor=material(strike(2,'reactor'));
  const magazine=material(strike(2,'magazine')),organic=material(strike(2,'organic'));
  assert.ok(crystal.brightness>reactor.brightness*1.8);
  assert.ok(organic.late>magazine.late&&magazine.late>reactor.late*2);
  const fighter=strike(0,'reactor'),giant=strike(3,'reactor');
  assert.ok(giant.duration>fighter.duration*2);
  assert.equal(strike(3,'reactor'),giant);
 }
});

test('alternate takes on the same ship carry different fracture patterns and reuse them',()=>{
 const {a,context,sources}=scene();
 a.useSamples({explosion0:[buffer(1,48000,48000),buffer(1,48000,48000)]});
 const fire=()=>{
  context.currentTime+=2;
  const n=sources.length;
  a.explosion(0,0,0,-40,null,'magazine');
  return sources.slice(n).find(s=>s.buffer.sampleRate===24000).buffer;
 };
 const first=fire(),second=fire();
 assert.notDeepEqual(first.getChannelData(0),second.getChannelData(0));
 assert.equal(fire(),first);
});

test('a second nearby collapse keeps its attack but yields the secondary sequence',()=>{
 const {a,context,sources}=scene();
 const fire=tier=>{
  const n=sources.length;
  assert.ok(a.explosion(tier,0,0,-40,null,'magazine'));
  const count=sources.length-n;
  context.currentTime+=.43;
  return count;
 };
 const lead=fire(2);assert.ok(lead>=4);
 assert.equal(fire(2),1);
 assert.ok(fire(3)>=lead);
 context.currentTime+=2;assert.equal(fire(2),lead);
});

test('fighter drives cut out or shed a second burst before recordings arrive',()=>{
 for(const rate of [8000,48000]){
  const {a,sources,context}=scene(rate);
  function breakup(boom){
   context.currentTime+=2;
   const start=sources.length,e=a.explosion(0,0,0,-100,boom,'reactor');
   const layers=sources.slice(start),front=context.currentTime+e.delay;
   assert.equal(a.stats().voices,1);assert.ok(layers.length<=4);
   assert.ok(layers.every(s=>s.at>=front&&s.end<front+.6));
   const gesture=layers.find(s=>s.at>front+.015&&s.at<front+.09).buffer;
   const d=gesture.getChannelData(0);
   assert.ok(d.every(Number.isFinite)&&d[0]===0&&d.at(-1)===0);
   assert.ok(d.some(x=>Math.abs(x)>.6));
   return {gesture,second:layers.some(s=>s.at>=front+.17)};
  }
  const cut=breakup('tie'),pair=breakup('cookoff'),memory=a.stats().preparedBytes;
  assert.equal(cut.second,false);assert.equal(pair.second,true);
  assert.ok(cut.gesture.duration<pair.gesture.duration);
  assert.equal(breakup('tie').gesture,cut.gesture);
  assert.equal(breakup('cookoff').gesture,pair.gesture);
  assert.equal(a.stats().preparedBytes,memory);assert.ok(memory<100*1024);
 }
});

test('ion bands cross and the torpedo exhaust rises after ejection in one spatial voice',()=>{
 for(const [kind,style] of [['ion','ion'],['torpedo','salvo']]){
  const {a,context,sources}=scene();
  context.createBiquadFilter=()=>({connect(){},frequency:{values:[],
   setValueAtTime(v){this.values.push(v);},exponentialRampToValueAtTime(v){this.values.push(v);}
  }});
  assert.ok(a.ordnance(kind,0,0,-30,kind==='ion'?5:6,20,false,false,style));
  assert.equal(a.stats().voices,1);assert.ok(sources.length<=4);
  const sweeps=sources.filter(s=>s.output.frequency.values.length>1);
  const direction=s=>Math.sign(s.output.frequency.values.at(-1)-s.output.frequency.values[0]);
  assert.deepEqual(sweeps.map(direction),kind==='ion'?[-1,1]:[-1,-1,1]);
  if(kind==='torpedo')assert.ok(sweeps.at(-1).at>sweeps[0].end);
 }
});

test('each ship failure has its own breakup timing before samples decode',()=>{
 for(const [kind,seconds] of [['reactor',.46],['magazine',.18],['crystal',.13],['organic',.33]]){
  const {a,sources}=scene(),event=a.explosion(2,0,0,-360,null,kind);
  assert.equal(event.failure,kind);assert.equal(event.delay,.03);
  assert.equal(a.stats().voices,1);assert.ok(sources.length<=7);
  assert.ok(sources.every(s=>s.at>=event.delay&&s.end<=event.delay+2));
  const second=sources.find(s=>s.at>=event.delay+.1);
  assert.ok(Math.abs(second.at-event.delay-seconds)<.01,kind);
 }
});
test('coincident failures have less gain and fewer layers, and cannot pin the one-shot pool',()=>{
 const {a,sources,context}=scene();
 const roles=['explosion1','explosion2','xcrack','combat-explosion','combat-debris','capital-break','boom-burst'];
 a.useSamples(Object.fromEntries(roles.map(role=>[role,buffer(1,48000,48000)])));
 const fire=()=>a.explosion(2,0,0,-100,'burst','magazine');
 const first=fire(),count=sources.length;
 assert.ok(count>=6&&count<=10);
 const next=fire();assert.ok(next.gain<first.gain*.6);
 const n=sources.length;fire();assert.ok(sources.length-n<count);
 for(let i=0;i<50;i++)fire();
 assert.equal(a.stats().dips,1);assert.ok(a.stats().voices<=5);
 assert.ok(sources.every(s=>s.end>s.at&&s.output.gain.events.at(-1)[0]===0));
 context.currentTime=5;a.update(.03);assert.equal(a.stats().voices,0);
});
test('a distant capital produces a single delayed roll even while samples load',()=>{
 const {a,sources}=scene(),event=a.explosion(2,0,0,-12000);
 assert.ok(event.far);assert.equal(event.delay,1);
 assert.equal(sources.length,1);assert.equal(sources[0].at,1);assert.ok(sources[0].end<3);
 assert.equal(a.stats().dips,0);assert.equal(a.explosion(0,0,0,-12000),false);
 assert.equal(a.explosion(2,0,0,-24000),false);assert.equal(sources.length,1);
 assert.equal(a.explosion(2,0,0,-9000),false,'no jump in gain at the hearing radius');
});
test('the largest failure has a delayed aftershock even with an empty bank',()=>{
 const rupture=tier=>{
  const {a,sources}=scene();a.explosion(tier,0,0,-100,null,'reactor');
  return Math.max(...sources.map(s=>s.end));
 };
 assert.ok(rupture(3)>rupture(2)+.5);
});

test('arrival and exit recordings skip leading silence and share their cue with the moving edge',()=>{
 for(const style of ['hyper','jump','warp','conduit','rift','rocket']){
  const {a,sources,modulators,context}=scene(),take=buffer(1,96000,48000);
  take.getChannelData(0).fill(.5,57600,60000); // crest at 1.225 seconds
  a.useSamples({['arrive-'+style]:take,['exit-'+style]:take});
  for(const exit of [false,true]){
   context.currentTime+=2;assert.ok(a.arrival(style,0,0,-100,700,exit));
   const s=sources.at(-1),m=modulators.at(-1);
   assert.equal(s.at,context.currentTime);assert.ok(s.offset>.65&&s.offset<1.23);
   assert.equal(s.at,m.at);assert.ok(s.end-s.at<1.15&&m.end<=s.end);
   const f=m.frequency.events;assert.equal(f[0][0]<f.at(-1)[0],exit);
   assert.equal(m.output.output,s.output.gain,'the sweep modulates the take instead of emitting a tone');
  }
  assert.ok(sources[1].offset<sources[0].offset,'departure has a longer intake');
  assert.equal(sources.length,2);
 }
});

test('all eight ancient strikes retain a pressure front and audible phone harmonics in one voice',()=>{
 const {a,sources,context}=scene(),roots=new Set();
 for(let w=0;w<8;w++){
  context.currentTime+=3;
  assert.ok(a.ancient(w,w,'release',0,0,-100));
  const b=sources.at(-1).buffer,d=b.getChannelData(0);
  assert.equal(sources.length,w+1);assert.equal(a.stats().voices,1);
  assert.ok(d.every(Number.isFinite)&&d[0]===0&&d.at(-1)===0);
  // The first half-second resolves two-hertz bins well below a phone's cutoff.
  const n=b.sampleRate/2;let power=0,bass=0,mids=0,strongest=0;
  for(let i=0;i<n;i++)power+=d[i]**2;
  let root;
  for(let f=32;f<=1000;f+=2){
   if(f>80&&f<180)continue;
   const c=2*Math.cos(2*Math.PI*f/b.sampleRate);let x=0,y=0;
   for(let i=0;i<n;i++){const v=d[i]+c*x-y;y=x;x=v;}
   const energy=2*(x*x+y*y-c*x*y)/n;
   if(f<100){bass+=energy;if(energy>strongest){strongest=energy;root=f;}}
   else mids+=energy;
  }
  roots.add(root);
  assert.ok(bass/power>.13&&mids/power>.18,JSON.stringify({w,bass,mids,power}));
 }
 assert.equal(roots.size,8);
 const memory=a.stats().preparedBytes;
 context.currentTime+=3;
 assert.ok(a.ancient(7,7,'release',0,0,-100));assert.equal(sources.at(-1).buffer,sources[7].buffer);
 assert.equal(a.stats().preparedBytes,memory);assert.ok(memory<1024*1024);
});

test('charge follows its ship and fades on cancellation or a distant release',()=>{
 const {a,sources,context}=scene(8000);
 assert.ok(a.ancient(0,2,'charge',0,0,-500,1.7));
 assert.equal(a.ancient(0,2,'charge',0,0,-500,1.7),false);
 const d=sources[0].buffer.getChannelData(0);
 assert.ok(d.every(Number.isFinite)&&d.subarray(-300).every(x=>x===0));
 assert.ok(Math.abs(sources[0].playbackRate.events[0][0]-2/1.7)<1e-6);
 context.currentTime=.25;
 assert.ok(a.ancient(1,3,'charge',0,0,-500));
 assert.ok(a.ancient(0,2,'cancel'));
 assert.equal(sources[0].end,.3);assert.equal(a.stats().voices,1);
 assert.equal(a.ancient(1,3,'release',1e6,0,0),false);
 assert.equal(a.stats().voices,0);assert.equal(sources.length,2);
 assert.equal(a.ancient(1,3,'cancel'),false);
});

test('mass discharges and branches leave room for battle sounds and respect mute and pause',()=>{
 const {a,context}=scene(8000);
 for(let j=0;j<4;j++){
  context.currentTime=j*.23;
  for(const phase of ['charge','release','chain']){
   for(let i=0;i<16;i++)a.ancient(i+16*j,i%8,phase,0,0,-400);
  }
 }
 assert.ok(a.stats().peak<=5);assert.ok(a.stats().directed>100);
 assert.equal(a.stats().dips,0);
 a.setVolume('sfx',0);assert.equal(a.stats().voices,0);
 assert.equal(a.ancient(0,0,'release',0,0,0),false);
 a.setVolume('sfx',1);a.freeze(true);assert.equal(a.ancient(0,0,'charge',0,0,0),false);
 a.freeze(false);a.setVolume('master',0);
 assert.equal(a.ancient(0,0,'chain',0,0,0),false);
 a.setVolume('master',1);assert.ok(a.ancient(0,0,'charge',0,0,0));
 a.beginBattle([0,1]);assert.equal(a.stats().voices,0);
});

test('a continuous barrage eases off and the next isolated hit regains its attack',()=>{
 const {a,context}=scene();
 function hit(after){
  context.currentTime+=after;
  assert.ok(a.impact('shield-crackle',0,0,-100,240));
  return [...a._debug.EM.values()].at(-1).gain;
 }
 const first=hit(0);
 for(let i=0;i<12;i++)hit(.06);
 assert.ok(hit(.06)<first*.72);
 assert.ok(hit(1.8)>first*.83);
});

test('a crowded arrival leaves space between impacts and fragments',()=>{
 const {a,context}=scene();
 let accepted=0;
 for(let i=0;i<60;i++){
  context.currentTime=i/60;
  if(a.impact('hull',(i%5-2)*100,0,-90,260))accepted++;
 }
 assert.ok(accepted>5&&accepted<=28,'light contacts per second '+accepted);
 context.currentTime+=1;
 assert.ok(a.impact('sparks',0,0,-20,50));
 context.currentTime+=.16;
 assert.equal(a.impact('debris',0,0,-20,50),false);
 assert.ok(a.impact('heavy',0,0,-20,180));
 context.currentTime+=.24;
 assert.ok(a.impact('debris',0,0,-20,50));
});

test('the deflector releases promptly and loose debris does not rattle through the next strike',()=>{
 const s=scene();
 assert.ok(material(contact(s,'debris',600)).late<.08);
 assert.ok(material(contact(s,'shield-ring',600)).late<.20);
});
