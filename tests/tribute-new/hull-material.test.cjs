const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('the hull tile stays flat in its coarsest mip and carries interrupted deck lights',()=>{
  const {size,pixels}=loadBattle().run('hullPlateMap()');
  let slopeX=0,slopeY=0,energy=0,lit=0,gaps=0;
  for(let i=0;i<pixels.length;i+=4){
    slopeX+=pixels[i+1]-128;
    slopeY+=pixels[i+2]-128;
    energy+=pixels[i+3];
  }
  // Averaging the whole tile must not tilt distant hulls or flood them with light.
  assert.equal(slopeX,0);
  assert.equal(slopeY,0);
  assert.ok(energy/(size*size*255)<.01);
  const start=size*(size/2+6);
  for(let x=0;x<size;x++){
    const i=4*(start+x)+3;
    if(pixels[i])lit++;
    else if(x&&pixels[i-4])gaps++;
  }
  assert.ok(lit>size*.05&&lit<size*.5);
  assert.ok(gaps>10);
});

test('all frames share a single mipmapped hull texture',()=>{
  const b=loadBattle(),gl=b.run('gl');
  let uploads=0,mips=0;
  gl.texImage2D=()=>uploads++;
  gl.generateMipmap=()=>mips++;
  b.run('for(let frame=0;frame<60;frame++)bindHullPlates()');
  assert.equal(uploads,1);
  assert.equal(mips,1);
});
