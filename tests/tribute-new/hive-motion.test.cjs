const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('hive organisms breathe, work their jaws and scythes, and propagate a stroke toward the tail',()=>{
  const b=loadBattle();
  const r=b.run(`(()=>{
    const s={race:21,slen:100,wf:.81};
    const samples=Array.from({length:301},(_,i)=>i/30);
    const range=f=>{const values=samples.map(f);return Math.max(...values)-Math.min(...values);};
    const span=(p,i)=>range(t=>animatedMount(s,p,t)[i]);
    const jaw=range(t=>animatedMount(s,[42,3,0],t)[1]-animatedMount(s,[42,-8,0],t)[1]);
    const grip=range(t=>animatedMount(s,[49,0,14],t)[2]-animatedMount(s,[49,0,-14],t)[2]);
    // Correlate a bend at the root with the same bend later at the tip.
    let forward=0,back=0;
    for(const t of samples){
      const root=animatedMount(s,[-36,0,0],t)[2];
      forward+=root*animatedMount(s,[-45,0,0],t+.4)[2];
      back+=root*animatedMount(s,[-45,0,0],t-.4)[2];
    }
    return {jaw,grip,forward,back,ribs:span([0,-10,9],1),tail:span([-49,0,0],2),
      phase:range(t=>animatedMount(s,[-49,0,0],t)[2]-animatedMount({...s,wf:2},[-49,0,0],t)[2])};
  })()`);
  assert.ok(r.jaw>3 && r.grip>9 && r.ribs>1 && r.tail>7 && r.phase>5,JSON.stringify(r));
  assert.ok(r.forward>0 && r.back<0,JSON.stringify(r));
});

test('spore volleys flare the mandibles smoothly and settle to the idle motion',()=>{
  const b=loadBattle();
  const r=b.run(`(()=>{
    const s={race:21,slen:100,wf:2},p=[42,-8,0];
    function flare(t){return animatedMount(s,p,t)[1]-animatedMount({...s,lastFire:1},p,t)[1];}
    return [flare(.98),flare(1),flare(1.001),flare(1.11),flare(1.35),flare(1.57)];
  })()`);
  assert.equal(r[0],0);assert.equal(r[1],0);assert.ok(r[2]<.002);
  assert.ok(r[3]>2 && r[4]>0 && r[4]<r[3]);assert.equal(r[5],0);
});

test('instanced organisms carry the live hull phase, scale and strike through detail changes',()=>{
  const b=loadBattle();
  const r=b.run(`(()=>{
    const s={race:21,slen:1300,wf:2.4,lastFire:4,x:0,y:0,z:0,yaw:0,seed:0,meta:{klass:'HIVE'}};
    const now=4.09,m=new Float32Array(16),far=distantShips();
    registerDistantHull(s,{v:new Float32Array(9),i:new Uint32Array([0,1,2])});
    s.farHull.members.push(s);far.count=1;
    let pose;
    gl.uniform4f=(key,...a)=>{if(key==='anim')pose=a;};
    hullPoseUniforms(s,now,{anim:'anim'});
    drawDistantShips(m,now);
    const close=[pose[1]+now*pose[3],pose[2],pose[0]-5],distant=Array.from(far.data.slice(13,16));
    s.race=5;drawDistantShips(m,now);
    return {close,distant,rigid:far.data[14]};
  })()`);
  assert.ok(r.close[2]>.5 && r.close.every((v,i)=>Math.abs(v-r.distant[i])<1e-5),JSON.stringify(r));
  assert.equal(r.rigid,0);
});
