const test=require('node:test'),assert=require('node:assert/strict');
const Audio=require('../../armada-audio-new.js');

function scene(quality='Low'){
 const param=()=>({events:[],setValueAtTime(v,t){this.events.push(['set',v,t]);},
  setTargetAtTime(v,t,c){this.events.push(['aim',v,t,c]);},
  cancelScheduledValues(t){this.events.push(['cancel',null,t]);}});
 const node=()=>({gain:param(),frequency:param(),playbackRate:param(),Q:param(),
  connect(n){this.out=n;},disconnect(){},start(at,offset){this.at=at;this.offset=offset;},stop(end){this.end=end;}});
 const sources=[],context={sampleRate:48000,currentTime:0,createGain:node,createBiquadFilter:node,
  createBuffer(numberOfChannels,length,sampleRate){
   const d=new Float32Array(length);
   return {numberOfChannels,length,sampleRate,duration:length/sampleRate,getChannelData:()=>d};
  },
  createBufferSource(){const s=node();sources.push(s);return s;}};
 const a=Audio.create({context,quality,output:'phone'});
 a.unlock();a.setListener(0,0,0,0,0,-1);
 const frame=(ships=[],dt=1/30)=>{a.ships(ships);a.update(dt);context.currentTime+=dt;};
 const graph=a._debug.graph();
 return {a,context,sources,frame,graph,breaths:()=>graph.breath.gain.events.filter(([op,v])=>op==='aim'&&v<.04)};
}
const ship=(id,z,capital=false)=>({id,fleet:5,x:capital?450:6,y:0,z,len:capital?1000:14,
 cls:capital?'c':'f',throttle:1,fx:1,fy:0,fz:0,vx:0,vy:0,vz:0});

test('a filmed capital wins the single phone rumble slot and a cut releases its priority',()=>{
 const {a,frame}=scene(),ships=[ship(1,-110,true),ship(0,-300,true)];
 a.setSubject(0);
 for(let i=0;i<60;i++)frame(ships);
 const motor=id=>a._debug.EM.get('n'+id);
 assert.ok(motor(0).voice);assert.equal(motor(1).voice,null);
 assert.ok(motor(0).focusGain>1.3);
 a.setSubject(1);frame(ships);
 assert.ok(motor(1).voice);assert.equal(motor(0).voice,null);
 a.setSubject(null);frame(ships);
 assert.equal(motor(1).focusGain,1);
 assert.equal(a.stats().engines,1);
});

test('a crossing gets a brief opening in the volley and its own motor survives the escort fade',()=>{
 const {a,context,frame,graph}=scene();
 const crowd=[ship(1,-32),ship(2,-32),ship(3,-32),ship(4,-32)];
 a.setSubject(1);
 for(let i=0;i<32;i++)frame(crowd);
 const motor=id=>a._debug.EM.get('n'+id);
 assert.ok(motor(1).cur>2*motor(2).cur);
 assert.ok(a.flyby(-320,0,-16,400,0,0,6,14,.8,{layer:true,ship:2}));
 const start=context.currentTime;frame(crowd);
 assert.equal(a.stats().engines,4,'an early prediction costs no voice');
 context.currentTime=start+.8-.34;frame(crowd);
 context.currentTime=start+.8;frame(crowd);
 assert.ok(motor(2).cur>2*motor(1).cur);
 assert.ok(graph.wAuto.gain.events.at(-1)[1]<.55);
 context.currentTime+=.6;frame(crowd);
 assert.equal(graph.wAuto.gain.events.at(-1)[1],1);
 assert.ok(motor(1).cur>2*motor(2).cur);
});

test('one giant arrival per formation rolls through the phone band after the gap',()=>{
 const {a,context,sources,graph,breaths}=scene();
 const enter=()=>a.arrival('hyper',0,0,-160,2100,false);
 assert.ok(enter());assert.equal(sources.length,2);assert.equal(a.stats().voices,1);
 const swell=sources[1],b=swell.buffer,data=b.getChannelData(0);
 assert.ok(swell.at>.31&&swell.at<.4);
 assert.ok(data[0]===0&&data.at(-1)===0);
 assert.ok(data.every(Number.isFinite));assert.ok(b.duration>1.5);
 let low=0,mid=0,phone=0,total=0;
 for(const x of data){
  low+=(1-Math.exp(-2*Math.PI*180/b.sampleRate))*(x-low);
  mid+=(1-Math.exp(-2*Math.PI*850/b.sampleRate))*(x-mid);
  total+=x*x;phone+=(mid-low)**2;
 }
 assert.ok(phone/total>.21,'pressure power between 180 and 850 Hz '+phone/total);
 assert.ok(a.stats().preparedBytes<=120000);
 assert.equal(breaths().length,1);
 const recovery=graph.breath.gain.events.at(-1);
 assert.equal(recovery[1],1);assert.ok(recovery[2]<swell.at);
 assert.equal(graph.B.ui.out,graph.pre);
 assert.ok(enter());assert.equal(sources.length,3);
 context.currentTime+=6;a.update(.03);assert.ok(enter());
 assert.equal(sources.at(-1).buffer,b);assert.equal(breaths().length,1,'the music has time to recover');
});

