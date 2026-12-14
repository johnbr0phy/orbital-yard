const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const script=fs.readFileSync(require.resolve('../../assets/tribute/score.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function setup(storage,random=Math.random){
  const sources=[],requests=[],gains=[];
  const node=()=>({connect(n){this.output=n;},disconnect(){this.output=null;}});
  const ctx={state:'running',currentTime:0,
    createGain(){
      const g={...node(),gain:{value:1,events:[],
        setValueAtTime(v,t){this.value=v;this.events.push(['set',v,t]);},
        setTargetAtTime(v,t,s){this.value=v;this.events.push(['aim',v,t,s]);},
        linearRampToValueAtTime(v,t){this.events.push(['ramp',v,t]);},
        cancelScheduledValues(t){this.events.push(['cancel',t]);}
      }};
      gains.push(g);return g;
    },
    createBufferSource(){
      const s={...node(),start(t,offset,length){
        Object.assign(this,{startAt:t,offset,end:t+length});
        sources.push(this);
      },stop(t){this.end=t;}};
      return s;
    },
    decodeAudioData:async()=>({duration:30})
  };
  const window={AbortController,fetch:async(path,{signal})=>{
    requests.push({path,signal});
    return {ok:true,arrayBuffer:async()=>new ArrayBuffer(2)};
  }};
  const math=Object.create(Math);math.random=random;
  vm.runInNewContext(script,{window,Math:math});
  const destination=node();
  const score=window.ArmadaScore.create({context:ctx,destination,storage});
  async function tick(t,state){
    ctx.currentTime=t;
    for(const s of sources)if(!s.done&&s.end<=t){s.done=true;s.onended();}
    score.update(state);
    await settle();
    return score.stats();
  }
  return {ctx,score,tick,requests,sources,gains,destination,window};
}

test('no game or audio work before begin and an audible frame',async()=>{
  const {score,ctx,requests,tick,gains}=setup();
  await tick(0);score.begin([5,6]);
  assert.equal(requests.length,0);
  await tick(1,{paused:true});await tick(2,{master:0});await tick(3,{level:0});
  ctx.state='interrupted';await tick(4);
  assert.equal(gains.length,0);assert.equal(requests.length,0);
  ctx.state='running';
  const first=await tick(5,{master:.2,level:.5});
  assert.equal(first.playing,true);assert.equal(first.gain,.35);
  assert.match(requests[0].path,/^assets\/tribute\/music\/(meridian|signal|eclipse)\.mp3$/);
  assert.equal(requests.length,1);
  const unsupported=require('../../assets/tribute/score.js').create();
  unsupported.begin([]);unsupported.update();unsupported.duck(.3,1);
  assert.equal(unsupported.stats().playing,false);
});

test('same fleets draw every opening before reuse across rematches and reloads',async()=>{
  const storage={getItem(k){return this[k];},setItem(k,v){this[k]=v;}};
  const openings=[];
  for(let i=0;i<6;i++){
    const {score,tick}=setup(storage);
    for(let j=0;j<4;j++){
      score.begin([5,6]);
      const {cue}=await tick(j*80);
      assert.notEqual(cue,openings.at(-1));
      openings.push(cue);
    }
  }
  for(let i=0;i<openings.length;i+=3)assert.equal(new Set(openings.slice(i,i+3)).size,3);
});

test('phrases, overlap and contrast during a sustained engagement, then one coda',async()=>{
  const {score,tick,requests,sources}=setup(null,()=>.47);
  score.begin([5,6]);
  const first=await tick(0);
  const peaks=[],phases=[],breaks=[];
  let last=first;
  for(let i=1;i<800;i++){
    const t=i*.25,state=await tick(t,{combat:1});
    if(t<10)assert.equal(state.cue,first.cue);
    if(state.tracks>last.tracks){
      assert.notEqual(state.cue,last.cue);
      const gap=sources.at(-1).startAt-sources.at(-2).end;
      if(gap>0)breaks.push(gap);
      else assert.ok(gap<0,'fades overlap');
      if(state.phase==='peak')peaks.push(state.cue);
      phases.push(state.phase);
    }
    assert.ok(sources.filter(s=>s.end>t).length<=2);
    last=state;
  }
  assert.ok(phases.includes('pursuit'));
  assert.ok(breaks.length>0&&breaks.every(n=>n>=4&&n<=9.25),'leave room for effects alone');
  assert.deepEqual(new Set(peaks.slice(0,4)),new Set(['assault','stand','peak','battle']));
  for(let i=200;i<205;i++)await tick(i,{ended:'defeat'});
  assert.equal(score.stats().cue,'defeat');
  assert.equal(requests.at(-1).path,'audio/score-defeat-1.mp3');
  const n=requests.length;
  await tick(260,{ended:'defeat'});await tick(310,{ended:'defeat'});
  assert.equal(requests.length,n);assert.equal(score.stats().playing,false);
});

test('mute and pause keep the playhead, with independent ducking and mix controls',async()=>{
  const {score,tick,sources,gains,requests,destination}=setup();
  score.begin([11,7]);
  await tick(0);
  const [volume,dip]=gains;
  assert.equal(dip.output,destination);assert.equal(volume.output,dip);
  score.duck(.4,.2);
  assert.deepEqual(dip.gain.events.slice(-2),[['aim',.4,0,.018],['aim',1,.2,.28]]);
  let state=await tick(6,{level:0});
  assert.equal(state.playing,false);assert.ok(sources[0].end<6.1);
  state=await tick(24,{cockpit:true});
  assert.ok(state.gain<.35);assert.equal(sources[1].offset,6);
  await tick(26,{paused:true});await tick(49);
  assert.equal(sources[2].offset,8);
  await tick(50,{master:0});await tick(55);
  assert.equal(sources[3].offset,9);
  assert.equal(requests.length,1);
  assert.equal(score.stats().tracks,1);
});

test('a pending decode cannot start over a new war, or in a paused war',async()=>{
  const {ctx,score,tick,sources}=setup();
  const finish=[];
  ctx.decodeAudioData=(data,ok)=>{finish.push(ok);};
  score.begin([1,2]);await tick(0);
  score.begin([3,4]);await tick(1);
  assert.equal(finish.length,1,'device runs one decode at a time');
  finish[0]({duration:31});await settle();
  assert.equal(sources.length,0);
  await tick(2,{paused:true});
  finish[1]({duration:20});await settle();
  assert.equal(sources.length,0);
  await tick(3);
  finish[2]({duration:27});await settle();
  assert.equal(sources.length,1);assert.equal(sources[0].buffer.duration,27);
});

test('aborts stale requests, backs off errors and tries a different recording',async()=>{
  const blocked={getItem(){throw Error();},setItem(){throw Error();}};
  const {ctx,score,tick,window,requests,sources}=setup(blocked);
  const good=window.fetch,decode=ctx.decodeAudioData;
  let signal;
  window.fetch=(path,options)=>{signal=options.signal;return new Promise(()=>{});};
  score.begin([4,9]);await tick(0);await tick(16);
  assert.equal(signal.aborted,true);
  window.fetch=async(...args)=>({...await good(...args),ok:false});
  await tick(16.1);assert.equal(requests.length,0);
  await tick(17);
  window.fetch=good;
  ctx.decodeAudioData=async()=>{throw Error('Bad MP3');};
  await tick(19);
  ctx.decodeAudioData=decode;
  const recovered=await tick(22);
  assert.equal(recovered.failures,3);
  assert.equal(sources.length,1);
  assert.equal(new Set(requests.map(r=>r.path)).size,3);
});

test('a quiet approach, a chase and a sudden engagement part at musical boundaries',async()=>{
  for(const [combat,phase] of [[0,'rest'],[.43,'pursuit'],[1,'peak']]){
    const {tick,score,sources}=setup(null,()=>.999);
    score.begin([6,5]);
    assert.equal((await tick(0)).cue,'meridian');
    const boundary=combat===1?.15+8*4*60/88:30-3.5;
    await tick(boundary-2,{combat});
    assert.equal(sources.length,1,'prepared successor stays silent until the downbeat');
    const result=await tick(boundary+.001,{combat});
    assert.equal(result.phase,phase);
    const fade=sources[0].output.gain.events.slice(-3);
    assert.equal(fade[0][0],'cancel');
    assert.deepEqual(fade[1],['set',1,sources[1].startAt]);
    assert.deepEqual(fade[2],['ramp',0,sources[0].end]);
  }
});

test('a missing defeat cue never triggers victory',async()=>{
  const {tick,score,requests,window}=setup();
  const good=window.fetch;
  window.fetch=async(...args)=>({...await good(...args),ok:!args[0].includes('defeat')});
  score.begin([9,4]);await tick(0);await tick(10,{ended:'defeat'});
  const result=await tick(11,{ended:'defeat'});
  assert.equal(result.phase,'ending');assert.equal(result.cue,'ash');
  assert.ok(requests.every(r=>!r.path.includes('victory')));
});

test('a stalled device decoder expires and cannot replace its successor',async()=>{
  const {tick,score,ctx,sources}=setup();
  let finish;
  const decode=ctx.decodeAudioData;
  ctx.decodeAudioData=()=>new Promise(resolve=>{finish=resolve;});
  score.begin([4,8]);await tick(0);await tick(16);
  ctx.decodeAudioData=decode;
  assert.equal((await tick(17)).playing,true);
  finish({duration:31});await settle();
  assert.equal(sources.length,1);assert.equal(sources[0].buffer.duration,30);
});
