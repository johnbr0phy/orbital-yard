const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {loadBattle}=require('./headless-battle.cjs');
const html=fs.readFileSync(path.join(__dirname,'../../armada-war-tribute-new.html'),'utf8');
function forge(coarse){
  const b=loadBattle({coarse});
  const prefix=html.slice(html.indexOf('\n<script>\n')+10,html.indexOf('//__ARMADA_WORKER_CUT__'));
  const worker=vm.createContext({console,postMessage:d=>{b.context.record=d.out[0];}});
  vm.runInContext(prefix+b.run('fractureMesh.toString()+WORKER_MAIN'),worker);
  vm.runInContext("onmessage({data:{kind:'batch',genId:1,jobs:[{id:0,f:6,seed:4,hulls:0}]}})",worker);
  b.run(`
    cam.ex=cam.ey=0;cam.ez=record.meta.length;rtH=500;
    function testShip(id){return {id,seed:4,vao:{},ibo:{},v:14,vy:4,x:0,y:0,z:0,yaw:.85,roll:.26,pitch:-.11,
      race:6,meta:record.meta,slen:record.meta.length,exY:7,exZ:9,hpMax:100,hp:80,spd:90,spdMax:100,
      damageIndices:record.mesh.i,shearSkin:{panels:record.panels.slice(),v:record.mesh.v}};}
  `);
  return b;
}
test('real panels separate in the banked hull frame and never enter combat physics',()=>{
  const b=forge(false);
  const r=b.run(`(()=>{
    const s=testShip(0),p=record.panels[0],indices=s.damageIndices.slice(),uploads=[];
    combatRandom=debrisRandom=Math.random=()=>{throw Error('cosmetic damage consumed randomness');};
    gl.bufferSubData=(target,offset,data,from,count)=>uploads.push([offset,count,data===shearBlank]);
    updateHullDamage(s,1);updateHullDamage(s,1.5);
    const w=shearPieces[0];posePanel(w,1);
    const proxy={...w,debris:w};
    let error=0;
    for(let j=0;j<p.count;j++){
      const k=3*indices[p.start+j],original=gunWorld(s,record.mesh.v.slice(k,k+3),1);
      const detached=gunWorld(proxy,shearBank.data.slice(j*4,j*4+3),1,true);
      error=Math.max(error,V.len(V.sub(original,detached)));
    }
    posePanel(w,2);
    return {error,spin:w.ang,distance:V.len(V.sub([w.x,w.y,w.z],w.origin)),visible:posePanel(w,10),
      pristine:s.damageIndices.every((q,i)=>q===indices[i]),erased:uploads[0][0]===4*p.start&&uploads[0][1]===p.count&&uploads[0][2],
      count:shearPieces.length,physics:wrecks.length+debrisQueue.length};
  })()`);
  assert.ok(r.error<.001&&r.spin>0&&r.distance>0&&!r.visible);
  assert.ok(r.pristine&&r.erased);assert.equal(r.count,1);assert.equal(r.physics,0);
});
test('mobile shearing limits uploads, reuses slots and clears on restart',()=>{
  const b=forge(true);
  const r=b.run(`(()=>{
    for(let i=0;i<20;i++)updateHullDamage(testShip(i),1);
    const first=shearPieces.length;
    for(let i=0;i<42;i++){simFrame++;updateHullDamage(testShip(i),2);}
    const full=shearPieces.length;
    simFrame++;updateHullDamage(testShip(55),9);
    const reused=shearPieces[0].src===55;disposeShips();
    return {first,full,reused,cleared:!shearPieces.length&&!shearBank};
  })()`);
  assert.equal(r.first,2);assert.equal(r.full,16);assert.ok(r.reused&&r.cleared);
});
test('a heavy strike staggers the losses and a second hit in the same band adds none',()=>{
  const b=forge(false);
  const r=b.run(`(()=>{
    const s=testShip(0);s.hp=30;
    updateHullDamage(s,2);leakHullDust(s,2.05);
    const first=shearPieces.length;
    for(let i=1;i<=6;i++){simFrame++;leakHullDust(s,2+i*.25);}
    const count=shearPieces.length;
    updateHullDamage(s,4);leakHullDust(s,4.2);
    return {first,count,expected:Math.min(record.panels.length,3),repeat:shearPieces.length,
      unique:new Set(shearPieces.map(p=>p.t0)).size};
  })()`);
  assert.equal(r.first,1);assert.equal(r.count,r.expected);assert.equal(r.repeat,r.count);assert.equal(r.unique,r.count);
});
