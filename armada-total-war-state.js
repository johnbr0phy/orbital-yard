/* Shared, DOM-free controller rules. Graphics quality never changes the battle. */
(function(root){
  'use strict';
  const STRIDE=16, clamp=(value,low,high)=>Math.max(low,Math.min(high,value));

  class SnapshotStore {
    constructor(capacity) {
      this.capacity=capacity;this.stride=STRIDE;
      this.previous=new Float32Array(capacity*STRIDE);
      this.current=new Float32Array(capacity*STRIDE);
      this.generation=-1;this.awaitAfter=-1;this.count=capacity;
      this.ready=false;this.time=0;this.previousTime=0;this.receivedAt=0;
      this.counts=[];this.kills=[];this.stats={};this.winner=-1;
    }
    beginReset() {
      this.awaitAfter=Math.max(this.generation,this.awaitAfter+1);this.ready=false;
      this.previous.fill(0);this.current.fill(0);
      this.time=this.previousTime=0;
    }
    receive(message,now,recycle) {
      const buffer=message.buffer;
      try {
        if(!(buffer instanceof ArrayBuffer))return false;
        if(message.stride!==STRIDE||message.count!==this.capacity||buffer.byteLength!==this.current.byteLength)
          throw new Error('The battle sent an invalid ship snapshot.');
        if(!Number.isInteger(message.generation)||message.generation<this.generation||message.generation<=this.awaitAfter)return false;
        const first=!this.ready||message.generation!==this.generation;
        if(!first&&message.time<this.time)return false;
        const incoming=new Float32Array(buffer);
        if(first){this.current.set(incoming);this.previous.set(incoming);this.previousTime=message.time;}
        else {
          const spare=this.previous;this.previous=this.current;this.current=spare;
          this.current.set(incoming);this.previousTime=this.time;
        }
        this.generation=message.generation;this.time=message.time;this.receivedAt=now;
        this.counts=Array.from(message.counts||[]);this.kills=Array.from(message.kills||[]);
        this.stats=message.stats||{};this.winner=Number.isInteger(message.winner)?message.winner:-1;
        this.ready=true;return true;
      } finally {
        // Never hold the worker's one transferable lease across a render frame.
        if(buffer instanceof ArrayBuffer&&buffer.byteLength)recycle(buffer,message.generation);
      }
    }
    frame(now) {
      const alpha=clamp((now-this.receivedAt)/50,0,1);
      return {previous:this.previous,current:this.current,alpha,count:this.count,
        time:this.previousTime+(this.time-this.previousTime)*alpha};
    }
  }

  class SessionState {
    constructor(){this.userPaused=false;this.hidden=false;this.sound=false;}
    get paused(){return this.userPaused||this.hidden;}
    get audible(){return this.sound&&!this.paused;}
  }

  function nearestShips(data,count,eye,limit=8) {
    const near=[];limit=clamp(limit|0,0,8);
    if(!limit)return near;
    for(let id=0;id<count;id++){
      const offset=id*STRIDE;if(data[offset+10]<.5)continue;
      const dx=data[offset]-eye[0],dy=data[offset+1]-eye[1],dz=data[offset+2]-eye[2];
      const distance2=dx*dx+dy*dy+dz*dz;
      const hearing=420+5*Math.min(1200,data[offset+6]);
      if(distance2>hearing*hearing||near.length===limit&&distance2>=near[near.length-1].distance2)continue;
      let at=0;while(at<near.length&&near[at].distance2<=distance2)at++;
      near.splice(at,0,{id,offset,distance2});if(near.length>limit)near.pop();
    }
    return near;
  }

  function audibleEvents(events,eye,limit=8) {
    const chosen=[];limit=clamp(limit|0,0,8);
    if(!limit)return chosen;
    for(const event of events||[]){
      if(event.type!=='shot'&&event.type!=='death')continue;
      const from=event.from||event.at;if(!from||from.length<3)continue;
      const size=Math.max(1,event.size||24),death=event.type==='death';
      const radius=death?([2200,4000,9000][clamp(event.kind|0,0,2)]):
        (event.weapon==='artillery'?4500+140*Math.sqrt(size):1100+120*Math.sqrt(size));
      const distance=Math.hypot(from[0]-eye[0],from[1]-eye[1],from[2]-eye[2]);
      if(distance>=radius)continue;
      const priority=(1-distance/radius)*(death?1.25:1);
      if(chosen.length===limit&&priority<=chosen[chosen.length-1].priority)continue;
      let at=0;while(at<chosen.length&&chosen[at].priority>=priority)at++;
      chosen.splice(at,0,{event,priority});if(chosen.length>limit)chosen.pop();
    }
    return chosen.map(entry=>entry.event);
  }

  class FrameRateSampler {
    constructor(){this.reset();}
    reset(){this.frames=0;this.elapsed=0;}
    sample(seconds){
      if(!Number.isFinite(seconds)||seconds<=0)return null;
      this.frames++;this.elapsed+=seconds;
      if(this.elapsed<1)return null;
      // Report actual visible-frame FPS, including very slow devices. Bound only
      // the evidence duration so one long stall cannot skip several quality tiers.
      const sample={fps:this.frames/this.elapsed,seconds:Math.min(this.elapsed,2)};
      this.reset();return sample;
    }
  }

  class QualityGovernor {
    constructor(tier=1){this.tier=tier;this.slow=0;this.fast=0;this.changedAt=-Infinity;}
    observe(fps,seconds,now) {
      if(!Number.isFinite(fps)||seconds<=0||seconds>2)return this.tier;
      this.slow=fps<38?this.slow+seconds:0;
      this.fast=fps>56?this.fast+seconds:0;
      if(now-this.changedAt<8000)return this.tier;
      if(this.slow>=3&&this.tier>0){this.tier--;this.changedAt=now;this.slow=this.fast=0;}
      else if(this.fast>=12&&this.tier<2){this.tier++;this.changedAt=now;this.slow=this.fast=0;}
      return this.tier;
    }
  }

  const api={STRIDE,SnapshotStore,SessionState,nearestShips,audibleEvents,FrameRateSampler,QualityGovernor};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ArmadaTotalWarState=api;
})(typeof globalThis!=='undefined'?globalThis:this);
