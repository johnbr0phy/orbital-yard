#!/usr/bin/env node
/* Offline asset compiler for Total War. Executes the existing fleet forge only,
   never the page, a battle, WebGL, or browser timers. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'..'),SOURCE=path.join(ROOT,'armada-war-tribute-new.html');
const LIMIT=600;
const SHORT=['Yard','Shoal','Lattice','Drift','Choir','Empire','Rebels','Minbari','Shadows','Earthforce','Federation','Klingons','Borg','Mondoshawan','USCM','Engineers','Yautja','First Ones','Romulans','Dominion','Space Marines','Tyranids','Tesla'];

function bounds(positions){
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<positions.length;i++){
  const a=i%3;lo[a]=Math.min(lo[a],positions[i]);hi[a]=Math.max(hi[a],positions[i]);
 }
 return {lo,hi};
}
function compact(positions,indices){
 const used=new Map(),p=[],out=[],faces=new Set();
 for(let i=0;i<indices.length;i+=3){
  const a=indices[i],b=indices[i+1],c=indices[i+2];
  if(a===b||a===c||b===c)continue;
  const ax=positions[b*3]-positions[a*3],ay=positions[b*3+1]-positions[a*3+1],az=positions[b*3+2]-positions[a*3+2];
  const bx=positions[c*3]-positions[a*3],by=positions[c*3+1]-positions[a*3+1],bz=positions[c*3+2]-positions[a*3+2];
  if(Math.hypot(ay*bz-az*by,az*bx-ax*bz,ax*by-ay*bx)<1e-10)continue;
  const key=[a,b,c].sort((x,y)=>x-y).join(',');if(faces.has(key))continue;faces.add(key);
  for(const id of [a,b,c]){
   if(!used.has(id)){used.set(id,p.length/3);p.push(...positions.slice(id*3,id*3+3));}
   out.push(used.get(id));
  }
 }
 return {positions:p,indices:out};
}
function cluster(mesh,cells){
 const {lo,hi}=bounds(mesh.positions),span=hi.map((x,i)=>Math.max(1e-8,x-lo[i])),long=Math.max(...span);
 const divisions=span.map(x=>Math.max(cells<3?1:3,Math.round(cells*x/long)));
 const groups=new Map(),remap=new Uint32Array(mesh.positions.length/3),nodes=[];
 for(let i=0;i<mesh.positions.length;i+=3){
  const xyz=mesh.positions.slice(i,i+3),key=xyz.map((v,a)=>Math.round((v-lo[a])/span[a]*divisions[a])).join(',');
  let node=groups.get(key);
  if(!node){node={id:nodes.length,n:0,sum:[0,0,0],edge:[0,0,0]};groups.set(key,node);nodes.push(node);}
  node.n++;remap[i/3]=node.id;
  for(let a=0;a<3;a++){node.sum[a]+=xyz[a];if(Math.abs(xyz[a]-lo[a])<1e-8)node.edge[a]=-1;else if(Math.abs(xyz[a]-hi[a])<1e-8)node.edge[a]=1;}
 }
 const p=nodes.flatMap(n=>n.sum.map((v,a)=>n.edge[a]<0?lo[a]:n.edge[a]>0?hi[a]:v/n.n));
 return compact(p,mesh.indices.map(i=>remap[i]));
}
function simplify(mesh){
 const clean=compact(mesh.positions,mesh.indices);if(clean.indices.length/3<=LIMIT)return clean;
 // Vertex clustering preserves complete connected faces. It does not sample or
 // discard arbitrary triangles, which would punch holes through hulls.
 for(const n of [96,64,48,36,28,22,18,14,11,9,7,5,4,3,2,1]){
  const m=cluster(clean,n);if(m.indices.length/3<=LIMIT&&m.indices.length)return m;
 }
 throw new Error('Could not meet mesh budget');
}
function main(){
 const html=fs.readFileSync(SOURCE,'utf8');
 const begin=html.indexOf('\n<script>\n')+10,cut=html.indexOf('//__ARMADA_WORKER_CUT__');
 if(begin<10||cut<begin)throw new Error('Forge boundary missing');
 const start=html.indexOf('const WORKER_MAIN=`')+'const WORKER_MAIN=`'.length;
 const end=html.indexOf('\nonmessage=e=>',start);
 if(start<20||end<start)throw new Error('Worker forge definitions missing');
 const context=vm.createContext({console});
 vm.runInContext(html.slice(begin,cut)+html.slice(start,end),context,{timeout:5000});
 const defsStart=html.indexOf('const RACE_DEFS=['),defsEnd=html.indexOf('const battleAI=',defsStart);
 const defs=vm.runInNewContext(html.slice(defsStart,defsEnd)+';RACE_DEFS;');
 if(defs.length!==23)throw new Error('Expected all 23 fleets');
 const models=[];
 for(let fleet=0;fleet<defs.length;fleet++)for(let kind=0;kind<3;kind++){
  context.request={fleet,kind,seed:(Math.imul(fleet+11,2654435761)^Math.imul(kind+7,40503))>>>0};
  const data=vm.runInContext(`(()=>{
   const {fleet,kind}=request;let seed=request.seed,ship=null,best=null,bestDelta=Infinity;
   for(let t=0;t<28;t++){
    const s=raceBuild(fleet,seed,0,false,kind),delta=Math.abs(fleetBandOf(s.meta.length,fleet)-kind);
    if(delta<bestDelta){best=s;bestDelta=delta;}
    if(delta===0){ship=s;break;}seed=(seed+2654435761)>>>0;
   }
   ship=ship||best;armShip(ship,fleet,0);seatShipAssemblies(ship,fleet);
   const c=centre(ship),m=packMesh(ship,c,.12);
   return {name:ship.meta.klass,length:ship.meta.length,positions:Array.from(m.v),indices:Array.from(m.i)};
  })()`,context,{timeout:10000});
  const normalized=data.positions.map(v=>v/data.length);
  const model=simplify({positions:normalized,indices:data.indices});
  // Four decimals is under 10 cm even for a kilometre-long hull, while keeping
  // the shared web download compact. Triangle topology remains indexed.
  model.positions=model.positions.map(x=>Math.round(x*10000)/10000);
  const cleaned=compact(model.positions,model.indices);
  models.push({fleet,kind,name:data.name,length:Math.round(data.length*1000)/1000,
   sourceTriangles:data.indices.length/3,...cleaned});
 }
 const fleets=defs.map((d,id)=>({id,name:d.name,short:SHORT[id],family:d.fr,fire:d.fire,
  color:d.beam.map(x=>Math.round((.25+.52*x)*1000)/1000),beam:d.beam,
  classes:models.filter(x=>x.fleet===id).map(x=>({kind:x.kind,name:x.name,length:x.length}))}));
 const output={version:1,source:'armada-war-tribute-new.html',sourceSHA256:crypto.createHash('sha256').update(html).digest('hex'),
  normalization:'Centered forge geometry divided by original hull length; forward is +X.',
  maxTriangles:LIMIT,models};
 fs.mkdirSync(path.join(ROOT,'assets/total-war'),{recursive:true});
 const target=path.join(ROOT,'assets/total-war/fleet-models.json');fs.writeFileSync(target,JSON.stringify(output)+'\n');
 fs.writeFileSync(path.join(ROOT,'armada-total-war-fleets.js'),`/* Generated by scripts/build-total-war-models.cjs from the production fleet catalog. */\n(function(root){'use strict';const fleets=${JSON.stringify(fleets)};for(const f of fleets){Object.freeze(f.color);Object.freeze(f.beam);for(const c of f.classes)Object.freeze(c);Object.freeze(f.classes);Object.freeze(f);}Object.freeze(fleets);if(typeof module==='object'&&module.exports)module.exports=fleets;else root.ArmadaTotalWarFleets=fleets;})(typeof globalThis!=='undefined'?globalThis:this);\n`);
 console.log(JSON.stringify({fleets:fleets.length,models:models.length,triangles:models.reduce((n,m)=>n+m.indices.length/3,0),maxTriangles:Math.max(...models.map(x=>x.indices.length/3)),bytes:fs.statSync(target).size,classes:models.map(x=>[x.fleet,x.kind,x.name,x.indices.length/3])}));
}
if(require.main===module)main();
module.exports={bounds,compact,cluster,simplify};