test('muting, pausing and starting over cancel the scene cut and prevent stale entrances',()=>{
 const {a,graph,sources,breaths}=scene(),arrive=()=>a.arrival('rift',0,0,-150,4200,false);
 a.setVolume('master',0);assert.equal(arrive(),false);
 assert.equal(a.explosion(3,0,0,-180),false);assert.equal(a.ships([ship(0,-60)]),0);
 a.setVolume('master',.8);a.freeze(true);
 assert.equal(arrive(),false);assert.equal(a.flyby(-90,0,-10,300,0,0,5,12,.3,{layer:true}),false);
 assert.equal(sources.length,0);
 a.freeze(false);assert.ok(arrive());assert.equal(breaths().length,1);
 a.setVolume('sfx',0);
 assert.equal(a.stats().voices,0);assert.equal(arrive(),false);
 assert.equal(graph.breath.gain.events.at(-2)[0],'cancel');
 assert.equal(graph.breath.gain.events.at(-1)[1],1);
 a.setVolume('sfx',.8);a.beginBattle([]);
 assert.ok(arrive());assert.equal(breaths().length,2);
 a.freeze(true);assert.equal(graph.breath.gain.events.at(-1)[1],1);
});

test('close breakups get room between failures while distant events and cockpit views keep playing',()=>{
 const {a,context,breaths}=scene();
 assert.ok(a.explosion(2,0,0,-3000,null,'reactor'));assert.equal(breaths().length,0);
 context.currentTime+=14;a.cockpit({fleet:5,cls:'f',throttle:.55});
 assert.ok(a.explosion(2,0,0,-200,null,'reactor'));assert.equal(breaths().length,0);
 context.currentTime+=14;a.cockpit(null);
 assert.ok(a.explosion(2,0,0,-200,null,'reactor'));assert.equal(breaths().length,1);
});

test('a slow rendering frame enters the pass in progress at the predicted position',()=>{
 const {a,context,frame}=scene();
 assert.ok(a.flyby(-320,0,-16,400,0,0,6,14,.8,{layer:true,ship:2}));
 frame();
 context.currentTime=.55;frame();
 const pass=[...a._debug.EM.values()].find(e=>e.ship===2);
 assert.ok(pass.voice);
 assert.ok(Math.abs(pass.voice.src.offset-.09)<.001);
 assert.ok(Math.abs(pass.voice.src.at+.34-pass.voice.src.offset-.8)<.001);
 a.setVolume('engines',0);frame();
 assert.equal(a.stats().engines,0);
});

test('a pair of arriving escorts cannot consume the flagship entrance',()=>{
 const {a,sources,breaths}=scene();
 const enter=size=>a.arrival('jump',0,0,-100,size,false);
 assert.ok(enter(14));assert.ok(enter(20));assert.ok(enter(2000));
 assert.equal(breaths().length,1);
 assert.ok(sources.at(-1).buffer.duration>1.6);
 for(let i=0;i<40;i++)enter(2000);
 assert.equal(sources.length,4);
});

test('the native portrait camera hands the filmed hull to the actual mixer and clears it in free space',()=>{
 const {loadBattle}=require('./headless-battle.cjs');
 const b=loadBattle({modules:true,width:390,height:844,coarse:true});
 b.start(5,6,77,50);
 const {a}=scene(),ids=[];
 const set=a.setSubject;a.setSubject=id=>{ids.push(id);set(id);};
 b.context.mixer=a;
 const id=b.run(`(()=>{
  bc.audio=mixer;battleTime=warT0+4;
  for(const s of ships)s.arr=true;
  updateWatchCamera(battleTime,1/30);
  const s=ships.reduce((a,b)=>a.slen>b.slen?a:b);
  cinemaStart(actionCamera,{kind:'arrival',subject:s.id,partner:null},ships,battleTime);
  updateWatchCamera(battleTime,1/30);updateAudio(battleTime,1/30);
  watchMode='free';sel=null;updateAudio(battleTime,1/30);
  return s.id;
 })()`);
 assert.equal(ids[0],id);assert.ok(ids.length===2&&ids[1]==null);
});
