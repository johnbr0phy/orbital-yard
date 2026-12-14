const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('the YT-1300 sweeps one attached, tapering sheet through a bank and reverse drift',()=>{
  const b=loadBattle();
  const runs=b.run(`(()=>{
    const s={id:1,race:6,hero:true,slen:34.75,exhaust:buildRebelHero().exhaust,vao:true,arr:true,
      x:0,y:0,z:0,yaw:0,v:180,engineBurn:1};
    ships=[s];rtH=844;cam.ex=-85;cam.ey=20;cam.ez=12;sphereVis=()=>true;
    let size=0,draws=0;
    gl.drawArrays=(_,first,n)=>{size=n*8;draws++};
    return [180,0,-90].map(v=>{
      s.trail=null;
      for(let i=0;i<=12;i++){
        s.x=(i-12)*v*.1;s.yaw=.035*i;s.pitch=.018*i;s.roll=.13*i;
        simFrame=i*TRAIL.every;stepTrails(i*.1);
      }
      // The live pose has moved since the last fixed-step sample.
      s.x+=v/60;s.roll+=.15;s.yaw+=.025;
      const now=1.2+1/60;
      size=draws=0;drawTrails(now,[]);
      return {draws,vertices:trailVertices.slice(0,size),f:drivePose(s,now).axes[0],
        ports:s.exhaust.map(port=>gunWorld(s,port,now))};
    });
  })()`);
  for(const [index,{draws,vertices:v,f,ports}] of runs.entries()){
    assert.equal(draws,1);
    assert.equal(ports.length,9);
    const pair=16,strip=pair*(ports.length+1);
    assert.ok(v.length>=strip-pair&&v.every(Number.isFinite));
    assert.equal((v.length+pair)%strip,0,'whole strips with degenerate joins');
    let span=Infinity;
    for(let i=0;i<v.length;i+=strip){
      for(let j=0;j<ports.length;j++){
        const a=i+pair*j,b=a+8;
        const ref=i?v.subarray(b-strip,b-strip+3):ports[j];
        for(let k=0;k<3;k++)assert.ok(Math.abs(v[a+k]-ref[k])<1e-4,'no gap at the rim or between rows');
        assert.ok(f.reduce((d,x,k)=>d+x*(v[a+k]-v[b+k]),0)>0,'each outlet vents aft');
        assert.ok(v[a+3]>=5&&v[a+3]<=7&&v[b+4]>v[a+4],'one continuous fading sheet');
      }
      const left=i+8,right=left+pair*(ports.length-1);
      const width=Math.hypot(...[0,1,2].map(k=>v[left+k]-v[right+k]));
      assert.ok(width<span);span=width;
    }
    assert.equal(v.at(-4),1,'the tail fades to zero');
    const tail=v.length-pair*4-8;
    const length=f.reduce((d,x,k)=>d+x*(ports[4][k]-v[tail+k]),0);
    assert.ok(index===0?length>15&&length<40:length<10,'short burn when drifting or braking');
  }
});
