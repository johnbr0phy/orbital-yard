const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

test('impact centres move with banked deflectors, and expire after the front fades',()=>{
 const b=loadBattle();
 const result=b.run(`(()=>{
   const s={id:0,hero:true,vao:{},race:6,arr:true,delay:0,slen:34.75,exY:4,exZ:13,x:10,y:43,z:-550,yaw:1,roll:.3};
   ships=[s];warT0=0;
   const hit=gunWorld(s,[0,3,0],10,true),f=shieldEffect(s,hit,10,true);
   s.yaw+=1.6;s.roll+=1;s.z+=20;
   const p=flashPosition(f,10.18),q=gunWorld(s,[0,s.shieldRadii[1],0],10.18,true);
   const gap=V.len(V.sub(p,q)),repeat=shieldEffect(s,q,10.03);
   return {gap,life:effectLife(f.c),repeat:!!repeat,stored:f.hull===0&&f.hard&&flashes[0]===f};
 })()`);
 assert.ok(result.gap<1e-6&&!result.repeat&&result.stored);
 assert.equal(result.life,.55);
});
test('both field geometries contain the corners, with no field on unshielded creatures',()=>{
 const b=loadBattle();
 assert.ok(b.run(`[10,12,6,23].every(race=>{
   const s={race,slen:80,meta:{beam:32,height:12}},v=[-40,-6,16,40,6,-16];
   const r=shieldBounds(s,v),power=race===12?4:2;
   return r.every(Number.isFinite)&&r.reduce((sum,x,i)=>sum+(v[i]/x)**power,0)<1;
 })&&!hasDeflector({race:21})&&!hasDeflector({race:5,slen:10})`));
});
test('a storm uses one capped batch and skips dead, invisible and expired hits',()=>{
 const b=loadBattle();
 const res=b.run(`(()=>{
   warT0=0;deflectors=makeDeflectors();sphereVis=()=>true;rtH=844;
   cam.ex=0;cam.ey=18;cam.ez=600;
   ships=Array.from({length:40},(_,id)=>({id,side:0,vao:true,race:10,slen:67,x:id*8,y:0,z:0,yaw:id/40,arr:true}));
   for(const s of ships)shieldEffect(s,[s.x,4,0],6,true);
   const calls=[];gl.drawElementsInstanced=(a,b,c,d,n)=>calls.push(n);
   drawShields(6.2,[],[],[]);const finite=deflectors.data.every(Number.isFinite);
   drawShields(6.6,[],[],[]);for(const s of ships)s.dead=true;
   drawShields(6.1,[],[],[]);return {calls,cap:modestBlasts()?7:16,finite};
 })()`);
 assert.deepEqual(Array.from(res.calls),[res.cap]);assert.ok(res.finite);
});

test('a capital strike follows the remaining plating, without a shell across the flight path',()=>{
 const b=loadBattle();
 const r=b.run(`(()=>{
   const s={id:0,arr:true,vao:true,race:5,slen:620,x:10,y:72,z:-150,yaw:1,roll:.12,exY:43,exZ:126,delay:0};
   ships=[s];warT0=0;
   s.fireHull={v:[-100,6,-20, 100,6,-20, 0,6,64, -100,9,-20, 100,9,-20, 0,9,64],i:[0,1,2,3,4,5],
    root:{lo:[-100,6,-20],hi:[100,9,64],ids:[0,1]}};
   s.shearSkin={shed:[{start:3,count:3}]};
   const f=shieldEffect(s,gunWorld(s,[5,38,12],1),1,true);
   s.yaw=-.9;s.roll=1.6;s.x+=30;
   const err=V.len(V.sub(flashPosition(f,1.22),gunWorld(s,[5,6,12],1.22)));
   collectFields(1.22);paintField(s,1.22);
   let shells=0;gl.drawElementsInstanced=()=>shells++;deflectors=makeDeflectors();
   sphereVis=()=>true;s.shieldRadii=shieldBounds(s);drawShields(1.22,[],[],[]);
   return {err,shells,depth:fieldData[1]*s.slen,t:fieldData[3],second:fieldData[7]};
 })()`);
 assert.ok(r.err<1e-6 && Math.abs(r.depth-6)<1e-6);
 assert.equal(r.shells,0);assert.equal(r.second,0);assert.ok(Math.abs(r.t-1.4)<1e-5);
});

test('overlapping fields keep the last two contacts per hull through replay, rewind and expiry',()=>{
 const b=loadBattle();
 const r=b.run(`(()=>{
   const s={id:2,race:12,slen:420,arr:true,vao:true,x:0,y:0,z:0,yaw:0};
   const other={...s,id:3};ships=[null,null,s,other];warT0=0;
   const hits=[1,1.12,1.24,1.36].map((t,i)=>shieldEffect(s,[i*30,44,0],t,true));
   const q=shieldEffect(other,[0,0,0],1.25,false);
   flashes=[hits[3],hits[0],q,hits[2],hits[1]].map(f=>({...f}));
   collectFields(1.4);paintField(s,1.4);
   const a=[fieldHits[4].t0,fieldHits[5].t0,fieldHits[6].t0,fieldData.every(Number.isFinite)];
   collectFields(1.16);a.push(fieldHits[4].t0,fieldHits[5].t0,!!fieldHits[6]);
   collectFields(2);a.push(fieldHits.length);return a;
 })()`);
 assert.deepEqual([...r],[1.36,1.24,1.25,true,1.12,1,false,0]);
});

test('the raised edge shares the trail buffer and only samples an active capital once',()=>{
  const b=loadBattle(),res=b.run(`(()=>{
    warT0=0;sphereVis=()=>true;
    cam.ex=0;cam.ey=35;cam.ez=650;
    const s={id:0,arr:true,vao:true,race:5,slen:420,x:0,y:0,z:0,yaw:0,exY:16,exZ:82,delay:0};
    ships=[s];const f=shieldEffect(s,[0,16,0],5,true);
    s.fireHull={root:true};let probes=0;
    scarSeat=(_,q)=>{probes++;return q;};
    const out=new Float32Array(1720);
    function draw(t){collectFields(t);return fieldContour(out,0,t,[],.002);}
    const idle=draw(4),active=draw(5.1),first=probes;
    draw(5.2);const repeated=probes;
    s.dead=true;const dead=draw(5.3),gone=draw(5.6);
    return {idle,active,first,repeated,dead,gone,finite:out.every(Number.isFinite)};
  })()`);
  assert.ok(res.active>0&&res.active<1720&&res.finite&&res.first>0);
  assert.equal(res.first,res.repeated);assert.equal(res.idle+res.dead+res.gone,0);
});
