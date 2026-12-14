// Orbital artillery. Only the fixed simulation clock chooses a formation
// or resolves a volley. Camera cuts and particle counts never affect casualties.
(function(root){
'use strict';
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k],len=a=>Math.hypot(...a),unit=a=>mul(a,1/(len(a)||1));
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const point=s=>[s.x,s.y,s.z],clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>add(a,mul(sub(b,a),t));
const sq=(s,t)=>(s.x-t.x)**2+(s.y-t.y)**2+(s.z-t.z)**2;

function create(worlds,site,seed){
  const body=worlds.find(b=>b.role==='home'&&b.sys===site)||
    worlds.find(b=>b.role!=='sun'&&b.kind!==5&&!b.moon&&len(b.center)>b.radius);
  if(!body)return null;
  const up=unit(mul(body.center,-1)),side=unit(cross(up,Math.abs(up[0])<.9?[1,0,0]:[0,1,0]));
  return {body,up,side,seed,volley:0,next:10.4,current:null,history:[]};
}
function eligible(s,flag,objectiveIds){
  return s&&s.vao&&s.arr&&!s.grace&&!s.dead&&!s.cloaked&&!s.disabled&&!s.reliefPending&&
    !s.jumped&&!s.convoy&&!s.convoyHome&&!s.hero&&!s.ace&&!s.abandoned&&!(s.cloakAmt>.05)&&
    s.id!==flag&&!s.hulls&&s.slen>0&&s.slen<190&&!objectiveIds.includes(s.id);
}
// Bound the search even in a full-size battle. Prefer a tight pack of ships
// so the discharge can be seen from the surface to the last impact.
function group(ships,side,flag,objectiveIds=[]){
  const line=ships.filter(s=>s.side===side&&eligible(s,flag,objectiveIds));
  const max=Math.min(5,Math.ceil(line.length/13)+1,line.length-2);
  if(max<2)return [];
  let best=[],score=0;
  const n=Math.min(line.length,28);
  for(let i=0;i<n;i++){
    const s=line[Math.floor(i*line.length/n)];
    const near=line.filter(t=>sq(s,t)<850**2).sort((a,b)=>sq(s,a)-sq(s,b)||a.id-b.id).slice(0,max);
    const value=near.reduce((sum,t)=>sum+1/(1+sq(s,t)/240000),0);
    if(near.length>1&&value>score){score=value;best=near;}
  }
  return best;
}
function fire(b,ships,now,flags,objectiveIds){
  // The first volley defends the homeworld. Later volleys alternate as the
  // fleets contest orbit. Do not substitute an empty spot or a mission unit.
  let side=b.volley%2,pack=group(ships,side,flags[side],objectiveIds);
  if(!pack.length){side=1-side;pack=group(ships,side,flags[side],objectiveIds);}
  if(!pack.length)return null;
  const az=(b.seed%509)*.01234+b.volley*2.4;
  const axis=add(mul(b.side,Math.cos(az)),mul(cross(b.up,b.side),Math.sin(az)));
  const normal=unit(add(b.up,mul(axis,.132)));
  const origin=add(b.body.center,mul(normal,b.body.radius*1.001));
  const items=pack.map((s,i)=>({id:s.id,pos:point(s),when:now+1.9+i*.115}));
  return {origin,normal,axis,up:b.up,items,start:now,side,world:b.body.name||'Planet',
    center:items[0].pos,end:now+3.72,losses:0,last:items.at(-1).when,done:false};
}
function step(b,time,now,ships,flags,callbacks,objectiveIds=[]){
  if(!b)return;
  let q=b.current;
  if(q&&now>q.end)q=b.current=null;
  if(!q&&time>=b.next){
    q=fire(b,ships,now,flags,objectiveIds);
    if(!q){b.next=time+3;return;}
    b.next=time+29;b.volley++;b.current=q;
    b.history.push(q);if(b.history.length>10)b.history.shift();
    callbacks.charge(q);
  }
  if(!q||q.done)return;
  for(const hit of q.items){
    if(hit.resolved)continue;
    const s=ships[hit.id];
    if(!eligible(s,flags[q.side],objectiveIds)||s.side!==q.side||
       (now>=hit.when&&!ships.some(t=>t.side===q.side&&t.arr&&!t.dead&&!t.jumped&&t.id!==hit.id))){hit.resolved=hit.missed=true;continue;}
    hit.pos=point(s);
    if(now<hit.when)continue;
    hit.resolved=true;
    if(!q.struck){q.struck=true;callbacks.burst(q,hit.pos);}
    callbacks.impact(q,s,hit);
    if(s.dead)q.losses++;
  }
  const head=q.items.find(h=>!h.missed);
  if(head)q.center=head.pos;
  if(now>=q.last){q.done=true;callbacks.finish(q);}
}
// The action camera puts the surface and the incoming lance below the
// formation, then tracks the expanding debris without snapping to a killer.
function view(q,now,aspect,reduced){
  const a=Math.max(0,now-q.start),t=clamp(a/3.72);
  const down=unit(sub(q.origin,q.center)),side=unit(cross(down,q.up));
  const u=unit(cross(side,down)),theta=.32,bank=reduced?.13:.19-.17*t;
  const forward=unit(add(add(down,mul(u,theta)),mul(side,bank)));
  const p=q.items.filter(h=>!h.missed).map(h=>h.pos);
  let center=q.center,span=0;
  if(p.length){
    const average=mul(p.reduce(add,[0,0,0]),1/p.length);
    center=mix(q.center,average,.78);
    for(const v of p)span=Math.max(span,len(sub(v,center)));
  }
  // Start in the squadron, easing back just enough to see the split.
  const pull=clamp((a-.42)/1.75);
  const zoom=reduced?.93:.68+.32*pull*pull*(3-2*pull)-.17*clamp((a-2.45)/1.2);
  const distance=Math.max(295,Math.min(1540,span*1.49+82))*zoom/Math.max(.6,Math.min(1,aspect));
  const eye=sub(center,mul(forward,distance));
  const look=unit(sub(forward,mul(u,.049)));
  return {eye,look,far:len(sub(q.origin,eye))*1.15};
}
const api={create,step,view,group};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.OrbitalStrike=api;
})(globalThis);
