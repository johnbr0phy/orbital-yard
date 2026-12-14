const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {loadBattle}=require('./headless-battle.cjs');

test('only sequential Uint32 fragment indices can share storage',()=>{
  const b=loadBattle();
  assert.ok(b.run(`(()=>{
    const inputs=[new Uint32Array([0,2,1]),new Uint16Array([0,1,2]),new Uint32Array(0),
      Uint32Array.from({length:8192*3+1},(_,j)=>j)];
    return inputs.every(i=>fragmentDrawIndices(i)===i);
  })()`));
});

test('real transferred breakup meshes share read-only indices through clipping and wreck upload',()=>{
  const b=loadBattle(),records=[];
  b.start(5,6,42,12);
  const html=fs.readFileSync(path.join(__dirname,'../../armada-war-tribute-new.html'),'utf8');
  const prefix=html.slice(html.indexOf('\n<script>\n')+10,html.indexOf('//__ARMADA_WORKER_CUT__'));
  const worker=vm.createContext({console,postMessage:(data,transfer)=>{
    records.push(...structuredClone(data,{transfer}).out);
    assert.ok(transfer.every(buffer=>buffer.byteLength===0));
  }});
  vm.runInContext(prefix+b.run('fractureMesh.toString()+WORKER_MAIN'),worker);
  worker.jobs=b.run('ships.filter(s=>s.hulls).map(s=>({id:s.id,f:s.race,hulls:s.hulls,seed:41+s.id}))');
  vm.runInContext("onmessage({data:{kind:'batch',genId:1,jobs}})",worker);
  const parts=records.flatMap(r=>r.frags),original=parts.map(f=>f.i);
  assert.equal(records.length,6);
  assert.ok(parts.some(f=>f.section&&f.e.includes(3)));
  b.context.records=records;
  b.run(`endIntro();for(const r of records)fitForgedHull(ships[r.id],r);`);
  const shared=parts[0].i.buffer;
  assert.ok(parts.every(f=>f.i.buffer===shared));
  assert.ok(original.reduce((sum,i)=>sum+i.byteLength,0)>shared.byteLength);
  assert.ok(records.every(r=>r.mesh.i.buffer!==shared));

  // A later batch must leave the first batch's backing store attached.
  worker.jobs=b.run(`
    var fighter=ships.find(s=>s.race===5&&s.band===0&&!s.hero);
    fighter.reliefBatch=0;reliefBatches=[{remaining:1}];
    [{id:fighter.id,f:fighter.race,hulls:0,band:0,seed:fighter.seed}];
  `);
  vm.runInContext("onmessage({data:{kind:'batch',genId:1,jobs}})",worker);
  b.run("onWorkerMsg({data:{kind:'batch',genId,out:records.slice(6)}})");
  assert.ok(b.run('reliefBatches[0].remaining===0&&fighter.fragData.length>0'));
  assert.ok(records[6].frags.every(f=>f.i.buffer===shared));

  b.run(`
    var cap=ships[1],kept=remainingKeel(cap.fragData,0,1);
    var disabled=disableHull(cap,5),hulk=wrecks.find(w=>w.src===cap.id);
    damageDebris(hulk,999,6,[hulk.x,hulk.y,hulk.z]);
    var indicesSent=[],expectedUploads=debrisQueue.slice(0,DEBRIS_UPLOADS).map(w=>w.i);
    gl.bufferData=(target,data)=>{if(data instanceof Uint32Array)indicesSent.push(data);};
    uploadDebris(6);
  `);
  assert.ok(b.run('kept.some(f=>f.i.buffer!==sharedFragmentIndices.buffer)&&kept.some(f=>f.i.buffer===sharedFragmentIndices.buffer)'));
  assert.ok(b.run('disabled&&hulk.shatter&&indicesSent.length===DEBRIS_UPLOADS&&indicesSent.every((a,j)=>a===expectedUploads[j]&&a.byteLength<a.buffer.byteLength)'));
  for(let j=0;j<parts.length;j++)assert.deepEqual([...parts[j].i],[...original[j]]);
});
