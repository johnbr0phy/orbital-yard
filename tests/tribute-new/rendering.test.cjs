const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
test('packed reusable laser geometry matches the original ribbon',()=>{
 const b=loadBattle();
 for(const pair of [[[0,0,0],[100,3,20]],[[4,6,8],[4,90,8]],[[0,0,0],[0,0,0]]]){
 const r=b.run(`(()=>{const [a,z]=${JSON.stringify(pair)},out=new Float32Array(18);writeWeaponRibbon(out,0,a,z,2);return {packed:Array.from(out),reference:weaponRibbon(a,z,2)};})()`);
 assert.ok(r.packed.every((v,i)=>Number.isFinite(v)&&Math.abs(v-r.reference[i])<1e-4));
 }
});
test('laser buffers are reused across frames after capacity is established',()=>{
 const b=loadBattle();b.run(`beams=[];tracers=[{energy:true,x:20,y:0,z:0,vx:800,vy:0,vz:0,t0:0,width:1,col:[0,1,0]}];drawCoherentWeapons(1);var first=coherentGroups.get('0,1,0').outer;drawCoherentWeapons(1.1);`);
 assert.ok(b.run("coherentGroups.get('0,1,0').outer===first&&coherentGroups.get('0,1,0').count===18"));
});
test('high-density and large screens stay within the render pixel budget',()=>{
 const b=loadBattle();for(const [w,h,ratio] of [[1440,900,2],[2560,1440,2],[3840,2160,2],[800,600,1]]){const d=b.run(`renderPixelRatio(${w},${h},${ratio})`);assert.ok(w*h*d*d<=2400001&&d<=ratio&&d<=1.5);}
});
test('armour relief is reproducible and light comes from sparse ports',()=>{
 const b=loadBattle(),{size,pixels}=b.run('hullPlateMap()');
 assert.equal(pixels.length,size*size*4);
 assert.deepEqual(pixels,b.run('hullPlateMap().pixels'));
 let ports=0,recesses=0,bevels=0;
 for(let i=0;i<pixels.length;i+=4){
   if(pixels[i]<100)recesses++;
   if(pixels[i+1]!==128||pixels[i+2]!==128)bevels++;
   if(pixels[i+3]>0)ports++;
 }
 assert.ok(ports>0&&ports<size*size*.02);
 assert.ok(recesses>ports&&bevels>ports);
});
test('foreground lights favour close strikes and clear spare slots between frames',()=>{
 const b=loadBattle();
 const a=b.run(`(()=>{
   cam.ex=cam.ey=cam.ez=0;
   flashes=[10,80,55,6000].map(x=>({x,y:0,z:0,t0:1,size:x===6000?100:20,c:16}));
   const lights=explosionLights(1);
   return [lights.pos[0],lights.pos[4],lights.pos[8]];
 })()`);
 assert.deepEqual([...a],[10,55,80]);
 assert.ok(b.run('explosionLights(2).pos.every(x=>x===0)'));
});
test('foreground shadow tiles are independent and bounded by the selected tier',()=>{
 const b=loadBattle({modules:true});
 b.run(`gl.drawingBufferWidth=800; gl.checkFramebufferStatus=()=>gl.FRAMEBUFFER_COMPLETE;
  warT0=0;cam.ex=cam.ey=cam.ez=0;
  ships=Array.from({length:8},(_,id)=>({id,vao:{},icount:3,delay:0,slen:50,race:0,meta:{beam:16,height:12},x:40+id,y:0,z:0,yaw:0}));
  var planes=Array.from({length:6},()=>[0,0,0,100]);
  qualityTier='ultra';drawHullShadows(4,planes);`);
 assert.equal(b.run('hullShadowMap.tiles.size'),4);
 assert.equal(b.run('new Set(Array.from(hullShadowMap.tiles.values(),a=>a.slice(0,2).join())).size'),4);
 assert.ok(b.run('hullShadowMap.axes.every(Number.isFinite)'));
 assert.equal(b.run("qualityTier='low';drawHullShadows(5,planes);hullShadowMap.tiles.size"),1);
 assert.equal(b.run('ships=[];drawHullShadows(6,planes);hullShadowMap.tiles.size'),0);
});
