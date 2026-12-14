// A single additive batch for the surface corona, converging arcs, and
// expanding shock fronts. The scene depth buffer occludes it behind hulls.
(function(root){
'use strict';
const vs=`#version 300 es
layout(location=0)in vec3 pos;
layout(location=1)in vec2 uv;
layout(location=2)in vec3 tint;
layout(location=3)in float kind;
uniform mat4 vp;
out vec2 P;
out vec3 C;
flat out float K;
void main(){
  gl_Position=vp*vec4(pos,1.);
  P=uv;C=tint;K=kind;
}`;
const fs=`#version 300 es
precision highp float;
in vec2 P;
in vec3 C;
flat in float K;
out vec4 color;
// Terrain-scale light and a fine web of settlements. P is anchored to
// each patch of ground, so neither the pattern nor its scale follows the eye.
float hash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
void main(){
  if(K>2.5){
    float r=length(P);
    if(r>=1.)discard;
    vec2 p=P*3.2+floor(K);
    float field=noise(p)*.52+noise(p*3.3)*.31+noise(p*11.)*.17;
    float vein=abs(field-.54);
    float edge=r+.36*(.5-field);
    float glow=(1.-smoothstep(.03,1.,edge))*(1.-smoothstep(.82,1.,r));
    // Light travels through the districts. Filter the smallest points
    // away at orbital distance to avoid sparkling as the view moves.
    float spread=fract(K)*2.6;
    float lit=smoothstep(edge-.24,edge+.18,spread);
    float district=smoothstep(.44,.68,field);
    vec2 cell=p*20.;
    float pixel=max(length(dFdx(cell)),length(dFdy(cell)));
    vec2 dotUV=fract(cell)-.5;
    float pin=exp(-dot(dotUV,dotUV)*15.)*pow(hash(floor(cell)),5.);
    float windows=mix(pin,.035,smoothstep(.44,1.1,pixel));
    float grid=exp(-vein*52.)*.42+windows*district*5.2;
    color=vec4(C*glow*lit*(.08+.39*district+grid),1.);
    return;
  }
  float d=abs(P.y);
  float hot=0.,halo=0.;
  if(K<.5){
    hot=exp(-55.*d*d);
    halo=exp(-4.8*d)*(1.-smoothstep(.7,1.,d));
  }else{
    d=length(P);
    if(d>=1.)discard;
    hot=exp(-145.*d*d);
    halo=exp(-5.2*d)*(1.-d);
    if(K<1.5)halo+=exp(-abs(P.y)*115.)*exp(-abs(P.x)*4.5)*.72;
  }
  color=vec4(C*(hot*1.48+halo)+max(C.r,max(C.g,C.b))*hot*hot*.58,1.);
}`;
const tau=Math.PI*2,clamp=x=>Math.max(0,Math.min(1,x));
function make(gl,compile,V,random){
  const prog=compile(vs,fs),vp=gl.getUniformLocation(prog,'vp');
  const vao=gl.createVertexArray(),buf=gl.createBuffer(),data=new Float32Array(9*6*1250);
  gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  gl.bufferData(gl.ARRAY_BUFFER,data.byteLength,gl.DYNAMIC_DRAW);
  for(const [i,n,k] of [[0,3,0],[1,2,3],[2,3,5],[3,1,8]]){
    gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,36,k*4);
  }
  gl.bindVertexArray(null);
  const {add,sub,mul,norm,cross,len,lerp}=V;
  let idx=0;
  function vertex(p,u,v,c,k,kind){
    data[idx++]=p[0];data[idx++]=p[1];data[idx++]=p[2];data[idx++]=u;data[idx++]=v;
    data[idx++]=c[0]*k;data[idx++]=c[1]*k;data[idx++]=c[2]*k;data[idx++]=kind;
  }
  function quad(a,b,c,d,hue,gain,kind){
    if(idx+54>data.length||gain<.001)return;
    vertex(a,-1,-1,hue,gain,kind);vertex(b,-1,1,hue,gain,kind);vertex(c,1,1,hue,gain,kind);
    vertex(a,-1,-1,hue,gain,kind);vertex(c,1,1,hue,gain,kind);vertex(d,1,-1,hue,gain,kind);
  }
  const blue=[.13,.72,1],violet=[.44,.24,1],sun=[1,.56,.13],white=[.84,1,1];
  // Derive one network per actual volley. The shared origin survives the
  // engine's frame interpolation and replay. Never advance the battle RNG.
  let network;
  function regions(q){
    const rand=random(q.seed^Math.imul(q.volley+1,0x9e3779b1));
    const R=q.radius,N=q.normal,X=norm(cross(N,q.axis)),Y=cross(N,X);
    const stage=Math.min(3,q.volley),count=5+stage+(q.items.length>=4?1:0);
    const sites=[];
    for(let j=0;j<count;j++){
      const a=(j+rand()*.54)*tau/count;
      const radial=add(mul(X,Math.cos(a)),mul(Y,Math.sin(a)));
      const side=cross(N,radial),radius=(.045+.053*rand())*(1+.105*stage);
      const normal=norm(add(N,mul(radial,radius)));
      const pos=add(q.origin,mul(sub(normal,N),R*1.007));
      const path=[pos],height=R*(.009+.024*rand()),bend=R*(rand()-.5)*.018;
      const size=R*(.03+rand()*.024);
      for(let i=1;i<18;i++){
        const t=i/18,k=Math.sin(t*Math.PI);
        const lateral=k*(bend+(rand()-.5)*R*.004);
        const rise=k*(height+R*(rand()-.5)*.003);
        path.push(add(lerp(pos,q.origin,t),add(mul(side,lateral),mul(N,rise))));
      }
      path.push(q.origin);
      sites.push({pos,path,size,side,tangent:cross(normal,side),
        delay:(j+rand()*.45)*.64/count,col:j%3===1?violet:blue});
    }
    return {origin:q.origin,sites,X,Y,pattern:Math.floor(rand()*128)};
  }
  return function draw(q,now,m,eye,basis,reduced){
    idx=0;
    const [,right,up]=basis,age=now-q.start,dt=now-q.last;
    if(age<0||now>=q.end)return;
    const source=q.origin,p=q.center,span=len(sub(source,p)),axis=norm(sub(p,source));
    const U=norm(cross(axis,q.axis)),W=cross(axis,U);
    const at=(o,x,y,a,r)=>add(o,add(mul(x,Math.cos(a)*r),mul(y,Math.sin(a)*r)));
    const floor=len(sub(source,eye))*.077;
    const fade=clamp((q.end-now)*1.6),power=clamp(age*.86)*fade;
    function glow(pos,r,col,k,star=true){
      const x=mul(right,r),y=mul(up,r),a=sub(pos,x),b=add(pos,x);
      quad(sub(a,y),add(a,y),add(b,y),sub(b,y),col,k,star?1:2);
    }
    function streak(a,b,w,v,col,k){
      const n=norm(cross(sub(b,a),sub(eye,a))),u=mul(n,w),t=mul(n,v);
      quad(sub(a,u),add(a,u),add(b,t),sub(b,t),col,k,0);
    }
    function patch(o,x,y,r,col,gain,seed,t){
      const a=sub(o,mul(x,r)),b=add(o,mul(x,r)),h=mul(y,r);
      // Integer kind identifies the region. Its fraction carries the spread.
      const spread=reduced?.5:clamp(t*1.72)*.5;
      quad(sub(a,h),add(a,h),add(b,h),sub(b,h),col,gain,3+seed+spread);
    }
    if(network?.origin!==source)network=regions(q);
    // Light groups of settlements in succession. Their arcs climb above
    // the curved surface and meet at the foot of the rising column.
    const R=q.radius,dim=reduced?.55:1;
    const release=clamp((age-.82)*2.1)*clamp(1-dt*1.25);
    for(const [j,site] of network.sites.entries()){
      const {pos,path,size,side,tangent,delay,col}=site;
      const t=age-delay;
      if(t<=0)continue;
      const lit=clamp(t*3.4)*fade*dim;
      // Each landed branch sends a brief return wave to its region.
      // A lost lock has no echo. The timestamp also works in a rewind.
      const hit=q.items[j%q.items.length],back=(now-hit.when)*2.8;
      const landed=!reduced&&hit.resolved&&!hit.missed&&back>=0;
      const echo=landed?clamp(1-Math.abs(back-1)*1.55):0;
      const heat=lit*(.68+.52*release+.7*echo);
      patch(pos,side,tangent,size,col,heat,network.pattern+j*13,t);
      glow(pos,size*.49,col,heat*.62);
      const link=clamp((t-.11)*2.35);
      if(!link)continue;
      const w=R*(j%2?.00082:.0011);
      for(let i=1;i<path.length;i++){
        const u=(i-.5)/(path.length-1);
        const k=lit*clamp(1.1-dt*1.5)*clamp((link-u)*6);
        if(!k)continue;
        const returning=landed?clamp(1-Math.abs(back+u-1)*4):0;
        const pulse=reduced?0:Math.max(returning,1-Math.abs(t*1.54-u-.25)*4);
        const a=path[i-1],b=path[i];
        streak(a,b,w*4,w*4,violet,k*(.11+.23*pulse));
        streak(a,b,w,w,col,k*(.46+.95*pulse));
      }
    }
    patch(source,network.X,network.Y,R*.065,blue,power*dim*1.43,network.pattern+113,age*.74);
    glow(source,floor*(2.5+release),blue,power*(.72+.42*release));
    glow(source,floor*.93,white,power);
    // Pace the tip by apparent travel. Linear world distances leave it
    // pinned over the launch point until the last few frames of the climb.
    const rise=clamp((age-1.03)/.87),near=Math.max(1,len(sub(p,eye)));
    const travel=rise*span/Math.max(1,rise*span+(1-rise)*near);
    const tip=lerp(source,p,travel),reach=len(sub(tip,eye));
    const beam=clamp((age-1.05)*4.8)*clamp(1-dt*1.45);
    if(beam>0){
      const base=floor*.27,head=Math.max(9,reach*.016);
      // Taper along geometric intervals. A single billboard spanning the
      // planet and a near ship would vary wildly in apparent width.
      for(let j=0;j<9;j++){
        const a=1-2**(-j*1.25),b=j===8?1:1-2**(-(j+1)*1.25);
        const x=lerp(source,tip,a),y=lerp(source,tip,b);
        const w=head+base*(1-a),v=head+base*(1-b);
        streak(x,y,w*3.4,v*3.4,violet,beam*.51);
        streak(x,y,w,v,blue,beam*1.25);
        streak(x,y,w*.28,v*.28,white,beam);
      }
      for(let j=0;j<(reduced?1:3);j++){
        let last=source;
        for(let i=1;i<=42;i++){
          const t=i/42,k=1-(1-t)**3,d=lerp(source,tip,k);
          const scale=(1-k)*base+head;
          const radius=scale*(.9+Math.sin(t*14)*.26)*Math.sin(t*Math.PI)**.43;
          const next=at(d,U,W,t*17+(reduced?0:age*4)+j*tau/3,radius);
          streak(last,next,scale*.13,scale*.115,j===1?white:blue,beam*.72);
          last=next;
        }
      }
      glow(tip,Math.min(reach*.1,span*.09),blue,beam*.95);
    }
    for(const h of q.items){
      if(h.missed)continue;
      const d=now-h.when,pos=h.pos;
      if(d<-.79||d>1.25)continue;
      const r=Math.max(12,Math.min(72,len(sub(eye,pos))*.035));
      const delta=len(sub(pos,p));
      const force=clamp(1.1-d*2.5)*clamp((d+.18)*10);
      if(force>0&&delta>1){
        // Each stream peels off near the fleet, with a bright core and a
        // pair of finer strands rotating around its curved path.
        const branch=add(p,mul(axis,-Math.min(span*.04,Math.max(110,delta*.53))));
        const dir=norm(sub(pos,branch)),x=norm(cross(dir,U)),y=cross(dir,x);
        const bend=Math.min(delta*.17,r*1.8);
        const split=clamp((d+.18)*7);
        const k=Math.min(.9,r/Math.max(1,delta));
        const drift=reduced?0:age*4;
        for(let j=0;j<(reduced?1:3);j++){
          let last=branch;
          for(let i=1;i<=15;i++){
            const t=i/15*split,m=Math.sin(t*Math.PI);
            const center=at(lerp(branch,pos,t),x,y,h.id*3.47,bend*m);
            const twist=drift+t*10+j*Math.PI+h.id;
            const width=r*(.24+.22*k);
            const next=j===0?center:at(center,x,y,twist,m*r*(.43+.15*Math.sin(i*9+h.id)));
            if(j===0){
              streak(last,next,width*3,width*2.9,blue,force*.46);
              streak(last,next,width,width,white,force*.95);
            }else streak(last,next,r*.075,r*.058,j===1?violet:blue,force*.81);
            last=next;
          }
        }
      }
      if(d>=0){
        glow(pos,r*4.6,sun,.96*clamp(1-d*3.6));
        // Shards of plasma coast out of the flash. Tilt each plane of
        // fragments independently so simultaneous losses don't outline a grid.
        const phase=h.id*7.173,tilt=.5+Math.sin(phase)*.63;
        const T=add(mul(W,Math.cos(tilt)),mul(axis,Math.sin(tilt)));
        const time=1-Math.exp(-d*3.4),radius=r*4.65*time;
        const heat=clamp(1-d*1.23)**2;
        for(let j=0;j<(reduced?8:28);j++){
          const angle=phase+j*2.4,variation=Math.sin(phase+j*12.83);
          const point=add(pos,mul(axis,r*variation*time*1.35));
          const dist=radius*(.77+.43*Math.cos(j*75+phase));
          const head=at(point,U,T,angle,dist),tail=at(point,U,T,angle,dist*(.58+.18*variation+.19*time));
          streak(tail,head,r*.028,r*.105,j%3===1?blue:sun,heat*1.36);
        }
        if(h===q.items[0]){
          let last=at(pos,U,T,0,radius);
          for(let j=1;j<=64;j++){
            const angle=j*tau/64,next=at(pos,U,T,angle,radius);
            const k=(.5+.43*Math.cos(angle*3+phase))*(.75+.25*Math.cos(angle*7));
            streak(last,next,r*.69,r*.69,blue,k*heat*.64);
            last=next;
          }
        }
      }
    }
    if(!idx)return;
    const cull=gl.isEnabled(gl.CULL_FACE);
    gl.disable(gl.CULL_FACE);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.depthMask(false);
    gl.useProgram(prog);gl.uniformMatrix4fv(vp,false,m);
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,data,0,idx);
    gl.drawArrays(gl.TRIANGLES,0,idx/9);
    gl.bindVertexArray(null);gl.depthMask(true);gl.disable(gl.BLEND);
    if(cull)gl.enable(gl.CULL_FACE);
  };
}
root.OrbitalLight={make};
})(globalThis);
