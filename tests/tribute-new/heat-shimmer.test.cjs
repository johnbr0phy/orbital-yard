const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
const PX=require('../../armada-post-new.js');

function setup(){
  const b=loadBattle({width:390,height:844,coarse:true});
  b.run(`
    const ship={id:1,race:6,hero:true,slen:34.75,exhaust:buildRebelHero().exhaust,vao:true,arr:true,
      x:0,y:0,z:0,yaw:0,v:180,engineBurn:1};
    Object.assign(cam,{ex:-100,ey:24,ez:0,yaw:0,pitch:-.24});
    ships=[ship];warT0=0;
    const matrix=mat(),planes=frustumPlanes(matrix);
  `);
  return b;
}

test('each jet projects from its rolling outlet and refracts only along the aft axis',()=>{
  const b=setup();
  for(const roll of [0,.6,1.4]){
    const data=b.run(`(()=>{
      Object.assign(ship,{roll:${roll},yaw:${roll}*.18,pitch:${roll}*.1});
      const area=heatFootprint(ship,ship,12,matrix,390,844,352);
      const f=drivePose(ship,12).axes[0];
      function project(p){
        const m=matrix,axis=i=>p.reduce((a,x,k)=>a+x*m[k*4+i],m[12+i]);
        return [(1+axis(0)/axis(3))*195,(1+axis(1)/axis(3))*422];
      }
      return {area,jets:Array.from(heatJets),ends:ship.exhaust.map(p=>{
        const start=gunWorld(ship,p,12);
        return [...project(start),...project(start.map((x,i)=>x-f[i]*5))];
      })};
    })()`);
    assert.equal(data.area.count,9);
    data.ends.forEach(([x,y,a,b],i)=>{
      const [u,v,r,s]=data.jets.slice(i*4,i*4+4);
      assert.ok(Math.hypot(x-u,y-v)<.001);
      assert.ok((a-x)*(r-u)+(b-y)*(s-v)>0);
      assert.ok(Math.abs((a-x)*(s-v)-(b-y)*(r-u))<.01);
    });
  }
});

test('mobile heat reuses one bounded scene copy and skips hidden or distant engines',()=>{
  const b=setup();
  const result=b.run(`(()=>{
    let allocations=0,draws=0;
    const rects=[];
    gl.texImage2D=()=>allocations++;
    gl.copyTexSubImage2D=(target,l,u,v,x,y,w,h)=>rects.push({x,y,w,h});
    gl.drawArraysInstanced=()=>draws++;
    for(const bad of [{dead:true},{cloaked:true},{grace:true},{x:10000},{z:1000},{x:-400},{exhaust:[]}]){
      ships=[{...ship,...bad}];drawEngineHeat(12,matrix,planes,null);
    }
    const hidden=draws;
    ships=Array.from({length:8},(_,i)=>({...ship,id:i+1,z:i,exhaust:[[-10,0,0,4]]}));
    for(let frame=0;frame<2;frame++)drawEngineHeat(12+frame,matrix,planes,null);
    return {hidden,allocations,draws,rects};
  })()`);
  assert.equal(result.hidden,0);
  assert.equal(result.allocations,1);
  assert.equal(result.draws,4);
  assert.equal(result.rects.length,4);
  for(const {x,y,w,h} of result.rects){
    assert.ok(w<=352&&h<=352&&w>0&&h>0);
    assert.ok(x>=0&&y>=0&&x+w<=390&&y+h<=844);
  }
});

test('MSAA borrows the existing resolve target and restores the scene framebuffer',()=>{
  const gl=setup().run('gl'),blits=[],targets=[];
  gl.MAX_SAMPLES=3;gl.ACTIVE_UNIFORMS=2;
  gl.getParameter=()=>4;gl.getExtension=()=>true;gl.checkFramebufferStatus=()=>gl.FRAMEBUFFER_COMPLETE;
  gl.getProgramParameter=(_,p)=>p===gl.ACTIVE_UNIFORMS?0:true;
  gl.blitFramebuffer=(...args)=>blits.push(args.slice(0,8));
  gl.bindFramebuffer=(_,target)=>targets.push(target);
  const post=PX.create(gl,{width:1024,height:768});
  post.resize(1,'high');post.begin();
  const scene=targets.at(-1);
  assert.ok(post.resolveRegion(30,100,200,150));
  assert.deepEqual(blits,[[30,100,230,250,30,100,230,250]]);
  assert.equal(targets.at(-1),scene);
  post.resize(1,'low');post.begin();
  assert.equal(post.resolveRegion(30,100,200,150),null);
  assert.equal(blits.length,1);
});
