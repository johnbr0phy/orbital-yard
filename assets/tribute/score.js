// One performance per movement, on the mixer's clock. Keep only the current
// recording and its successor (or the tail of its predecessor) in memory.
(function(root){
  'use strict';
  // Each edit holds one continuous performance, 400 ms of guard space,
  // and 3.8 s of its own final cadence. The latter only plays at the result.
  const cadence=3.8,guard=.4;
  const titles={mars:'Mars',titan:'Titan',fury:'The Fury',dreams:'In Dreams',omega:'Omega',juggernaut:'Juggernaut'};
  const work=id=>id?.split('-')[0];
  const pools={
    reveal:Object.keys(titles),
    rest:['omega','omega-return','dreams','titan'],
    pursuit:['titan-flight','dreams-home','fury','juggernaut','mars'],
    peak:['mars-charge','fury-trial','juggernaut-siege','titan-flight']
  };
  const key='tributeScoreOpenings';
  const unit=x=>Math.min(1,Math.max(0,Number(x)||0));
  // Measure the battle in audible seconds. Time in the menus, a camera away
  // from the war and a replay cannot earn a musical entrance. This clock is
  // deliberately independent of video frame rate and simulation speed.
  function direction(){
    let rest=0,pressure=0,quiet=0,hold=0,moment=null,age=0;
    function reset(){
      rest=pressure=quiet=hold=age=0;
      moment=null;
    }
    function step(battle,dt,combat,momentum,playing){
      const live=battle.active&&!battle.remote&&!battle.replay;
      const fire=live?Math.max(unit(combat),unit(battle.field)*.7):0;
      const swing=unit(Math.abs(momentum));
      quiet=fire<.04?quiet+dt:0;
      hold=Math.max(0,hold-dt);
      if(playing){
        rest=pressure=0;
        moment=null;
      }else if(live){
        rest+=dt;
        age+=dt;
        if(age>9)moment=null;
        // A single volley dies away. A small, hard-fought encounter can
        // build up to the same entrance as a dense battle, more slowly.
        pressure=Math.max(0,pressure+dt*(fire<.04?-.85:
          .25+.75*Math.sqrt(fire)+.38*swing));
        if(battle.moment&&(!hold||battle.moment==='loss')){
          moment=battle.moment;
          age=quiet=0;
          hold=moment==='loss'?3.6:1.3;
        }
      }else{
        pressure=0;
        moment=null;
      }
    }
    function entrance(first,panorama,cockpit,slow){
      if(hold||slow||quiet>5||rest<(first?12:19))return null;
      if(moment==='loss')return 'rest';
      if(moment==='relief'||moment==='stand')return 'peak';
      if(quiet>1.2)return null;
      const weight=(first?11:25)+(cockpit?6:panorama?-2:0);
      return pressure>=weight?'engaged':null;
    }
    return {reset,step,entrance,get quiet(){return quiet;}};
  }
  function shuffle(list){
    const a=list.slice();
    for(let i=a.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  }

  function create({context:ctx,destination,storage}={}){
    const bags={},bad=new Map();
    let lastOpening=null,lastWork=null;
    let bus,dip,gain=0,dipUntil=0,dipDepth=1,started=false,muted=true,ending=null;
    let current=null,tail=null,pending=null,decoding=null,lastTime=0,heat=0,mood='rest';
    let breathUntil=0;
    const battleClock=direction();
    let waiting=false;
    let tracks=0,phase=null,consecutive=0,failures=0,misses=0,retryAt=0;
    const now=()=>ctx?.currentTime||0;
    const running=()=>ctx&&(!ctx.state||ctx.state==='running'||ctx.startRendering);
    try{
      const saved=JSON.parse(storage?.getItem(key)||'null');
      if(saved&&pools.reveal.includes(saved.last)&&Array.isArray(saved.bag)){
        lastOpening=lastWork=saved.last;
        bags.reveal=[...new Set(saved.bag.filter(id=>pools.reveal.includes(id)&&id!==lastOpening))];
      }
    }catch(_){}

    // Persist only a successful opening, so a muted match or a lost request
    // never spends the player's next theme. Bags also survive in-page rematches.
    function choose(group,colour){
      const usable=id=>work(id)!==lastWork&&!(bad.get(id)>now())&&
        (group!=='reveal'||id!==lastOpening);
      let bag=bags[group];
      // If the last track of a war also happens to be the last unused opening,
      // honour the opening rotation first. Never repeat the previous opening.
      if(!tracks&&group==='reveal'&&bag?.length===1&&!(bad.get(bag[0])>now()))return bag[0];
      if(!bag?.some(usable))bag=bags[group]=shuffle(pools[group]);
      if(group==='reveal'&&colour){
        const prefer=colour==='rest'?['omega','dreams']:['titan','fury','juggernaut','mars'];
        const match=bag.find(id=>usable(id)&&prefer.includes(id));
        if(match)return match;
      }
      return bag.find(usable);
    }
    function remember(group,id){
      lastWork=work(id);
      if(bags[group])bags[group]=bags[group].filter(cue=>cue!==id);
      if(group==='reveal'){
        lastOpening=id;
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
      breathUntil=0;
      clearDuck();
      if(tail){retire(tail,0);disconnect(tail);tail=null;}
      if(current?.source){
        retire(current,.06);
        // Resume from this sample even if menu sounds keep the clock advancing.
        current={...current,elapsed:now()-current.since,source:null,fade:null};
      }
      muted=true;
    }
    function begin(){
      silence();
      current=null;
      started=true;
      heat=tracks=consecutive=misses=retryAt=dipUntil=breathUntil=0;
      mood='rest';phase=ending=null;
      battleClock.reset();waiting=false;
      bad.clear();
      try{dip?.gain.cancelScheduledValues(now());dip?.gain.setValueAtTime(1,now());}catch(_){}
    }
    function clearDuck(){
      dipUntil=0;dipDepth=1;
      try{
        dip?.gain.cancelScheduledValues(now());
        dip?.gain.setTargetAtTime(1,now(),.035);
      }catch(_){}
    }
    function duck(depth,hold,release=.28){
      if(!dip||muted)return;
      const t=now();
      if(t<dipUntil&&depth>=dipDepth)return;
      dipDepth=unit(depth);
      dipUntil=t+Math.max(.04,Number(hold)||0);
      try{
        dip.gain.cancelScheduledValues(t);
        dip.gain.setTargetAtTime(dipDepth,t,.018);
        dip.gain.setTargetAtTime(1,dipUntil,release);
      }catch(_){}
    }

    function play(v,resume=false){
      const t=now(),elapsed=v.elapsed||0;
      if(elapsed>=v.duration){current=null;return;}
      const source=ctx.createBufferSource(),fade=ctx.createGain();
      Object.assign(v,{source,fade,since:t-elapsed,until:t+v.duration-elapsed});
      const attack=Math.min((v.until-t)*.3,resume ? .12 : v.attack||.06);
      try{
        source.buffer=v.buffer;
        source.connect(fade);fade.connect(bus);
        fade.gain.setValueAtTime(0,t);
        // Keep the recorded cadence intact. The entrance can be a brisk
        // downbeat on a rescue or a slower swell over cooling debris.
        const level=v.release?Math.min(1,(v.until-t)/v.release):1;
        fade.gain.linearRampToValueAtTime(level,t+attack);
        if(!v.release)fade.gain.setValueAtTime(1,Math.max(t+attack,v.until-.045));
        fade.gain.linearRampToValueAtTime(0,v.until);
        source.onended=()=>{
          disconnect(v);
          if(tail===v)tail=null;
          if(current===v)current=null;
        };
        source.start(t,v.offset+elapsed,v.duration-elapsed);
      }catch(error){disconnect(v);throw error;}
      if(!resume){
        waiting=false;
        battleClock.reset();
        if(current){tail=current;retire(tail,Math.min(.28,Math.max(.02,tail.until-t)));}
        if(v.group==='ending')phase='ending';
        else remember(v.group,v.id);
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
        const path='assets/tribute/music/'+id+'.mp3';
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
        if(!(buffer?.duration>cadence+guard+1))throw Error('Empty cue');
        job.buffer=buffer;
        job.offset=0;
        job.duration=buffer.duration-cadence-guard;
        launch(job);
      }catch(_){failed(job);}
    }

    function finish(result){
      ending=result;
      cancel();
      const v=current;
      if(!v){phase='ending';return;}
      // The result card freezes the mixer after 4.5 s. Use the already
      // decoded closing chord, without a network round trip. Let a loss
      // trail away in place instead of striking a triumphant chord.
      if(result==='defeat'||v.until-now()<4){
        phase='ending';
        v.release=Math.min(3.6,v.until-now());
        v.duration=now()-v.since+v.release;
        retire(v,v.release);
        return;
      }
      if(tail){retire(tail,0);disconnect(tail);tail=null;}
      play({id:v.id,group:'ending',buffer:v.buffer,offset:v.buffer.duration-cadence,duration:cadence});
    }
    function request(group,at,manual=false,attack=0,colour){
      const id=choose(group,colour);
      if(!id)return false;
      pending={id,group,at,manual,attack,requested:now()};
      load(pending);
      return true;
    }
    function canSkip(){return started&&!muted&&!ending&&!tail&&!pending?.manual&&!!running();}
    function next(){
      if(!canSkip())return false;
      cancel();
      retryAt=breathUntil=0;
      return request('reveal',now(),true);
    }
    function update({combat=0,momentum=0,panorama,cockpit,slow,ended,paused,master=1,level=.5,battle}={}){
      if(!started||!ctx?.decodeAudioData||!destination||!root.fetch)return;
      const t=now();
      if(paused||!(master>0&&level>0)||!running()){
        if(!muted)silence();
        // A pause preserves the rest as well as the playhead. A muted
        // passage can miss an entire scene, so discard unplayed entrances.
        if(!(master>0&&level>0))battleClock.reset();
        return;
      }
      try{
        if(!bus){
          const volume=ctx.createGain();dip=ctx.createGain();
          volume.connect(dip);dip.connect(destination);
          bus=volume;
        }
        // Leave headroom for engines and transients at the middle of the
        // slider while retaining the player's full-volume setting.
        const target=.7*unit(level)**1.8*(cockpit ? .68 : panorama ? 1.08 : 1);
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
        if(ended&&!ending)finish(ended);
        if(phase==='ending'){waiting=false;return;}
        if(battle){
          battleClock.step(battle,Math.min(1,Math.max(0,dt)),combat,momentum,!!current);
          waiting=!current&&!pending;
          // A long ceasefire, or leaving the battlefield entirely, lets the
          // orchestra die away. A player-requested piece plays through.
          if(current&&!current.manual&&!current.release&&battleClock.quiet>8&&current.until>t+5){
            current.release=4.5;
            current.duration=t-current.since+current.release;
            retire(current,current.release);
          }
          if(pending&&!pending.manual&&(battle.remote||battle.replay||!battle.active||
             battle.moment==='loss'||battleClock.quiet>5)){
            cancel();
            waiting=true;
          }
        }
        if(tail||t<retryAt)return;
        if(pending){
          if(!pending.buffer&&t>pending.requested+15){
            // A decoder that never settles must not block all future music.
            decoding=null;
            failed(pending);
          }else launch(pending);
          return;
        }
        // Live battles resolve to sound alone. Request a work only when the
        // action warrants it, so an idle scene never fetches an MP3. The
        // stand-alone player below can still audition the whole repertoire.
        if(battle){
          if(current||battle.remote||battle.replay||!battle.active)return;
          const entry=battleClock.entrance(!tracks,panorama,cockpit,slow);
          if(!entry)return;
          let group=entry==='engaged'?mood:entry;
          if(group==='peak'&&consecutive>=2&&phase===group)group='pursuit';
          const attack=group==='rest'?2.2:group==='peak'?.38:1.35;
          if(request(!tracks?'reveal':group,t,false,attack,group)||request('pursuit',t,false,attack))waiting=false;
          else retryAt=t+5;
          return;
        }
        // Let each performance develop. Only pick a successor near its
        // natural resolution, then leave a beat of battle sound between
        // distinct tempi. Longer rests follow a sustained crescendo.
        if(current&&t<current.until-6)return;
        if(current&&!breathUntil){
          const rest=cockpit||mood==='rest'||consecutive>=2;
          breathUntil=current.until+(rest?4+Math.random()*4:.45);
        }
        if(t<breathUntil-5)return;
        let group=!tracks?'reveal':mood;
        if(consecutive>=2&&phase===group)group=phase==='peak'?'pursuit':heat>.42?'peak':'rest';
        const at=Math.max(t,breathUntil);
        if(request(group,at)||request(group==='pursuit'?'rest':'pursuit',at))breathUntil=0;
        else retryAt=t+5;
      }catch(_){silence();}
    }
    function stats(){
      const id=current?.id,theme=work(id);
      return {cue:id||null,title:titles[theme]||'',artist:!theme?'':theme==='mars'?'Holst · TMO Orchestra':'Scott Buckley',
        phase,waiting:waiting&&!muted&&!pending,loading:pending?.id||null,playing:!!current?.source,canSkip:canSkip(),
        tracks,failures,gain:muted?0:gain};
    }
    return {begin,update,duck,clearDuck,stats,next};
  }

  if(typeof module!=='undefined'&&module.exports)module.exports={create};
  else root.ArmadaScore={create};
})(typeof window==='object'?window:globalThis);
