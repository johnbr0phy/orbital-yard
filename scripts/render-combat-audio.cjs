#!/usr/bin/env node
// A native OfflineAudioContext capture. This is not browser automation.
// npm install --prefix /tmp/audio-render --no-save node-web-audio-api@2.3.0
// node scripts/render-combat-audio.cjs --renderer /tmp/audio-render/node_modules/node-web-audio-api --out /tmp/combat.wav
// --source /path/to/earlier-audio.cjs makes a reproducible before/after comparison.
const fs=require('node:fs'),path=require('node:path');
const args=process.argv.slice(2),arg=(key,otherwise)=>{const i=args.indexOf(key);return i>=0?args[i+1]:otherwise;};
const root=path.resolve(__dirname,'..'),renderer=arg('--renderer','node-web-audio-api'),source=path.resolve(arg('--source',path.join(root,'armada-audio-new.js')));
const out=path.resolve(arg('--out','/tmp/combat-audio.wav')),seconds=32,rate=32000,dt=1/25;
const {OfflineAudioContext}=require(renderer),Audio=require(source);
let seed=73013;Math.random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
function wav(buffer){
 const n=buffer.length,ch=buffer.numberOfChannels,b=Buffer.alloc(44+n*ch*4);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(3,20);b.writeUInt16LE(ch,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*ch*4,28);b.writeUInt16LE(ch*4,32);b.writeUInt16LE(32,34);b.write('data',36);b.writeUInt32LE(n*ch*4,40);
 const data=Array.from({length:ch},(_,c)=>buffer.getChannelData(c));
 for(let i=0;i<n;i++)for(let c=0;c<ch;c++)b.writeFloatLE(data[c][i],44+(i*ch+c)*4);
 return b;
}
(async()=>{
 const context=new OfflineAudioContext(2,Math.round(rate*seconds),rate);
 // The harness owns the offline render clock. Runtime unlock must not resume it.
 const facade=new Proxy(context,{get(target,key){if(key==='resume'||key==='suspend')return()=>Promise.resolve();const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});
 const tribute=!args.includes('--source');
 const a=Audio.create({tribute,context:facade,quality:'High',hrtf:false,limiter:false,farHall:true});
 a.unlock();a.setVolume('music',0);a.setListener(0,0,0,0,0,-1);
 const previousFetch=global.fetch;
 global.fetch=async file=>{const p=path.resolve(root,file),b=await fs.promises.readFile(p);return{ok:true,json:async()=>JSON.parse(b),arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};};
 if(tribute)require('../audio/tribute-new.js');
 await a.loadSamples(tribute?globalThis.TributeSounds:'audio/manifest.json');await a.prepare([5,6]);
 // Optional hardware streams are warmed before rendering. No network is involved.
 for(const k of ['hull','heavy','shield-ring','debris','sparks'])a.impact(k,0,0,-50000,25);
 a.flyby(0,0,-50000,0,0,0,5,12,.2,{layer:true});
 await new Promise(resolve=>setImmediate(resolve));global.fetch=previousFetch;
 const log=[],ship=(id,x,z,throttle,cls='f')=>({id,x,y:0,z,vx:0,vy:0,vz:0,fx:1,fy:0,fz:0,len:cls==='c'?700:14,fleet:id%2?5:6,cls,speed:.9,throttle,boost:throttle>.9?.35:0,braking:0});
 let shot=0;
 function step(t){
  let ships=[];
  if(t<4.5)ships=[ship(1,0,-38,t<.75?0:t<2.3?1:0)];
  if(t>=7&&t<10.8){const s=ship(3,(t-8.7)*430,-24,t<8.5?1:.28);s.vx=430;ships=[s];if(t>=7.9&&t<7.9+dt)a.flyby(s.x,0,s.z,430,0,0,5,14,.8,{layer:true,ship:3});}
  if(t>=12&&t<20)ships=Array.from({length:15},(_,i)=>ship(i+10,Math.sin(t*.7+i)*180,-70-i*44,.2+.7*(.5+.5*Math.sin(t*2+i)),i>11?'c':'f'));
  a.ships(ships);a.beams([]);a.damage([]);a.cockpit(null);
  if(t>=4.8&&t<6.8&&Math.floor((t-4.8)/.4)>Math.floor((t-dt-4.8)/.4)){
   const style=['laser','pulse','kinetic','plasma','rail'][shot++%5];a.shot(style,-20+shot*8,0,-45,5,14,1,{category:style,ship:1,barrel:shot});
  }
  if(t>=12&&t<19.6){
   const i=Math.round(t/dt),style=['laser','pulse','kinetic','plasma'][i%4],far=i%3===0;
   a.shot(style,Math.sin(i*2.7)*(far?900:80),0,far?-1600:-50-i%7*20,i%2?5:6,i%9===0?600:14,1,{category:style,ship:i%10,barrel:i%2});
   if(i%3===0)a.impact(i%9===0?'heavy':'hull',Math.sin(i)*60,0,-70,20);
   if(i%23===0)a.ordnance('shell',250,0,-850,5,700,true);
   if(i%41===0)a.explosion(0,Math.sin(i)*120,0,-100);
  }
  if(t>=16.2&&t<16.2+dt)a.explosion(2,80,0,-420,'metal','magazine');
  if(t>=23&&t<23+dt)a.explosion(2,-140,0,-520,'metal','reactor');
  if(t>=26.5&&t<26.5+dt)a.explosion(2,140,0,-580,null,'crystal');
  a.setDistant(t>=12&&t<19.6?.4:0);a.update(dt);
  if(Math.round(t/dt)%8===0)log.push({t:+t.toFixed(3),...a.stats()});
 }
 step(0);
 const pause=at=>context.suspend(at).catch(error=>{throw new Error('Offline suspension at '+at+' while clock is '+context.currentTime,{cause:error});});
 const frames=Math.round(seconds/dt);
 const pauses=[];
 // Give the native command queue time to register the next batch before rendering.
 // A single 800-call burst can overrun its queue even though all times are distinct.
 for(let frame=1;frame<frames;frame++){pauses.push(pause(frame*dt));if(frame%24===0)await new Promise(resolve=>setImmediate(resolve));}
 await new Promise(resolve=>setImmediate(resolve));
 const rendering=context.startRendering();
 for(let frame=1;frame<frames;frame++){
  await pauses[frame-1];step(frame*dt);context.resume().catch(()=>{});
 }
 const buffer=await rendering;fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,wav(buffer));
 const rms=(start,end)=>{let ss=0,n=0;for(let c=0;c<2;c++){const d=buffer.getChannelData(c);for(let i=Math.round(start*rate);i<Math.round(end*rate);i++){ss+=d[i]*d[i];n++;}}return +(10*Math.log10(ss/n+1e-16)).toFixed(2);};
 const summary={source,seconds,sampleRate:rate,renderer:'node-web-audio-api native OfflineAudioContext, fallback output limiter',segments:{idle:rms(.2,.65),burn:rms(1.6,2.2),coast:rms(3.6,4.2),pass:rms(8.45,8.95),dense:rms(12,19.5),gap:rms(21.5,22.5),end:rms(31,32)},peakVoices:Math.max(...log.map(s=>s.voices)),peakWeapons:Math.max(...log.map(s=>s.weapons)),peakEngines:Math.max(...log.map(s=>s.engines)),stats:a.stats(),log};
 fs.writeFileSync(out.replace(/\.wav$/,'.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify({...summary,log:undefined},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
