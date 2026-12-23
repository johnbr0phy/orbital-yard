const test=require('node:test'),assert=require('node:assert/strict');
const PX=require('../../armada-post-new.js');
const {loadBattle}=require('./headless-battle.cjs');

function pipeline(tier){
  const gl=loadBattle().run('gl'),blits=[];
  gl.MAX_SAMPLES=3;gl.ACTIVE_UNIFORMS=2;gl.DEPTH_BUFFER_BIT=256;
  gl.getParameter=()=>4;gl.getExtension=()=>true;gl.checkFramebufferStatus=()=>gl.FRAMEBUFFER_COMPLETE;
  gl.getProgramParameter=(_,p)=>p===gl.ACTIVE_UNIFORMS?0:true;
  gl.blitFramebuffer=(...a)=>blits.push(a);
  const post=PX.create(gl,{width:1280,height:720});
  post.settings.tier=tier;post.resize(1,tier);post.begin();
  return {post,depthCopies:()=>blits.filter(a=>a[8]===256).length};
}
// Looking down -z: clip w is the distance in front of the camera.
const ahead=[1,0,0,0, 0,1,0,0, 0,0,-1,-1, 0,0,0,0],tan=[.84,.47];

test('contact shading costs nothing on Low and one depth copy above it',()=>{
  for(const tier of PX.ORDER){
    const {post,depthCopies}=pipeline(tier);post.occlude(ahead,tan);
    assert.equal(depthCopies(),tier==='low'?0:1);
    assert.equal(!!post.sceneDepth,tier!=='low');
  }
});

test('sun shafts follow the star, fade past the frame edge and stop behind the camera',()=>{
  const {post}=pipeline('high'),look=sun=>{post.sky.sun=sun;post.occlude(ahead,tan);return post.sunAt;};
  assert.deepEqual(look([0,0,-1]),[.5,.5,1]);
  const edge=look([1,0,-1]);assert.ok(edge[2]>0&&edge[2]<1);
  assert.equal(look([1.3,0,-1]),null);
  assert.equal(look([0,0,1]),null);
});

test('a page that stops asking for depth does not keep the last frame of it',()=>{
  const {post}=pipeline('high');post.occlude(ahead,tan);post.end(.016,1);
  assert.equal(post.sceneDepth,null);
});

test('depth lighting rests at the lowest render scale and returns after recovery',()=>{
  const b=loadBattle({modules:true});
  const run=(fps,from,to)=>b.run(`fpsA=${fps};for(let w=${from};w<=${to};w++)adjustRenderScale(w);depthLightResting`);
  b.run("image={};qualityTier='medium';quality=PX.TIERS.medium;renderScale=1;resolutionCheck=0;scaleRaiseAt=0;");
  assert.equal(run(60,1,3),false);
  assert.equal(run(12,4,20),true);
  assert.equal(run(60,21,60),false);
});
