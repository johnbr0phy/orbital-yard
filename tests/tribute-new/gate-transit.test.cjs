const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

const setup=`
  warT0=1;
  const s={id:0,race:7,x:30420,y:5300,z:-8112,yaw:.65,pitch:-.41,roll:.32,
    slen:120,nose:60,delay:1,vao:true,arr:false,hero:true,grace:true,
    meta:{klass:'TRANSIT',beam:85,height:130},exhaust:[[-56,1,2,1]]};
  ships=[s];
`;

test('the incoming bow meets its predicted mouth and the moving hull clears it before combat',()=>{
  const b=loadBattle();
  for(const race of [7,8,9,12,17,21,24,25]){
    const r=b.run(`(()=>{
      ${setup}
      s.race=${race};
      const p=[s.x,s.y,s.z],preview=cinemaPosition(s,1.9);
      s.arr=true;arrivalEffect(s,2);
      const g=s.gate,plane=JSON.stringify(g),start=cinemaPosition(s,2);
      const along=q=>V.dot(g.f,V.sub(q,g.center));
      const nose=along(start)+s.nose;
      let last=along(start),monotone=true;
      for(let i=1;i<=85;i++){
        [s.x,s.y,s.z]=V.add(p,V.mul(g.f,i*.24));
        const visible=cinemaPosition(s,2+i*.01);
        monotone=monotone&&along(visible)>last;last=along(visible);
      }
      const end=cinemaPosition(s,2.85),before=cinemaPosition(s,2.85-1e-5);
      return {prediction:V.len(V.sub(start,preview)),nose,monotone,stern:along(end)-s.nose,
        error:V.len(V.sub(end,[s.x,s.y,s.z])),residual:V.len(V.sub(end,before)),
        fixed:plane===JSON.stringify(g),after:driveCenter(s,3)===s};
    })()`);
    assert.ok(r.prediction<1e-8&&r.nose>0&&r.nose<5&&r.monotone,JSON.stringify({race,...r}));
    assert.ok(r.stern>0&&r.error===0&&r.residual<1e-6&&r.fixed&&r.after,JSON.stringify({race,...r}));
  }
});

test('colour and shadow draws clip to the same plane and clear it for the next hull',()=>{
  const b=loadBattle();
  b.start(7,6,42,12);
  const r=b.run(`(()=>{
    endIntro();warT0=0;warClock.setRate(0);battleTime=2.2;watchMode='free';
    const s=ships.find(s=>s.race===7&&s.hulls);
    Object.assign(s,{arr:true,delay:2,x:10,y:11,z:12,yaw:.53,pitch:.2,roll:.18,bodyQ:null});
    for(const other of ships)if(other!==s)other.vao=null;
    arrivalEffect(s,2);
    gl.drawingBufferWidth=800;gl.checkFramebufferStatus=()=>gl.FRAMEBUFFER_COMPLETE;
    Object.assign(cam,{ex:0,ey:0,ez:2*s.slen});
    const shadow=shadowTargets().u,colour=[],depth=[],reveal=[];
    gl.uniform4f=(loc,...v)=>{if(loc===SU.gatePlane)colour.push(v);if(loc===shadow.gatePlane)depth.push(v);};
    gl.uniform1f=(loc,v)=>{if(loc===SU.inz)reveal.push(v);};
    sphereVis=()=>true;frame(1000);
    return {colour,depth,reveal,forward:s.gate.f.map(x=>x/s.slen)};
  })()`);
  assert.deepEqual(r.colour,r.depth);
  assert.equal(r.colour.length,2);
  assert.ok(r.colour[0].slice(0,3).every((x,i)=>Math.abs(x-r.forward[i])<1e-9));
  assert.ok(r.colour[0][3]<0&&r.colour[0][3]>-.5);
  assert.ok(r.colour[1].every(x=>x===0));
  assert.equal(r.reveal[0],1,'never dissolve a physically clipped hull');
});

test('drive history starts outside the mouth and replay uses recorded time, independent of live grace',()=>{
  const b=loadBattle();
  const r=b.run(`(()=>{
    ${setup}
    s.arr=true;arrivalEffect(s,2);simFrame=TRAIL.every;
    const live=cinemaPosition(s,2.32);
    s.trail={count:4};stepTrails(2.32);const clear=!s.trail;
    stepTrails(2.9);const after=s.trail?.count;
    s.grace=false;replayState={t:2.32};
    return {same:V.len(V.sub(live,cinemaPosition(s,replayState.t)))<1e-8,
      hidden:!driveVisible(s,2.32),clear,after};
  })()`);
  assert.ok(r.same&&r.hidden&&r.clear&&r.after===1,JSON.stringify(r));
});

test('carrier launches and reduced motion do not trigger gate travel',()=>{
  for(const reducedMotion of [false,true]){
    const b=loadBattle({reducedMotion});
    const r=b.run(`(()=>{
      ${setup}
      if(reducedMotion){s.arr=true;arrivalEffect(s,2);}
      else {s.arr=true;s.delay=-4;s.deckRun={mode:'launch'};}
      return !s.gate&&!crossingGate(s,2.16)&&driveVisible(s,2.16);
    })()`);
    assert.ok(r);
  }
});
