#!/usr/bin/env node
/* CPU simulation benchmark only. This does not establish browser/GPU frame rate. */
const {performance}=require('node:perf_hooks');
const os=require('node:os');
const fs=require('node:fs');
const path=require('node:path');
const S=require('../armada-total-war-sim.js');
const samples=Math.max(40,Number(process.argv.find(x=>x.startsWith('--samples='))?.split('=')[1])||240);
const percentile=(a,p)=>a[Math.min(a.length-1,Math.floor(a.length*p))];
function run(dense){
  const b=S.createBattle({seed:73013});
  for(let i=0;i<b.count;i++){
    b.hp[i]=b.hpMax[i]=1e9;
    if(dense){b.x[i]=(i%71-35)*16;b.y[i]=(i%29-14)*13;b.z[i]=(i%67-33)*16;}
  }
  const snapshot=new Float32Array(b.count*b.stride),times=[],packing=[];let maxTargets=0,maxFactions=0,maxNeighbors=0,maxEvents=0;
  for(let n=0;n<samples+40;n++){
    const start=performance.now();b.step();const elapsed=performance.now()-start;
    const pack=performance.now();b.writeSnapshot(snapshot);const events=b.drainEvents();const packMs=performance.now()-pack;
    if(n>=40){times.push(elapsed);packing.push(packMs);maxTargets=Math.max(maxTargets,b.stats.targetChecks);maxFactions=Math.max(maxFactions,b.stats.factionChecks);maxNeighbors=Math.max(maxNeighbors,b.stats.collisionChecks);maxEvents=Math.max(maxEvents,events.length);}
  }
  times.sort((a,b)=>a-b);packing.sort((a,b)=>a-b);
  return {scenario:dense?'dense contact, every ship alive':'opening wedges, every ship alive',ships:b.count,live:b.stats.live,samples,simulatedSeconds:b.time,
    stepMs:{p50:percentile(times,.5),p95:percentile(times,.95),max:times.at(-1)},packMs:{p50:percentile(packing,.5),p95:percentile(packing,.95)},
    maxTargetChecks:maxTargets,maxFactionChecks:maxFactions,maxCollisionChecks:maxNeighbors,maxVisualEvents:maxEvents,shotsByFleet:[...b.shotsByFleet],stats:{...b.stats}};
}
const result={description:'Full-population CPU simulation and snapshot packing. Health raised only to keep all 13,800 active for the entire measurement. Not a GPU or mobile FPS claim.',
  node:process.version,cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length,stepHz:20,results:[run(false),run(true)]};
const output=process.argv.find(x=>x.startsWith('--out='))?.slice(6);if(output){fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');}
console.log(JSON.stringify(result,null,2));
