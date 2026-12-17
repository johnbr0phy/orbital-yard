const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');
const {loadForge} = require('../../scripts/variety-lib.cjs');

test('seven Panspecific classes keep both hems on a single open sheet at both resolutions', () => {
  const {worker} = loadForge(require('node:path').join(__dirname,'../..'), {fast:true});
  for(let type=0;type<7;type++){
    const {parts,bb} = worker.buildExtraClass(27,42,type,type===6);
    const sails=parts.filter(p=>p.silk);
    assert.equal(sails.length,2);
    for(const sail of sails){
      const tris=(sail.sec.length-1)*(sail.sec[0].pts.length-1)*2;
      for(const q of [.12,.65]){
        const mesh=worker.shipMeshQ({parts:[sail],bb,cutList:[]},q);
        assert.equal(mesh.tris,q<.18?tris/4:tris);
        assert.equal(Math.min(...mesh.bio),32);
        assert.equal(Math.max(...mesh.bio),128);
        assert.ok(mesh.t.every(Number.isFinite));
        for(let j=0;j<mesh.bio.length;j+=3){
          const [a,b,c]=mesh.bio.subarray(j,j+3);
          assert.ok(Math.max(a,b,c)-Math.min(a,b,c)<=16,'sheet closes across opposite hems');
        }
      }
    }
  }
});

test('a silk wing reefs aft and cups around a fixed keel, independently of its neighbours', () => {
  const b=loadBattle();
  const sample=b.run(`(()=>{
    const s={race:27,slen:100,wf:0},wing=[0,6,100];
    const span=[0,0,0];
    for(let i=0;i<3;i++){
      const v=Array.from({length:400},(_,j)=>animatedMount(s,wing,j/30)[i]);
      span[i]=Math.max(...v)-Math.min(...v);
    }
    return {span,core: animatedMount(s,[42,1,0],2.5),
      phase:Math.abs(animatedMount(s,wing,0)[0]-animatedMount({...s,wf:3},wing,0)[0])};
  })()`);
  assert.deepEqual(Array.from(sample.core),[42,1,0]);
  assert.ok(sample.span.every(x=>x>25),JSON.stringify(sample));
  assert.ok(sample.phase>20);
});

test('the distant Panspecific mesh uses the same fold phase and scale as the shadow and close hull',()=>{
  const b=loadBattle();
  const result=b.run(`(()=>{
    const s={race:27,slen:850,wf:2.4,x:0,y:0,z:0,yaw:0,seed:12,meta:{klass:'CONCORD ARK'}};
    const now=6.2,far=distantShips();
    registerDistantHull(s,{v:new Float32Array(9),i:new Uint32Array([0,1,2])});
    s.farHull.members.push(s);far.count=1;
    let pose;
    gl.uniform4f=(key,...args)=>{if(key==='anim')pose=args;};
    hullPoseUniforms(s,now,{anim:'anim'});
    drawDistantShips(new Float32Array(16),now);
    return {near:[pose[1]+now*pose[3],-pose[2]],far:Array.from(far.data.slice(13,15))};
  })()`);
  assert.ok(result.near[1]<0&&result.near.every((v,i)=>Math.abs(result.far[i]-v)<1e-5));
});
