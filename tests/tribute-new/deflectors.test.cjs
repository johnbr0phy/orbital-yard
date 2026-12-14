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
