/* One worker owns all ships. Rendering quality never changes population or damage. */
'use strict';
importScripts('./armada-total-war-sim.js?v=collision-2');
let battle=null,generation=0,paused=true,inFlight=false,inFlightGeneration=-1,needsSnapshot=false,available=null,lastStepMs=0,stepAverage=0;
const STEP=ArmadaTotalWarSim.STEP;
function publish(){
  if(!battle||inFlight)return;
  const bytes=battle.count*battle.stride*4;
  if(!available||available.byteLength!==bytes)available=new ArrayBuffer(bytes);
  battle.writeSnapshot(new Float32Array(available));
  const buffer=available;available=null;inFlight=true;inFlightGeneration=generation;needsSnapshot=false;
  postMessage({type:'snapshot',generation,time:battle.time,count:battle.count,stride:battle.stride,buffer,
    counts:Array.from(battle.counts),kills:Array.from(battle.kills),shotsByFleet:Array.from(battle.shotsByFleet),winner:battle.winner,
    stats:{...battle.stats,stepMs:lastStepMs,averageStepMs:stepAverage},events:battle.drainEvents()},[buffer]);
}
onmessage=function({data}){
  try{
    if(data.type==='init'||data.type==='reset'){
      battle=ArmadaTotalWarSim.createBattle({seed:data.seed,perFleet:data.perFleet,fleets:data.fleets});
      generation++;paused=!!data.paused;needsSnapshot=true;lastStepMs=stepAverage=0;
      postMessage({type:'ready',generation,count:battle.count,fleetCount:battle.fleetCount,perFleet:battle.perFleet,stride:battle.stride,seed:battle.seed,step:STEP});
      publish();
    }else if(data.type==='recycle'){
      // A returned buffer can come from the previous generation during a reset.
      // It releases the same single in-flight lease; stale metadata is never reapplied.
      if(inFlight&&data.generation===inFlightGeneration&&data.buffer instanceof ArrayBuffer&&data.buffer.byteLength){available=data.buffer;inFlight=false;if(needsSnapshot)publish();}
    }else if(data.type==='pause')paused=true;
    else if(data.type==='resume')paused=false;
  }catch(error){postMessage({type:'error',message:error.message});}
};
setInterval(()=>{
  if(!battle||paused)return;
  const start=performance.now();battle.step(STEP);lastStepMs=performance.now()-start;
  stepAverage=stepAverage?stepAverage*.95+lastStepMs*.05:lastStepMs;publish();
},STEP*1000);
