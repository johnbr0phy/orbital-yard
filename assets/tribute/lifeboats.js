/* Escape capsules. Only the larger ships' story pods participate in pickup
   orders. A fighter's final ejection is reconstructed from the frozen death
   pose, so a replay can fly past it without advancing a second simulation. */
(function(root){
'use strict';
const TAU=2*Math.PI,MAX=256;
function model(){
  const verts=[],ix=[];
  const black=[.035,.051,.085],ceramic=[.87,.9,.95],metal=[.29,.38,.47],
    orange=[1,.21,.023],gold=[1,.58,.08],ice=[.1,.87,1];
  function ring(x,y,z,rx,rz,slope,n,c,kind){
    const first=verts.length/10;
    for(let j=0;j<n;j++){
      const a=TAU*j/n,X=Math.cos(a),Z=Math.sin(a);
      verts.push(x+rx*X,y,z+rz*Z, X,slope,Z,...c,kind);
    }
    return first;
  }
  function join(a,b,n){
    for(let j=0;j<n;j++){
      const k=(j+1)%n;
      ix.push(a+j,b+j,a+k,a+k,b+j,b+k);
    }
  }
  function band(y0,y1,r0,r1,c,x=0,z=0,n=16,kind=0){
    const t=(r0-r1)/(y1-y0);
    join(ring(x,y0,z,r0,r0,t,n,c,kind),ring(x,y1,z,r1,r1,t,n,c,kind),n);
  }
  function oval(x,y,z,w,h,d,c,kind=0,n=10,m=6){
    let prev;
    for(let i=0;i<=m;i++){
      const u=(i/m-.5)*Math.PI,f=Math.cos(u);
      const row=ring(x,y+h*Math.sin(u),z,w*f,d*f,Math.sin(u)*w/(Math.max(.001,f)*h),n,c,kind);
      if(i)join(prev,row,n);
      prev=row;
    }
  }
  function block(x,y,z,w,h,d,c,kind=0){
    for(let i=0;i<3;i++)for(const s of [-1,1]){
      const a=verts.length/10,normal=[0,0,0];normal[i]=s;
      for(let j=0;j<4;j++){
        const offset=[0,0,0];offset[i]=s;offset[(i+1)%3]=j&1?1:-1;offset[(i+2)%3]=j&2?1:-1;
        verts.push(x+w*offset[0],y+h*offset[1],z+d*offset[2],...normal,...c,kind);
      }
      ix.push(a,a+1,a+2,a+1,a+2,a+3);
    }
  }
  // Heat shield, bright recovery bands, dark seal along the canopy lip.
  band(-.84,-.83,0,.48,black);
  band(-.83,-.58,.48,.66,metal);
  band(-.825,-.76,.49,.54,black);
  band(-.786,-.773,.529,.538,metal);
  band(-.63,-.604,.632,.654,black);
  band(-.58,-.46,.66,.72,orange);
  band(-.46,-.36,.72,.72,ceramic);
  band(-.36,-.31,.73,.73,black);
  band(-.31,-.30,.73,0,black);
  block(0,.15,-.32,.285,.48,.065,black);
  block(0,.25,-.391,.17,.29,.014,metal);
  block(0,.26,-.41,.09,.21,.01,orange);
  block(0,-.46,.719,.1,.07,.012,black);
  for(let k=-1;k<=1;k++)block(k*.048,-.44,.735,.013,.026,.01,ice,2);
  // Suit, shoulder harness, locking collar and a mirrored solar visor.
  oval(0,.038,-.034,.256,.365,.188,orange);
  band(.25,.33,.21,.189,black);
  oval(0,.532,-.028,.243,.253,.234,ceramic,0,16,10);
  oval(0,.53,.069,.23,.174,.189,black,0,16,8);
  oval(0,.546,.094,.219,.144,.179,[.055,.088,.129],1,16,8);
  block(0,.313,.171,.089,.038,.035,metal);
  for(let j=-2;j<=2;j++)block(.026*j,.313,.208,.006,.021,.006,black);
  block(0,.083,.162,.108,.102,.024,black);
  block(0,.12,.19,.086,.018,.012,ice,2);
  for(let j=-1;j<=1;j++)block(.057*j,.061,.19,.017,.015,.01,j?metal:gold);
  for(const s of [-1,1]){
    oval(.235*s,.52,-.01,.045,.104,.105,metal);
    oval(.27*s,.52,-.01,.017,.06,.06,gold);
    block(.143*s,.084,.112,.032,.165,.025,ceramic);
    block(.143*s,.039,.141,.038,.027,.011,metal);
    block(.143*s,.04,.153,.023,.012,.006,black);
    oval(.257*s,.135,-.025,.109,.147,.139,ceramic);
    oval(.298*s,.004,.012,.098,.177,.113,orange);
    oval(.297*s,-.079,.163,.092,.097,.18,orange);
    oval(.291*s,-.032,.321,.088,.1,.079,black);
    for(let j=0;j<3;j++)block(.291*s,-.066+j*.037,.392,.046,.012,.006,metal);
    block(.29*s,-.17,.35,.026,.183,.023,metal);
    oval(.138*s,-.204,.175,.13,.153,.282,orange);
    oval(.138*s,-.203,.422,.108,.138,.074,metal);
    block(.138*s,-.185,.494,.055,.013,.007,ceramic);
    block(.216*s,.162,-.424,.05,.276,.055,ceramic);
    for(let i=0;i<3;i++)block(.216*s,.001+i*.16,-.427,.054,.019,.056,metal);
    // Twin external kick motors, outboard rails and an exposed locator.
    const x=.686*s;
    band(-.79,-.65,.125,.083,black,x,0,10);
    band(-.65,-.22,.104,.104,ceramic,x,0,10);
    band(-.668,-.634,.113,.113,metal,x,0,10);
    band(-.304,-.27,.111,.111,black,x,0,10);
    band(-.55,-.46,.111,.111,orange,x,0,10);
    band(-.22,-.13,.104,.032,metal,x,0,10);
    oval(x,-.8,0,.104,.033,.104,ice,2);
    block(.668*s,-.032,0,.033,.196,.057,metal);
    oval(.666*s,.165,0,.062,.061,.062,ice,3);
    for(let i=0;i<5;i++){
      const a=(i+.5)*Math.PI/5;
      block(.68*Math.cos(a)*s,-.408,.68*Math.sin(a)*s,.025,.034,.025,black);
    }
  }
  const solid=ix.length;
  // The pilot and props sit inside a real transparent shell.
  oval(0,.202,0,.684,.775,.684,ice,4,24,16);
  // Tapered jets, long evaporating plumes, and tumbling cockpit glass.
  for(const s of [-1,1]){
    band(-2.6,-.8,.002,.103,ice,.686*s,0,10,5);
    band(-6.1,-.84,.59,.097,ice,.686*s,0,10,6);
  }
  for(let i=0;i<13;i++){
    const a=verts.length/10;
    for(const [x,y] of [[-.047,-.179],[.052,.03],[-.028,.146]])
      verts.push(x,y,0,0,0,1,...ice,7+i);
    ix.push(a,a+1,a+2);
  }
  const points=verts.length/10;
  for(const x of [-.666,.666,0])verts.push(x,.165,0,0,1,0,...ice,20);
  return {verts:new Float32Array(verts),ix:new Uint16Array(ix),solid,points};
}
const vertex=`#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 norm;
layout(location=2) in vec4 paint;
layout(location=3) in vec4 center;
layout(location=4) in vec4 axisAge;
layout(location=5) in vec4 tintSpin;
uniform mat4 vp;
uniform vec3 eye;
uniform float height,motion;
out vec3 view,N,ink;
flat out int matID;
out float age,heat,fade,plume;
void main(){
  vec3 up=normalize(axisAge.xyz);
  vec3 right=normalize(cross(up,abs(up.z)<.94?vec3(0,0,1):vec3(1,0,0)));
  float seed=tintSpin.w;
  age=axisAge.w;
  fade=min(1.,abs(center.w));plume=0.;
  float turn=seed+motion*(.51*age+.79*(1.-exp(-3.8*age)));
  right=right*cos(turn)+cross(up,right)*sin(turn);
  mat3 basis=mat3(right,up,cross(right,up));
  matID=int(paint.w);
  vec3 p=pos,n=normalize(norm);
  heat=(1.-smoothstep(.36,1.4,age))*(1.+motion*.09*sin(55.*age+seed));
  ink=paint.rgb;
  float pulse=pow(max(0.,cos(8.*age+seed)),6.);
  if(matID==3||matID==20)ink=mix(vec3(.1,.53,1.),tintSpin.rgb,.56)*(.82+motion*3.*pulse);
  if(matID==5||matID==6){
    p.y=-.8+(p.y+.8)*min(heat,age*13.);
    plume=clamp((-.8-pos.y)/(matID==6?5.3:1.8),0.,1.);
    if(matID==6)p.x+=plume*.19*sin(11.*age+seed+pos.y);
  }else if(matID>=7&&matID<20){
    float i=float(matID),a=i*2.4+seed,d=age*(4.+mod(i*3.,7.));
    vec3 dir=vec3(cos(a),.14*sin(i*7.)-.53,sin(a));
    float k=age*(4.+i);
    n=vec3(sin(k),0.,cos(k));
    vec2 xy=mat2(cos(a+k),sin(a+k),-sin(a+k),cos(a+k))*pos.xy;
    p=(vec3(xy.x*n.z,xy.y,-xy.x*n.x)*(1.16+.61*sin(i))*(1.-smoothstep(.27,1.,age)))+dir*(.62+d);
    p.y-=age*(2.+mod(i,4.));
  }
  vec3 world=center.xyz+basis*p*abs(center.w);
  N=basis*n;
  view=eye-world;
  gl_Position=vp*vec4(world,1.);
  if(matID==20){
    float px=height*abs(center.w)/max(1.,gl_Position.w);
    gl_PointSize=clamp(px*.72+5.*pulse,3.,42.);
    if(pos.x==0.){
      gl_PointSize=3.1+3.9*motion*pulse;
      if(center.w>0.)gl_Position=vec4(0.,0.,-2.,1.);
    }
  }
}`;
const fragment=`#version 300 es
precision highp float;
in vec3 view,N,ink;
flat in int matID;
in float age,heat,fade,plume;
uniform vec3 light;
out vec4 o;
void main(){
  if(matID==20){
    vec2 xy=gl_PointCoord-.5;
    float r=dot(xy,xy);
    o=vec4(ink*(.41*exp(-19.*r)+1.3*exp(-93.*r)),fade);
    return;
  }
  vec3 v=normalize(view),n=normalize(N),l=normalize(light);
  float facing=dot(n,v),rim=pow(1.-clamp(facing,0.,1.),3.);
  float spec=pow(max(dot(n,normalize(l+v)),0.),64.);
  vec3 mirror=reflect(-v,n);
  float strip=exp(-86.*abs(mirror.y-.35+.28*mirror.x));
  if(matID==4){
    if(facing<0.)discard;
    vec3 sky=mix(vec3(.075,.21,.4),vec3(.46,.94,1.),rim);
    o=vec4(sky+vec3(1.7*spec+.86*strip),.115+.67*rim+.47*spec+.36*strip);
  }else if(matID==5||matID==6){
    float core=abs(facing);
    if(matID==5)o=vec4(mix(vec3(.09,.41,1.),vec3(1.6,2.2,3.),core),heat*.8*(1.-plume));
    else o=vec4(vec3(.48,.79,1.),heat*.16*core*(1.-plume)*(.82+.18*sin(32.*plume-17.*age)));
  }else if(matID>=7){
    o=vec4(vec3(.47,.85,1.)*(.48+pow(abs(facing),5.)*2.),.74*(1.-smoothstep(.29,1.,age)));
  }else if(matID==1){
    float horizon=smoothstep(-.3,.45,mirror.y);
    o=vec4(mix(ink,vec3(1.,.49,.07),horizon)+vec3(strip+.8*spec),1.);
  }else if(matID>=2)o=vec4(ink*1.48,1.);
  else {
    vec3 diffuse=vec3(.42,.47,.55)+max(0.,dot(n,l))*vec3(.86,.83,.75);
    o=vec4(ink*diffuse+vec3(.16,.4,.61)*rim+vec3(.56*spec),1.);
  }
}`;

// Twelve floats per instance. Keep the close capsules together at the head
// of the buffer and the point-only LOD at its tail for a single upload.
function collect(ctx,data,priority=new Float32Array(36)){
  const {ships,pods,now,height,eye,planes,sphereVis,hullAxes,compact,replay,colors,sideRace}=ctx;
  let near=0,end=MAX,smallest=0;
  const limit=compact?12:36;
  function add(x,y,z,u,v,w,age,scale,seed,race,story){
    if(age<0||!sphereVis(planes,x,y,z,12*scale))return;
    const dx=x-eye[0],dy=y-eye[1],dz=z-eye[2],d=Math.sqrt(dx*dx+dy*dy+dz*dz);
    const px=height*scale/Math.max(1,d);
    if(!story&&px<.8)return;
    const close=px>=(compact?4:2.8)&&(near<limit||px>priority[smallest]);
    if(!close&&end<=limit)return;
    // Keep a nearby pilot detailed even when distant mass ejections fill
    // the budget first. Demote the smallest visible model to a beacon.
    let slot;
    if(!close)slot=--end;
    else{
      if(near===limit){
        slot=smallest;
        if(end>limit){
          data.copyWithin(12*--end,12*slot,12*slot+12);
          data[12*end+3]*=-1;
        }
      }else slot=near++;
      priority[slot]=px;
      if(near===limit)for(let j=0;j<near;j++)if(priority[j]<priority[smallest])smallest=j;
    }
    const i=12*slot;
    const col=colors[race].beam;
    data[i]=x;data[i+1]=y;data[i+2]=z;data[i+3]=close?scale:-scale;
    data[i+4]=u;data[i+5]=v;data[i+6]=w;data[i+7]=age;
    data[i+8]=col[0];data[i+9]=col[1];data[i+10]=col[2];data[i+11]=seed;
  }
  // podStep moves by the final velocity of each tick. Interpolate that
  // step for live frames, or undo multiple steps of drag during a replay.
  const lag=Math.max(0,(ctx.liveTime??now)-now);
  const back=replay?Math.expm1(.35*lag)/(30*Math.expm1(.35/30)):Math.min(lag,1/30);
  for(const p of pods){
    if(now<p.t0||p.state!=='drift'&&!(replay&&now<p.resolvedAt))continue;
    if(p.boat&&ctx.boatPose){
      if(replay?.clip&&!replay.clip.ids.includes(p.from))continue;
      const pose=ctx.boatPose(p,now),age=now-p.t0;
      const scale=2.45*Math.min(1,(50-age)/2);
      if(scale>0)add(...pose.position,...p.boat.dir,age,scale,p.id*2.4,p.race,true);
      continue;
    }
    const age=now-p.t0;
    const undo=replay&&p.resolvedAt!=null?Math.expm1(.35*(p.resolvedAt-now))/(30*Math.expm1(.35/30)):back;
    const speed=Math.hypot(p.vx,p.vy,p.vz);
    add(p.x-p.vx*undo,p.y-p.vy*undo,p.z-p.vz*undo,p.vx,speed>1e-7?p.vy:1,p.vz,age,
      2.15,p.id*2.4,sideRace[p.side],true);
  }
  for(const s of ships){
    if(!s?.dead||s.destruction!=='catastrophic'||s.abandoned||s.jumped||s.evac||s.meta?.crew===0||s.race===21)continue;
    const t=now-s.deadT;
    if(!(t>=0&&t<7.5)||replay?.clip&&!replay.clip.ids.includes(s.id))continue;
    const L=s.slen||20,big=L>=95,count=big?(L>=400?4:2):1;
    const [front,up,right]=hullAxes({yaw:s.yaw||0},{ax:s.dax||[0,1,0],ang:s.dang||0});
    for(let j=0;j<count;j++){
      const age=t-j*.093;if(age<0)break;
      const seed=(s.id*2.39996+j*1.72)%TAU;
      const sign=j%2?-1:1;
      const f=.14*Math.sin(seed*3),r=(.32+.36*Math.cos(seed))*sign,h=big?sign:1;
      const u=front[0]*f+up[0]*h+right[0]*r,v=front[1]*f+up[1]*h+right[1]*r,w=front[2]*f+up[2]*h+right[2]*r;
      const range=(s.meta?.height||s.exY*2||L*.2)*.43+(big?96:53)*(1-Math.exp(-age*1.15))+age*(big?13:7);
      const station=(big?.26-.105*j:.12)*L;
      const scale=Math.min(2.35,1.38+L*.002)*Math.min(1,(7.5-t)/.75);
      add(s.x+(s.dvx||0)*t+front[0]*station+u*range,
          s.y+(s.dvy||0)*t+front[1]*station+v*range,
          s.z+(s.dvz||0)*t+front[2]*station+w*range,
          u,v,w,age,scale,seed,s.race,false);
    }
  }
  if(end<MAX)data.copyWithin(near*12,end*12);
  return {near,total:near+MAX-end};
}
function makeRenderer(gl,compile){
  const prog=compile(vertex,fragment),vao=gl.createVertexArray(),instances=gl.createBuffer();
  const {verts,ix,solid,points}=model();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,verts,gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,ix,gl.STATIC_DRAW);
  for(let i=0;i<3;i++){
    gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===2?4:3,gl.FLOAT,false,40,12*i);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER,instances);
  for(let i=3;i<6;i++){
    gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,48,(i-3)*16);gl.vertexAttribDivisor(i,1);
  }
  gl.bindVertexArray(null);
  const uniform={};
  for(const k of ['vp','eye','light','height','motion'])uniform[k]=gl.getUniformLocation(prog,k);
  return function(ctx,data,near,total){
    gl.useProgram(prog);gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,instances);
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STREAM_DRAW,0,total*12);
    gl.uniformMatrix4fv(uniform.vp,false,ctx.m);
    gl.uniform3fv(uniform.eye,ctx.eye);gl.uniform3fv(uniform.light,ctx.light||[-3,5,1]);
    gl.uniform1f(uniform.height,ctx.height);gl.uniform1f(uniform.motion,ctx.reduced?0:1);
    if(near)gl.drawElementsInstanced(gl.TRIANGLES,solid,gl.UNSIGNED_SHORT,0,near);
    gl.depthMask(false);gl.enable(gl.BLEND);
    if(near){
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.drawElementsInstanced(gl.TRIANGLES,ix.length-solid,gl.UNSIGNED_SHORT,solid*2,near);
    }
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
    if(near)gl.drawArraysInstanced(gl.POINTS,points,2,near);
    if(total>near)gl.drawArraysInstanced(gl.POINTS,points+2,1,total);
    gl.depthMask(true);gl.disable(gl.BLEND);gl.bindVertexArray(null);
  };
}
const data=new Float32Array(MAX*12),priority=new Float32Array(36);
const renderers=new WeakMap();
function prepare(gl,compile){
  let render=renderers.get(gl);
  if(!render){
    render=makeRenderer(gl,compile);
    renderers.set(gl,render);
  }
  return render;
}
function draw(ctx){
  const {near,total}=collect(ctx,data,priority);
  if(!total)return;
  const render=prepare(ctx.gl,ctx.compile);
  render(ctx,data,near,total);
}
if(typeof module==='object')module.exports={model,collect,prepare,draw};
else root.ArmadaLifeboats={prepare,draw};
})(globalThis);
