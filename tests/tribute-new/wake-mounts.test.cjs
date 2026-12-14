const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {loadForge} = require('../../scripts/variety-lib.cjs');

// Exercise the batch worker with real meshes, including refits, scale and centring.
const F = loadForge(path.join(__dirname, '../..'), {fast:true});
function forge(f, seed, band = 0) {
  return F.forge({id:0, f, seed, band}).out;
}
function distanceToSkin(mesh, point) {
  // Independent closest-point check on the triangles actually sent to WebGL.
  const triangles = new Float32Array(3*mesh.i.length);
  for (let k=0;k<mesh.i.length;k++) {
    const offset = 3*mesh.i[k];
    triangles.set(mesh.v.subarray(offset,offset+3),k*3);
  }
  const xyz = point.slice(0,3);
  const nearest = F.worker.attachmentSurface(triangles, xyz);
  return Math.hypot(...xyz.map((x,i) => x-nearest[i]));
}

test('off-axis pods, recessed throats and refitted banks retain their outlets at both detail levels', () => {
  for (const [f,seed,count,band] of [
    [5,2654435803,2], [5,2027808494,4], [5,1401181185,2], [5,3668340029,2],
    [6,3428989637,4], [9,3668340029,4], [9,42,4], [10,2027808494,2], [13,1161830793,3], [22,2563011936,12,2]
  ]) {
    const rec = forge(f,seed,band), name = rec.meta.klass;
    assert.equal(rec.exhaust.length,count,name);
    assert.equal(rec.wakePort,null,name);
    for (const port of rec.exhaust) {
      assert.ok(port[0]<0 && port[3]>0 && port.every(Number.isFinite),name);
      // The centre of an open bell can be empty up to the radius of its rim.
      for (const mesh of [rec.mesh,rec.low]) assert.ok(distanceToSkin(mesh,port)<=port[3]+1e-5,name);
    }
  }
});

test('untagged small hulls leave a wake on their stern skin without a mechanical burn', () => {
  for (const [f,seed] of [[1,387276959],[2,1161830793],[8,2415085411],[21,2027808494]]) {
    const rec = forge(f,seed), p = rec.wakePort, name = rec.meta.klass;
    assert.equal(rec.exhaust.length,0,name);
    assert.ok(p && p[0]<0 && p[3]>0 && p.every(Number.isFinite),name);
    assert.ok(distanceToSkin(rec.mesh,p)<1e-5,name);
  }
});

test('an animated outlet moves exactly like the same hull point regardless of plume width', () => {
  assert.ok(F.page.run(`(()=>{
    const s={race:8,slen:20,wf:1.23},point=[-8,2,3];
    const skin=animatedMount(s,point,4.5),outlet=animatedMount(s,[...point,2.6],4.5);
    return skin.every((v,i)=>Math.abs(v-outlet[i])<1e-10);
  })()`));
});

test('the worker mount reaches the live wake and follows a turning hull without lighting an engine', () => {
  F.page.context.record = forge(8,2415085411);
  const result = F.page.run(`(()=>{
    const s={id:0,side:0,race:8,x:2,y:3,z:-7,yaw:1.1,roll:.31,pitch:.2,v:42,arr:true,delay:0,wf:.1};
    warT0=0;ships=[s];onWorkerMsg({data:{genId,out:[record]}});
    simFrame=TRAIL.every;stepTrails(5);
    s.x+=4;s.yaw+=.3;simFrame+=TRAIL.every;stepTrails(5.1);
    const expected=gunWorld(s,record.wakePort.slice(0,3),5.1);
    const start=s.trail.stride+2;
    return {ports:s.trail.ports.length,glow:appendEngineBurns(5.1,[],0),
      error:Math.hypot(...expected.map((v,i)=>v-s.trail.data[start+i]))};
  })()`);
  assert.equal(result.ports,1);
  assert.equal(result.glow,0);
  assert.ok(result.error<1e-5);
});
