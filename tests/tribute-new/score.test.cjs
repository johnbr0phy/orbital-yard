const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const script=fs.readFileSync(require.resolve('../../assets/tribute/score.js'),'utf8');
const starts=['mars','titan','fury','dreams','omega','juggernaut'];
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
    decodeAudioData:async()=>({duration:64.2})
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
  assert.equal(first.playing,true);assert.ok(first.gain>.19&&first.gain<.21);
  assert.ok(starts.includes(first.cue));
  assert.equal(requests[0].path,'assets/tribute/music/'+first.cue+'.mp3');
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
  for(let i=0;i<openings.length;i+=6)assert.deepEqual(new Set(openings.slice(i,i+6)),new Set(starts));
});

test('long performances do not overlap tempos, even under sustained fire',async()=>{
  const {score,tick,sources}=setup(null,()=>.47);
  score.begin([5,6]);
  const first=await tick(0);
  const peaks=[],phases=[],gaps=[];
  let last=first;
  for(let i=1;i<2400;i++){
    const t=i*.25,state=await tick(t,{combat:1});
    if(t<60)assert.equal(state.cue,first.cue);
    if(state.tracks>last.tracks){
      assert.notEqual(state.title,last.title);
      const previous=sources.at(-2),current=sources.at(-1);
      assert.ok(Math.abs(previous.end-previous.startAt-60)<.001);
      gaps.push(current.startAt-previous.end);
      if(state.phase==='peak')peaks.push(state.cue);
      phases.push(state.phase);
    }
    assert.ok(sources.filter(s=>s.end>t).length<=1);
    if(state.playing)last=state;
  }
  assert.ok(phases.includes('pursuit'));
  assert.ok(gaps.every(g=>g>=.44&&g<=8.25)&&gaps.some(g=>g>=4));
  assert.deepEqual(new Set(peaks.slice(0,4)),new Set(['mars-charge','fury-trial','juggernaut-siege','titan-flight']));
});

test('the result uses the same performance and finishes before the card, even while a successor is loading',async()=>{
  for(const result of [true,'victory']){
    const {score,tick,sources,requests}=setup(null,()=>.999);
    score.begin([]);
    const first=await tick(0);
    assert.ok((await tick(55.5,{combat:1})).loading);
    const n=requests.length;
    const state=await tick(55.75,{ended:result});
    assert.equal(state.phase,'ending');assert.equal(state.cue,first.cue);
    assert.equal(state.canSkip,false);
    assert.equal(sources.length,2);
    assert.equal(sources[1].buffer,sources[0].buffer);
    assert.ok(Math.abs(sources[1].offset-60.4)<.001);
    assert.ok(sources[1].end<60.25);
    assert.equal((await tick(60.25,{ended:result})).playing,false);
    await tick(240,{ended:result});assert.equal(requests.length,n);
  }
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
  assert.ok(state.gain<.15);assert.equal(sources[1].offset,6);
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

test('a lull, pursuit and full engagement choose different movements at the next break',async()=>{
  for(const [combat,phase] of [[0,'rest'],[.43,'pursuit'],[1,'peak']]){
    const {tick,score,sources}=setup(null,()=>.999);
    score.begin([6,5]);
    assert.equal((await tick(0)).cue,'mars');
    await tick(52,{combat});
    await tick(59,{combat});
    assert.equal(sources.length,1);
    assert.equal((await tick(60.1,{combat})).playing,false);
    const state=await tick(phase==='rest'?68.1:60.5,{combat});
    assert.equal(state.phase,phase);
    assert.equal(state.playing,true);
    assert.notEqual(state.title,'Mars');
  }
});

test('a defeat fades out and a pause during the release never restores the full piece',async()=>{
  const {tick,score,requests,sources}=setup();
  score.begin([9,4]);await tick(0);await tick(10,{ended:'defeat'});
  await tick(11,{paused:true});await tick(22,{ended:'defeat'});
  assert.equal(requests.length,1);
  assert.equal(sources.at(-1).offset,11);
  assert.ok(sources.at(-1).end<24.7);
  assert.equal((await tick(25,{ended:'defeat'})).playing,false);
});

test('manual skip switches works without restarting the battle or repeating the last unused opening',async()=>{
  const storage={getItem:()=>JSON.stringify({last:'titan',bag:['mars','omega']})};
  const {score,tick,sources,ctx}=setup(storage,()=>.999);
  assert.equal(score.next(),false);
  score.begin([]);
  assert.equal((await tick(0)).cue,'mars');
  await tick(55);await tick(63);
  assert.equal((await tick(68)).cue,'omega');
  assert.ok(score.next());
  assert.equal(score.next(),false);
  await settle();
  assert.notEqual(score.stats().title,'Omega');
  assert.ok(sources[1].end<=68.29);
  assert.equal((await tick(69)).canSkip,true);
  ctx.state='interrupted';
  assert.equal(score.stats().canSkip,false);
  assert.equal(score.next(),false);
  ctx.state='running';
  await tick(71,{level:0});
  assert.equal(score.next(),false);
});

test('pausing before a planned rest preserves the last phrase',async()=>{
  const {score,tick,sources}=setup(null,()=>.999);
  score.begin([]);await tick(0);await tick(55);await tick(56,{paused:true});
  const state=await tick(90);
  assert.equal(state.cue,'mars');
  assert.equal(sources.at(-1).offset,56);
  assert.ok((await tick(93.5)).playing);
  assert.equal((await tick(94.1)).playing,false);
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
  assert.equal(sources.length,1);assert.equal(sources[0].buffer.duration,64.2);
});
