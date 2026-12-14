// One performance per movement, on the mixer's clock. Keep only the current
// recording and its successor (or the tail of its predecessor) in memory.
(function(root){
  'use strict';
  const pools={
    reveal:['meridian','signal','eclipse'],
    rest:['ash','calm'],
    pursuit:['passage','pursuit','tension'],
    peak:['assault','stand','peak','battle'],
    ending:['victory','defeat']
  };
  pools.reprise=pools.reveal;
  // Phrase lengths in seconds. The orchestral sessions have .15 s of lead-in
  // and 3.5 s of release. The earlier ensemble was recorded at 96 bpm.
  const phrase={meridian:240*4/88,signal:240*5/112,passage:240*6/151,
    assault:240*7/166,stand:240*4/104,ash:240*3/78,
    eclipse:60*8/82,pursuit:60*16/132,peak:60*16/132};
  const electronic={eclipse:2.5,pursuit:2.5,peak:3};
  const ensemble={calm:1.45,tension:1.13,battle:.90,victory:.8,defeat:1.25};
  const key='tributeScoreOpenings';
  const unit=x=>Math.min(1,Math.max(0,Number(x)||0));
  function shuffle(list){
    const a=list.slice();
    for(let i=a.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  }

  function create({context:ctx,destination,storage}={}){
    const bags={},last={},bad=new Map();
    let bus,dip,gain=0,dipUntil=0,started=false,muted=true,ending=null;
    let current=null,tail=null,pending=null,decoding=null,lastTime=0,heat=0,mood='rest';
    let otherworldly=false,breathUntil=0;
    let tracks=0,phase=null,consecutive=0,failures=0,misses=0,retryAt=0;
    const now=()=>ctx?.currentTime||0;
    const running=()=>ctx&&(!ctx.state||ctx.state==='running'||ctx.startRendering);
    try{
      const saved=JSON.parse(storage?.getItem(key)||'null');
      if(saved&&pools.reveal.includes(saved.last)&&Array.isArray(saved.bag)){
        last.reveal=saved.last;
        bags.reveal=[...new Set(saved.bag.filter(id=>pools.reveal.includes(id)&&id!==last.reveal))];
      }
    }catch(_){}

    // Persist only a successful opening, so a muted match or a lost request
    // never spends the player's next theme. Bags also survive in-page rematches.
    function choose(group){
      const usable=id=>id!==last[group]&&id!==last[phase]&&!(bad.get(id)>now())&&
        (group!=='reprise'||id!==last.reveal);
      if(group==='ending'&&pools.ending.includes(ending)){
        if(!(bad.get(ending)>now()))return ending;
        const fallback=ending==='defeat'?'ash':'meridian';
        return usable(fallback)?fallback:null;
      }
      let bag=bags[group];
      if(!bag?.some(usable))bag=bags[group]=shuffle(pools[group]);
      if(otherworldly&&Math.random()<.75){
        const preferred=bag.find(id=>electronic[id]&&usable(id));
        if(preferred)return preferred;
      }
      return bag.find(usable);
    }
    function remember(group,id){
      last[group]=id;
      if(bags[group])bags[group]=bags[group].filter(cue=>cue!==id);
      if(!tracks&&group==='reveal'){
        try{storage?.setItem(key,JSON.stringify({last:id,bag:bags.reveal}));}catch(_){}
      }
      tracks++;
      consecutive=phase===group?consecutive+1:1;
      phase=group;
    }

    function disconnect(v){
      try{v.source.disconnect();v.fade.disconnect();}catch(_){}
    }
    function retire(v,seconds){
      if(!v?.source)return;
      const t=now(),p=v.fade.gain;
      v.until=t+seconds;
      try{
        // Anchor the ramp here, even on the flat part of an envelope.
        // Otherwise a browser may interpolate all the way from the attack.
        const value=p.value;
        p.cancelScheduledValues(t);
        p.setValueAtTime(value,t);
        p.linearRampToValueAtTime(0,v.until);
        v.source.stop(v.until);
      }catch(_){disconnect(v);}
    }
    function cancel(){
      const job=pending;
      if(!job)return;
      pending=null;
      try{job.controller?.abort();}catch(_){}
    }
    function silence(){
      cancel();
      if(tail){retire(tail,0);disconnect(tail);tail=null;}
      if(current?.source){
        retire(current,.06);
        // Resume from this sample even if menu sounds keep the clock advancing.
        current={...current,elapsed:now()-current.since,source:null,fade:null};
      }
      muted=true;
    }
    function begin(fleets){
      silence();
      current=null;
      started=true;
      // Give stranger fleets first claim on the electronic suite, without
      // allowing any piece to bypass its place in the no-repeat rotation.
      otherworldly=!!fleets?.some(id=>[1,2,4,8,12,15,17,18].includes(id));
      heat=tracks=consecutive=misses=retryAt=dipUntil=breathUntil=0;
      mood='rest';phase=ending=null;
      bad.clear();
      try{dip?.gain.cancelScheduledValues(now());dip?.gain.setValueAtTime(1,now());}catch(_){}
    }
    function duck(depth,hold){
      if(!dip||muted)return;
      const t=now();
      if(t<dipUntil)return;
      dipUntil=t+Math.max(.04,Number(hold)||0);
      try{
        dip.gain.cancelScheduledValues(t);
        dip.gain.setTargetAtTime(unit(depth),t,.018);
        dip.gain.setTargetAtTime(1,dipUntil,.28);
      }catch(_){}
    }

    function play(v,resume=false){
      const t=now(),elapsed=v.elapsed||0;
      if(elapsed>=v.duration){current=null;return;}
      const source=ctx.createBufferSource(),fade=ctx.createGain();
      Object.assign(v,{source,fade,since:t-elapsed,until:t+v.duration-elapsed});
      const volume=ensemble[v.id]||1,attack=Math.min((v.until-t)*.3,resume ? .12 : current ? 1.6 : .4);
      try{
        source.buffer=v.buffer;
        source.connect(fade);fade.connect(bus);
        fade.gain.setValueAtTime(0,t);
        fade.gain.linearRampToValueAtTime(volume,t+attack);
        // The ensemble excerpts can finish mid-note, even if the next
        // download fails. Give each a self-contained release.
        fade.gain.setValueAtTime(volume,Math.max(t+attack,v.until-1.8));
        fade.gain.linearRampToValueAtTime(0,v.until);
        source.onended=()=>{
          disconnect(v);
          if(tail===v)tail=null;
          if(current===v)current=null;
        };
        source.start(t,v.offset+elapsed,v.duration-elapsed);
      }catch(error){disconnect(v);throw error;}
      if(!resume){
        if(current){tail=current;retire(tail,Math.min(2.4,Math.max(.02,tail.until-t)));}
        remember(v.group,v.id);
      }
      current=v;
      misses=0;
    }

    function failed(job){
      if(job!==pending)return;
      cancel();
      failures++;
      bad.set(job.id,now()+45);
      retryAt=now()+Math.min(20,.5*2**misses++);
    }
    function launch(job){
      if(job!==pending||!job.buffer||now()<job.at||muted||!running())return;
      try{play(job);pending=null;}catch(_){failed(job);}
    }
    async function load(job){
      const {id}=job;
      try{
        if(root.AbortController)job.controller=new root.AbortController();
        const path=ensemble[id]?'audio/score-'+id+'-1.mp3':'assets/tribute/music/'+id+'.mp3';
        const response=await root.fetch(path,{signal:job.controller?.signal});
        if(!response.ok)throw Error('Missing cue');
        const data=await response.arrayBuffer();
        if(job!==pending)return;
        // Fetches can be aborted, WebKit decodes can't. Serialize even
        // across a rematch; support callback-only and Promise decoders.
        if(decoding)await decoding.catch(()=>{});
        if(job!==pending)return;
        const work=new Promise((resolve,reject)=>{
          ctx.decodeAudioData(data,resolve,reject)?.then(resolve,reject);
        });
        decoding=work;
        let buffer;
        try{buffer=await work;}
        finally{if(decoding===work)decoding=null;}
        if(job!==pending)return;
        if(!(buffer?.duration>1))throw Error('Empty cue');
        job.buffer=buffer;
        // Take whole four-bar sections from the 75-second ensemble take.
        job.offset=id==='battle'&&buffer.duration>=70?10*Math.floor(Math.random()*5):0;
        job.duration=Math.min(buffer.duration-job.offset,id==='battle'?32:Infinity);
        launch(job);
      }catch(_){failed(job);}
    }

    function nextMood(){
      if(!tracks)return 'reveal';
      if(mood!==phase)return mood;
      // Let the orchestra breathe between two sustained peaks. Revisit
      // the reveal themes during long quiet passages, in a different order.
      if(phase==='rest')return 'reprise';
      if(consecutive>=2)return phase==='peak'?'pursuit':heat>.42?'peak':'rest';
      return mood;
    }
    function handoff(){
      const v=current;
      if(!v||ending)return now();
      const period=phrase[v.id]||10,natural=v.until-(electronic[v.id]||(phrase[v.id]?3.5:2));
      const shift=mood==='peak'&&(phase==='rest'||phase==='reveal'||phase==='reprise')||mood==='rest'&&phase==='peak';
      if(!shift||v.full)return natural;
      // A sustained reversal can change the music on a phrase boundary.
      // Always hear at least two phrases before making that cut.
      const first=v.since+(electronic[v.id] ? .102 : phrase[v.id] ? .15 : 0);
      const n=Math.max(2,Math.ceil((now()+.5-first)/period));
      return Math.min(natural,first+n*period);
    }
    function update({combat=0,momentum=0,panorama,cockpit,slow,ended,paused,master=1,level=.5}={}){
      if(!started||!ctx?.decodeAudioData||!destination||!root.fetch)return;
      const t=now();
      if(paused||!(master>0&&level>0)||!running()){
        if(!muted)silence();
        return;
      }
      try{
        if(!bus){
          const volume=ctx.createGain();dip=ctx.createGain();
          volume.connect(dip);dip.connect(destination);
          bus=volume;
        }
        const target=.7*unit(level)*(cockpit ? .76 : panorama ? 1.06 : 1);
        if(muted||target!==gain)bus.gain.setTargetAtTime(target,t,muted ? .015 : .18);
        gain=target;
        const dt=muted?0:t-lastTime;
        lastTime=t;muted=false;
        if(current&&!current.source)play(current,true);
        if(current&&t>=current.until)current=null;
        if(tail&&t>=tail.until)tail=null;
        const action=unit(unit(combat)+.18*unit(Math.abs(momentum)))*(slow ? .72 : 1);
        heat+=(action-heat)*(1-Math.exp(-dt/(action>heat?2:4)));
        const peak=mood==='peak' ? .5 : .69,rest=mood==='rest' ? .25 : .14;
        mood=heat>peak?'peak':heat<rest?'rest':'pursuit';
        if(ended&&!ending){
          ending=ended;cancel();retryAt=0;
        }
        if(phase==='ending'||tail||t<retryAt)return;
        if(pending){
          if(!pending.buffer&&t>pending.requested+15){
            // A decoder that never settles must not block all future music.
            decoding=null;
            failed(pending);
          }else launch(pending);
          return;
        }
        // In a long battle, let a finished phrase give the field a few
        // seconds alone. A new result can cut directly to the coda.
        if(!ending&&current&&tracks>=2&&!current.breathe&&
           (cockpit||mood==='rest'||consecutive>=2)&&t>=current.until-7){
          current.breathe=true;
          breathUntil=current.until+4+Math.random()*5;
        }
        if(!ending&&t<breathUntil)return;
        const at=handoff();
        if(t<at-3)return;
        let group=ending?'ending':nextMood();
        let id=choose(group);
        if(!id&&!ending){
          group=group==='pursuit'?'rest':'pursuit';
          id=choose(group);
        }
        if(!id){retryAt=t+5;return;}
        pending={id,group,at,requested:t,full:Math.random()<.35};
        load(pending);
      }catch(_){silence();}
    }
    function stats(){
      return {cue:current?.id||null,phase,loading:pending?.id||null,playing:!!current?.source,
        tracks,failures,gain:muted?0:gain};
    }
    return {begin,update,duck,stats};
  }

  if(typeof module!=='undefined'&&module.exports)module.exports={create};
  else root.ArmadaScore={create};
})(typeof window==='object'?window:globalThis);
