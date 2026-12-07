import test from 'node:test';
import assert from 'node:assert/strict';
import {shipMatrix,angleMix,selectShips,createBreakupBatch,TIERS} from '../../armada-total-war-render.js';

test('ship transforms keep a right-handed orthogonal body and preserve +X forward',()=>{
 const m=new Float32Array(16);
 for(const [yaw,pitch,roll] of [[0,0,0],[Math.PI/2,0,0],[.8,.6,2.1],[2,-.9,-2]]){
  shipMatrix(m,0,40,50,60,yaw,pitch,roll,24);
  const cols=[[m[0],m[1],m[2]],[m[4],m[5],m[6]],[m[8],m[9],m[10]]];
  for(const c of cols)assert.ok(Math.abs(Math.hypot(...c)-24)<1e-5);
  const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
  assert.ok(Math.abs(dot(cols[0],cols[1]))<.0001);assert.ok(Math.abs(dot(cols[0],cols[2]))<.0001);
  assert.ok(Math.abs(m[0]/24-Math.cos(yaw)*Math.cos(pitch))<1e-6);
  assert.ok(Math.abs(m[1]/24-Math.sin(pitch))<1e-6);
  assert.deepEqual([...m.slice(12,16)],[40,50,60,1]);
 }
 assert.ok(Math.abs(angleMix(Math.PI-.1,-Math.PI+.1,.5)-Math.PI)<1e-8,'interpolation crosses the angle seam by the shortest route');
});

function battle(){
 const current=new Float32Array(13800*16);
 for(let i=0;i<13800;i++){
  const f=Math.floor(i/600),j=i%600,o=i*16;
  current.set([(j%30-15)*25,Math.floor(j/30)*10,1000+f*20,0,0,0,80,1,f,j<420?0:j<564?1:2,1,.7,0,0,0,10],o);
 }
 return {current,previous:current,count:13800,alpha:1};
}
function output(){return {counts:new Uint16Array(69),matrices:Array.from({length:69},()=>new Float32Array(600*16)),positions:new Float32Array(13800*3),sizes:new Float32Array(13800),fleets:new Uint8Array(13800),engines:new Float32Array(2600*3),burn:new Float32Array(2600)};}
const view={eye:[0,0,0],right:[1,0,0],up:[0,1,0],forward:[0,0,1],tan:.49,aspect:1.8,height:900};
test('all 13800 ships remain represented at every graphics tier with bounded detail',()=>{
 const frame=battle(),radii=new Float32Array(69).fill(.7),out=output(),before=frame.current.slice();
 for(const tier of TIERS){
  selectShips(frame,view,radii,tier,out);
  assert.equal(out.alive,13800);
  assert.equal(out.hulls,tier.hulls);assert.equal(out.hulls+out.points+out.culled,13800);
  assert.ok(out.engineCount<=tier.hulls);
  for(const c of out.counts)assert.ok(c<=600);
  for(let f=0;f<23;f++)assert.ok(out.counts[f*3]+out.counts[f*3+1]+out.counts[f*3+2]>0,'budget includes every faction');
  assert.ok(out.counts.filter((x,i)=>i%3===2&&x>0).length===23,'capital silhouettes retain geometry at the lowest tier');
 }
 assert.deepEqual(frame.current,before,'rendering cannot alter combat state');
});
test('frustum culling uses actual hull radius and does not change surviving population',()=>{
 const frame=battle(),out=output(),radii=new Float32Array(69).fill(.7);
 frame.count=2;
 frame.current[0]=650;frame.current[2]=300;frame.current[6]=200;radii[0]=3;
 frame.current[16+2]=-3000;
 selectShips(frame,{...view,aspect:1},radii,TIERS[0],out);
 assert.equal(out.alive,2);assert.equal(out.culled,1);
 assert.ok(out.counts[0]>0,'a tall/wide real hull intersecting the edge remains visible');
 frame.current[10]=0;
 selectShips(frame,view,radii,TIERS[0],out);assert.equal(out.alive,1);
});

test('a moving capital breaks up in stages and cools into its fleet colour',()=>{
 const batch=createBreakupBatch([{beam:[.1,.35,1]}]);
 const event={type:'death',fleet:0,kind:2,target:18,time:2,duration:3,size:280,from:[0,40,800],velocity:[60,-8,10]};
 batch.add(event);
 const draw=age=>batch.write(event.time+age,view,TIERS[0],()=>true);
 assert.equal(draw(-.1).count,0);
 const cores=()=>Array.from({length:batch.count},(_,i)=>batch.shapes[i*3+2]).filter(k=>k<0).length;
 draw(0);assert.equal(cores(),1);assert.equal(batch.count,5);
 draw(.7);assert.equal(cores(),2);
 draw(1.3);assert.equal(cores(),3);assert.equal(batch.count,7);
 for(let d=0;d<3;d++)assert.ok(Math.abs(batch.positions[d]-event.from[d]-event.velocity[d]*1.3)<1e-4);
 assert.ok(batch.colors[2]>batch.colors[0]*3,'blue fleet afterglow');
 assert.ok(batch.positions[3]<batch.positions[0]&&batch.positions[6]>batch.positions[0],'stern-to-bow secondary ruptures');
 for(let i=3;i<batch.count;i++)assert.ok(Math.abs(Math.hypot(batch.shapes[i*3],batch.shapes[i*3+1])-1)<1e-5);
 assert.equal(draw(3).count,0);
});

test('a fighter surge respects low-tier budgets without evicting a visible capital',()=>{
 const batch=createBreakupBatch([{beam:[.2,1,.2]}]);
 batch.add({fleet:0,target:2,kind:2,time:1,duration:3,from:[0,0,1000],velocity:[100,0,0],size:300});
 for(let i=0;i<900;i++)batch.add({fleet:0,target:i+3,kind:0,time:1.1,duration:1.4,from:[10,0,1000],size:25});
 const arrays=[batch.positions,batch.sizes,batch.colors,batch.shapes];
 batch.write(2,view,TIERS[0],()=>true);
 assert.equal(batch.explosions,TIERS[0].blasts);
 assert.equal(batch.positions[0],100,'capital is drawn first at its drifting position');
 assert.ok(batch.count<=TIERS[0].blasts*7);
 batch.write(2,view,TIERS[2],()=>false);
 assert.equal(batch.count,0);
 assert.ok(arrays.every((a,i)=>a===[batch.positions,batch.sizes,batch.colors,batch.shapes][i]));
 batch.reset();batch.write(2,view,TIERS[0],()=>true);assert.equal(batch.count,0);
});
