// Exercise the same mono buffers queued on mobile, including fleets whose
// only available recording is the shared exhaust.
const test=require('node:test'),assert=require('node:assert/strict');
const Audio=require('../../armada-audio-new.js');
function setup(sampleRate){
 const createBuffer=(numberOfChannels,length,rate)=>{
  const data=new Float32Array(length);
  return {numberOfChannels,length,sampleRate:rate,duration:length/rate,getChannelData:()=>data};
 };
 const node=()=>({connect(){},start(){},stop(){},gain:{},frequency:{},Q:{},playbackRate:{}});
 const ctx={sampleRate,currentTime:0,createBuffer,createGain:node,createBiquadFilter:node,createBufferSource:node};
 const a=Audio.create({context:ctx,quality:'Low',output:'phone'});
 a.unlock();a.setListener(0,0,0,0,0,-1);
 return {a,ctx};
}
function bandPower(b,at,lo,hi){
 const d=b.getChannelData(0),n=Math.round(.08*b.sampleRate),start=Math.round(at*b.sampleRate);
 let total=0;
 for(let k=Math.ceil(lo*.08);k<=hi*.08;k++){
  const c=2*Math.cos(2*Math.PI*k/n);let u=0,v=0;
  for(let i=start;i<start+n;i++){const y=d[i]+c*u-v;v=u;u=y;}
  total+=u*u+v*v-c*u*v;
 }
 return total;
}
test('all 28 fleets retain their own cached motor over a shared exhaust recording',()=>{
 const {a,ctx}=setup(16000),buffers=new Set();
 a.useSamples({'combat-thruster':ctx.createBuffer(1,32000,16000)});
 for(let fleet=0;fleet<28;fleet++){
  const ship={fleet,id:fleet,cls:'f',len:14,x:0,y:0,z:-30,throttle:1};
  a.ships([ship]);a.update(1/30);ctx.currentTime+=1/30;
  const b=a._debug.EM.get('n'+fleet).buf;
  assert.equal(b.numberOfChannels,1);assert.ok(b.getChannelData(0).every(Number.isFinite));
  assert.ok(!buffers.has(b),'shared recording hid the drive for fleet '+fleet);buffers.add(b);
  a.ships([ship]);assert.equal(a._debug.EM.get('n'+fleet).buf,b);
 }
});
test('the fighter howl falls through the crossing and the turbine has a separate blade band',t=>{
 let seed=137;
 for(const rate of [8000,48000]){
  const {a,ctx}=setup(rate);
  const random=t.mock.method(Math,'random',()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;});
  const pass=fleet=>{
   ctx.currentTime+=1;
   a.flyby(-170,0,-18,500,0,0,fleet,14,.34,{layer:true,ship:fleet});
   const e=[...a._debug.EM.values()].at(-1),b=e.buf;
   assert.ok(e.noDoppler);assert.equal(b.numberOfChannels,1);
   assert.ok(b.getChannelData(0).every(x=>Math.abs(x)<.88));return b;
  };
  const howl=pass(5),turbine=pass(6);
  random.mock.restore();
  const high=(b,t)=>bandPower(b,t,880,1190),low=(b,t)=>bandPower(b,t,490,730);
  assert.ok(high(howl,.15)>low(howl,.15));
  assert.ok(high(howl,.52)<low(howl,.52));
  assert.ok(bandPower(turbine,.15,350,650)>high(turbine,.15));
  assert.ok(bandPower(turbine,.15,1390,2030)>high(turbine,.15));
 }
});
