const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

// Capture the actual instance upload. The headless harness doesn't shade pixels.
const setup=`
  warT0=1;rtH=720;cam.ex=0;cam.ey=0;cam.ez=450;
  const ship={id:0,race:6,hero:true,vao:true,slen:110,x:315,y:15,z:10,
    yaw:.23,pitch:.11,roll:.16,delay:1,arr:false};
  ships=[ship];sphereVis=()=>true;
  let draws=0,instances=0,upload;
  gl.bufferData=(_,data)=>{upload=Array.from(data)};
  gl.drawArraysInstanced=(mode,first,count,n)=>{draws++;instances=n};
`;

test('hyperspace anticipates the scheduled crossing and follows the rendered, banked hull',()=>{
  const b=loadBattle();
  const result=b.run(`(()=>{
    ${setup}
    drawHyperspace(1.5,[]);
    const before=draws;
    drawHyperspace(1.82,[]);
    const approach=upload;
    ship.arr=true;arrivalEffect(ship,2);
    ship.yaw+=.57;ship.roll-=.45;ship.pitch+=.32;ship.x+=20;
    drawHyperspace(2.16,[]);
    const expected=cinemaPosition(ship,2.16),axes=hullAxes(ship,xPose(ship,2.16));
    drawHyperspace(3,[]);
    return {before,approach,draws,instances,upload,axes,expected,flashes:flashes.length};
  })()`);
  assert.equal(result.before,0);
  assert.equal(result.draws,2);
  assert.equal(result.instances,1);
  assert.equal(result.flashes,0,'no additional faction flash ahead of the moving hull');
  assert.ok(result.approach[3]<0&&result.upload[3]>0);
  assert.ok(result.upload.every(Number.isFinite));
  for(const [row,vector] of [result.expected,...result.axes].entries()){
    for(let i=0;i<3;i++)assert.ok(Math.abs(result.upload[row*4+i]-vector[i])<1e-4);
  }
});

test('hidden hulls, other arrival styles and replay never produce phantom jumps',()=>{
  const b=loadBattle();
  const draws=b.run(`(()=>{
    ${setup}
    for(const state of [{dead:true},{jumped:true},{reliefPending:true},{vao:null},{cloaked:true},
      {cloakAmt:.2},{race:7},{race:8},{race:12},{race:22}]){
      ships=[{...ship,...state}];drawHyperspace(1.96,[]);
    }
    ships=[ship];pilotId=0;drawHyperspace(2,[]);
    pilotId=null;replayState={};drawHyperspace(2,[]);
    replayState=null;sphereVis=()=>false;drawHyperspace(2,[]);
    return draws;
  })()`);
  assert.equal(draws,0);
});

test('simultaneous hyperspace and warp arrivals share a bounded draw on desktop and touch',()=>{
  for(const coarse of [false,true]){
    const b=loadBattle({coarse});
    const result=b.run(`(()=>{
      ${setup}
      ships=Array.from({length:600},(_,id)=>({...ship,id,race:[5,6,11][id%3]}));
      sel=597;ships[sel].y=307;
      drawHyperspace(2.05,[]);
      return {draws,instances,upload};
    })()`);
    assert.equal(result.draws,1);
    assert.equal(result.instances,coarse?12:40);
    assert.equal(result.upload.length,result.instances*20);
    assert.ok(result.upload.every(Number.isFinite));
    assert.equal(result.upload[1],307,'reserve a slot for the camera subject');
    assert.notDeepEqual(result.upload.slice(16,19),result.upload.slice(56,59));
    assert.ok(result.upload[77]>result.upload[78],'Klingon warp keeps its green tint');
  }
});
