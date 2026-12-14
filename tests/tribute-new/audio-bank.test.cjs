const test=require('node:test'),assert=require('node:assert/strict');
const Audio=require('../../armada-audio-new.js');
const manifest=require('../../audio/manifest.json');
const MiB=1024*1024;
const recording=(bytes,channels=1)=>({length:bytes/(4*channels),numberOfChannels:channels});

function setup(t,man,decode,sampleBudgetBytes){
 const asked=[],previous=global.fetch;
 let decoding=0,peak=0;
 t.after(()=>{global.fetch=previous;});
 global.fetch=async url=>{
  if(url.includes('manifest.json'))return {ok:true,json:async()=>man};
  const file=url.split('/').pop();asked.push(file);
  return {ok:true,arrayBuffer:async()=>({file,byteLength:128})};
 };
 const context={currentTime:0,sampleRate:48000,async decodeAudioData({file}){
  peak=Math.max(peak,++decoding);
  try{return await decode(file);}finally{decoding--;}
 }};
 const a=Audio.create({context,sampleBudgetBytes});
 a.unlock();
 return {a,asked,peak:()=>peak};
}

test('the live manifest streams first takes before variations and swaps fleet recordings without touching shared sounds',async t=>{
 const {roles,groups,loops}=manifest;
 // Use the actual loop points and a fixed one-second stand-in for one-shots.
 const {a,asked,peak}=setup(t,manifest,file=>{
  const frames=Math.ceil(48000*(loops[file]?loops[file][1]+.25:1));
  return {length:frames,numberOfChannels:file.startsWith('ambience-')?2:1};
 });
 const expected=(fleets,later=false)=>[...new Set([...groups.core,...groups.soon,...fleets.flatMap(f=>groups.fleet[f]),
  ...(later?groups.later:[])])].filter(r=>!/^(score-|music$|stinger$)/.test(r)).sort();
 await a.prepare([5,6]); // The battle can begin before the manifest arrives.
 await a.loadSamples('audio/manifest.json?v=1');
 const first=expected([5,6]);
 assert.deepEqual(a.useSamples().sort(),first);
 assert.deepEqual(asked.slice(0,first.length).sort(),first.map(r=>roles[r][0]).sort());
 assert.ok(peak()>0&&peak()<=4);
 assert.ok(asked.filter(f=>roles['shot-5'].includes(f)).length>=3);
 assert.ok(asked.filter(f=>roles['hit-light'].includes(f)).length>=3);
 assert.equal(asked.filter(f=>roles['eng-f-5'].includes(f)).length,1);
 assert.equal(asked.filter(f=>roles['combat-thruster'].includes(f)).length,2);
 assert.equal(new Set(asked).size,asked.length);
 a.setIntensity(.5);a.update(.1);
 for(const pair of [[5,6],[6,12],[12,17],[0,1],[5,6]]){
  await a.prepare(pair);
  assert.deepEqual(a.useSamples().sort(),expected(pair,true));
  assert.ok(a.stats().decodedBytes<=64*MiB);
  const count=asked.length;await a.prepare(pair);
  assert.equal(asked.length,count,'the same active fleets need no additional requests');
 }
 assert.equal(asked.filter(f=>f===roles.ambience[0]).length,1);
 assert.equal(asked.filter(f=>f===roles['eng-f-5'][0]).length,2,'an evicted drive can return');
 assert.ok(!asked.some(f=>/^(score-|music|stinger)/.test(f)));
});

test('a late cockpit loop displaces spare takes under pressure, and leaving fleets free space for them again',async t=>{
 const roles={'combat-pulse':['p1','p2','p3','p4'],'eng-c-1':['drive'],'cockpit-c':['cabin']};
 const groups={core:['combat-pulse'],fleet:{1:['eng-c-1']},later:['cockpit-c']};
 const {a,asked}=setup(t,{roles,groups},file=>recording(file==='cabin'?2*MiB:MiB,file==='cabin'?2:1),4*MiB);
 await a.loadSamples('audio/manifest.json');
 assert.equal(a.stats().decodedBytes,4*MiB);
 await a.prepare([1]);a.setIntensity(1);a.update(.1);await a.prepare([1]);
 assert.deepEqual(a.useSamples().sort(),Object.keys(roles).sort());
 assert.equal(a.stats().decodedBytes,4*MiB);
 const count=asked.length;await a.prepare([1]);assert.equal(asked.length,count);
 await a.prepare([]);
 assert.deepEqual(a.useSamples().sort(),['cockpit-c','combat-pulse']);
 assert.equal(a.stats().decodedBytes,4*MiB);
 assert.equal(asked.at(-1),'p2');
});

test('a slow decode from a departed fleet cannot take the place of a replacement, even when its first file fails',async t=>{
 let notify,release;
 const started=new Promise(resolve=>{notify=resolve;}),blocked=new Promise(resolve=>{release=resolve;});
 const roles={'eng-f-1':['old','old-alt'],'eng-f-2':['broken','replacement']};
 const groups={core:[],fleet:{1:['eng-f-1'],2:['eng-f-2']}};
 const {a,asked}=setup(t,{roles,groups},async file=>{
  if(file==='old'){notify();await blocked;}
  if(file==='broken')throw Error('bad file');
  return recording(3*MiB);
 },4*MiB);
 await a.loadSamples('audio/manifest.json');
 const old=a.prepare([1]);await started;
 const next=a.prepare([2]);release();await Promise.all([old,next]);
 assert.deepEqual(a.useSamples(),['eng-f-2']);
 assert.deepEqual(asked,['old','broken','replacement']);
 assert.equal(a.stats().decodedBytes,3*MiB);
});
