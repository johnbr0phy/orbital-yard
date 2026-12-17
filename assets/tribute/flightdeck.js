// One small shared depth buffer for the visible pilot. The battle's own
// canvas stays live through the windows and no other ship owns a GPU model.
(function(root){
"use strict";
const crew=root.ArmadaCrew;
const material={ceramic:0,metal:1,rubber:2,cloth:3,light:4,glass:5,visor:6,skin:7};
const vert=`#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
layout(location=3) in float kind;
layout(location=4) in vec3 feature;
uniform vec3 pose;
uniform vec4 expression; // blink, tension, gaze, recoil
uniform vec2 motion; // vertical gaze, breathing
uniform float suit;
out vec3 P,N,C,L;
flat out float mat;
void main(){
  vec3 s=sin(pose),c=cos(pose);
  mat3 yaw=mat3(c.x,0,-s.x,0,1,0,s.x,0,c.x);
  mat3 pitch=mat3(1,0,0,0,c.y,s.y,0,-s.y,c.y);
  mat3 roll=mat3(c.z,s.z,0,-s.z,c.z,0,0,0,1);
  mat3 m=roll*pitch*yaw;
  vec3 q=position;
  // Keep the top and bottom of the iris tucked under the moving lids.
  q.y+=feature.x*expression.x;
  if(feature.y<0.){
    float room=1.-smoothstep(1.,3.6,abs(feature.x));
    q.xy+=vec2(expression.z,motion.x*room)*(1.-expression.x);
  }
  if(feature.y>0.){
    float inner=1.-smoothstep(6.,26.,abs(q.x));
    q.y+=expression.y*mix(-1.2,1.25,inner);
    q.x-=sign(q.x)*expression.y*inner*1.45;
  }
  float corner=feature.z*expression.y;
  q.y-=corner;
  q.z+=corner*.15;
  // The seat restrains the shoulders. The head travels farther, then
  // settles independently, including on helmets and nonhuman rigs.
  q.z-=expression.w*mix(6.,1.7,suit);
  q.y-=expression.w*mix(2.,.5,suit);
  // Lift the shoulders with the collar. The pelvis stays in the seat.
  q.y+=motion.y*mix(.52,smoothstep(-146.,-70.,q.y),suit);
  q.z+=motion.y*suit*smoothstep(0.,42.,q.z)*smoothstep(-154.,-92.,q.y);
  P=m*q;
  L=position;
  N=m*normal;C=color;
  float w=1.-P.z/650.;
  gl_Position=vec4(P.x/160.,P.y/160.+.375*w,-P.z/300.,w);
  mat=kind;
}`;
const frag=`#version 300 es
precision highp float;
in vec3 P,N,C,L;
flat in float mat;
uniform vec4 signalState; // seconds, damage flash, drive glow, portrait
uniform vec3 tint;
uniform vec3 sourceDir,sourceRGB;
uniform float suit;
out vec4 pixel;
float hash(vec2 p){
 vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
}
float band(float d,float width){return 1.-smoothstep(width,width+max(.002,fwidth(d)),abs(d));}
// Reflections in a curved faceplate. The horizon moves in view space,
// while the instrument bank and glazing mullions remain attached to the cabin.
vec3 reflection(vec3 r){
 float t=signalState.x;
 vec3 sky=mix(vec3(.004,.013,.03),vec3(.16,.37,.58),(1.-smoothstep(-.15,.85,r.y)));
 vec2 uv=vec2(atan(r.x,r.z),asin(clamp(r.y,-1.,1.)));
 float horizon=uv.y+.04-.105*uv.x+.10*sin(t*.18)-.16*uv.x*uv.x;
 vec3 sea=vec3(.008,.028,.055)+vec3(.09,.26,.37)*exp(-abs(horizon)*8.);
 vec3 col=mix(sea,sky,smoothstep(-.005,.01,horizon));
 col+=vec3(.37,.85,1.)*exp(-abs(horizon)*105.);
 // Only the self-contained portrait has a simulated passing light.
 if(signalState.w>.5){
   float glint=uv.x-.72*sin(t*.37);
   col+=vec3(1.,.54,.12)*exp(-abs(glint)*15.-abs(horizon-.08)*26.)*(.16+1.5*signalState.z);
 }
 float sun=max(dot(r,normalize(vec3(-.84,.29,.68))),0.);
 col+=vec3(1.,.57,.20)*(pow(sun,12.)*.62+pow(sun,350.)*4.);
 // A sharp core in a larger halo, occluded by the reflected canopy ribs.
 // In reflection space it slides across the visor as the helmet turns.
 float dist=max(0.,1.-dot(r,sourceDir));
 float dy=(r.y-sourceDir.y)*38.;
 col+=sourceRGB*(.85*exp(-dist*12.)+9.*exp(-dist*270.)+2.*exp(-dist*9.-dy*dy));
 float rib=abs(abs(uv.x+.12)-.91+.45*uv.y);
 col*=1.-.93*band(rib,.070);
 col+=vec3(.23,.45,.7)*band(rib-.083,.006);
 float arch=uv.y+.22*uv.x*uv.x;
 col*=1.-.86*smoothstep(.72,.76,arch);
 col+=vec3(.5,.8,1.)*band(arch-.85,.014)*step(abs(uv.x),1.3);
 float dash=uv.y+.46-.075*abs(uv.x);
 if(dash<.05){
   col*=.22;
   vec2 cells=vec2(uv.x*11.,dash*22.);
   float m=hash(floor(cells));
   float panel=band(fract(cells.x)-.5,.29)*band(fract(cells.y)-.5,.17)*step(-.29,dash);
   col+=mix(vec3(.08,.88,1.),vec3(1.,.32,.06),step(.54,uv.x))*panel*m*m*.56;
   col+=vec3(.1,.6,.8)*band(dash-.044,.005);
 }
 return col;
}
void main(){
 vec3 n=normalize(N),v=normalize(vec3(0.,0.,650.)-P);
 if(dot(n,v)<0.)n=-n;
 float nv=max(0.,dot(n,v)),rim=pow(1.-nv,3.);
 vec3 l=normalize(vec3(-.76,.72,.46)),back=normalize(vec3(.91,.38,-.62));
 vec3 r=reflect(-v,n);
 float t=signalState.x,hit=signalState.y,fire=signalState.z;
 float ao=suit>.5?mix(.42,1.,smoothstep(38.,66.,length(L.xz))):mix(.6,1.,smoothstep(-58.,-22.,L.y));
 vec3 cool=vec3(.39,.78,1.),warm=vec3(1.,.73,.47);
 float grain=hash(floor((L.xy+L.z*.27)*2.));
 float diffuse=max(0.,dot(n,l)*.77+.23);
 float kicker=pow(max(0.,dot(n,back)),2.);
 float metal=mat==1.?1.:0.,cloth=mat==3.?1.:0.;
 vec3 accent=tint*.42+cool*.58;
 vec3 bounce=accent*(.33+.07*sin(t*2.7))*max(0.,dot(n,normalize(vec3(.2,-1.,.3))));
 vec3 glow=warm*fire*max(0.,n.z)*.46+vec3(1.,.105,.025)*hit*(.27+.8*max(0.,n.x));
 vec3 ambient=vec3(.042,.062,.112)+n.y*vec3(.035,.055,.08);
 vec3 albedo=pow(C,vec3(1.8));
 vec3 col=albedo*(ambient+warm*diffuse*1.12+bounce*.72+glow+cool*kicker*1.5)*ao;
 // A moving exterior source in camera space. Cast a soft shadow from the
 // head onto the shoulder opposite the source, without a second render pass.
 float gloss=mat==2.?.11:mat==7.?.12:cloth>.5?.08:metal>.5?.8:.46;
 if(dot(sourceRGB,sourceRGB)>0.){
   float light=max(0.,dot(n,sourceDir)*.9+.1);
   float specular=max(0.,dot(r,sourceDir));
   vec3 nearest=P+sourceDir*max(0.,-dot(P,sourceDir));
   float visible=mix(1.,smoothstep(33.,64.,length(nearest)),suit);
   float glint=.62*pow(specular,13.)+2.4*pow(specular,120.);
   col+=sourceRGB*visible*ao*((albedo+.12*C)*light+gloss*glint
                            +(.08+.6*gloss)*light*rim);
 }
 // Local contact shadows beneath the brow and cheekbone, softened by
 // warm scattered light. Keep the colours of pale skin out of the shoulder.
 if(mat==7.&&suit<.5){
   vec2 cheek=vec2(abs(L.x)-23.,L.y+16.)/vec2(9.,10.);
   vec2 socket=vec2(abs(L.x)-15.,L.y-5.)/vec2(10.,8.);
   float front=smoothstep(8.,25.,L.z);
   float shade=front*(.29*exp(-dot(cheek,cheek))+.35*exp(-dot(socket,socket)));
   col*=vec3(1.-shade*.74,1.-shade,1.-shade*.94);
   col*=mix(1.04,.75,smoothstep(.43,.84,albedo.g));
   col+=vec3(.13,.037,.017)*albedo*front*pow(1.-diffuse,2.);
 }
 float spec=max(0.,dot(r,l));
 col+=(pow(spec,19.)*.39+pow(spec,130.)*1.9)*gloss*warm*ao;
 col+=gloss*(cool*pow(max(0.,r.y),5.)*.42+accent*pow(max(0.,-r.y),10.)*.25);
 col+=rim*(.16+gloss*.7)*mix(warm,cool,smoothstep(-.4,.4,n.x))*(.22+max(0.,n.y+.43));
 col+=(.11+.36*gloss)*kicker*cool;
 if(cloth>.5)col*=.86+.14*sin(2.7*(L.x+L.y))*sin(3.1*(L.x-L.y));
 // Fine abrasions, fabric weave and a contact shadow under the helmet lip.
 if(mat<1.5){
   float abrasion=step(.972,hash(floor(vec2(L.x*.37+L.y*.03,L.y*3.+L.z*.07))));
   col+=abrasion*.044*(.24+grain);
 }
 if(suit>.5)col*=mix(.4,1.,smoothstep(38.,78.,length(vec3(L.x,L.y+36.,L.z))));
 col*=.94+.12*grain;
 if(mat==4.)col=C*C*(2.4+.27*sin(t*4.))+C*.36;
 if(mat==5.||mat==6.){
   vec3 env=reflection(r);
   vec3 glass=mix(vec3(.08,.11,.19),C,.68);
   col=col*.08+env*mix(glass*1.48+.22,vec3(1.2),rim);
   col+=vec3(.18,.48,.9)*rim*.55+glow*.74;
   col+=glass*.12*pow(max(0.,dot(n,v)),2.);
 }
 // Blue-black toe with a gentle shoulder on the glass and polished seams.
 col=clamp((col*(2.51*col+.03))/(col*(2.43*col+.59)+.14),0.,1.);
 float fade=smoothstep(-171.,-120.,L.y);
 pixel=vec4(pow(col,vec3(.48))*mix(.26,1.,fade),fade);
}`;

function makeRenderer(){
 const stage=document.createElement('canvas');
 stage.width=stage.height=544;
 const gl=stage.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:false,depth:true,stencil:false});
 if(!gl)return null;
 const program=gl.createProgram();
 for(const [type,source] of [[gl.VERTEX_SHADER,vert],[gl.FRAGMENT_SHADER,frag]]){
   const shader=gl.createShader(type);
   gl.shaderSource(shader,source);gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
   gl.attachShader(program,shader);gl.deleteShader(shader);
 }
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);gl.enable(gl.DEPTH_TEST);
 const u=name=>gl.getUniformLocation(program,name);
 const loc={pose:u('pose'),expression:u('expression'),motion:u('motion'),tint:u('tint'),
   state:u('signalState'),suit:u('suit'),dir:u('sourceDir'),rgb:u('sourceRGB')};
 const head=gl.createBuffer(),body=gl.createBuffer();
 function upload(buffer,mesh){
   const data=pack(mesh);
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
   return data.length/13;
 }
 function draw(buffer,count,suit,yaw,pitch,bank){
   if(!count)return;
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
   for(let i=0;i<5;i++){
     gl.vertexAttribPointer(i,i===3?1:3,gl.FLOAT,false,52,i===4?40:i*12);gl.enableVertexAttribArray(i);
   }
   gl.uniform3f(loc.pose,yaw,pitch,bank);gl.uniform1f(loc.suit,suit);
   gl.drawArrays(gl.TRIANGLES,0,count);
 }
 let prev=null,headCount=0,bodyCount=0;
 stage.addEventListener('webglcontextlost',event=>event.preventDefault());
 stage.addEventListener('webglcontextrestored',()=>{renderer=undefined;});
 return function(p,state,time,mode){
   if(gl.isContextLost())return null;
   const e=crew.emotion(state),suited=suitsPilot(p),open=hasFace(p);
   if(prev!==p){
     const mesh=buildPilot(p);
     headCount=upload(head,mesh.head);
     bodyCount=upload(body,mesh.body);
     gl.uniform3fv(loc.tint,rgb(p.color));
     prev=p;
   }
   const motion=pilotMotion(p,state,time,mode,e,open);
   const {base,yaw,pitch,steer,bank,blink,tension,glance,glanceY,recoil,breath}=motion;
   gl.uniform4f(loc.expression,blink,tension,glance,recoil);
   gl.uniform2f(loc.motion,glanceY,breath);
   // Keep the source fixed to the window as head and torso move separately.
   // Clear the shared shader's radiance whenever a view has no active light.
   const light=state.light;
   if(time&&light?.power>0&&light.color){
     const {x,y,color,power}=light,z=.62,k=1/Math.hypot(x,y,z);
     // Lift faint sources while keeping the brightest flash within range.
     const intensity=power*(1.4-.4*power);
     gl.uniform3f(loc.dir,x*k,y*k,z*k);
     gl.uniform3f(loc.rgb,color[0]*intensity,color[1]*intensity,color[2]*intensity);
   }else gl.uniform3f(loc.rgb,0,0,0);
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.uniform4f(loc.state,time,e.hurt,state.firing?.78+.22*Math.sin(time*31):0,mode==='portrait'?1:0);
   // Look past the shoulder along the pilot's course. The same model
   // still turns and braces in response to events outside the glass.
   const aft=mode==='cockpit'&&state.pull!=null;
   draw(body,bodyCount,1,aft?3.05:base*(suited?.65:.88),0,-steer*.16);
   draw(head,headCount,0,aft?2.8+(yaw-base)*.55:yaw,pitch,bank);
   return stage;
 };
}
// Keep reactions deterministic on replay. The game reports impact intensity
// as a linear decay over 1.5 seconds, so no per-frame timer is needed.
function pilotMotion(p,state,time,mode,e,open){
 const phase=p.marks[1]*Math.PI*2,steer=Math.max(-.26,Math.min(.26,(state.turn||0)*.85));
 const base=mode==='portrait'?(open?.16:.28):mode==='cockpit'?(open?.89:1.12):.38;
 const cycle=(time+phase)%(3.5+p.marks[3]*1.3);
 const age=(1-e.hurt)*1.5;
 const recoil=time&&e.hurt?Math.exp(-age*7)*Math.sin(age*20)*1.55:0;
 const reflex=time&&e.hurt?Math.max(0,1-Math.abs(age-.073)*10):0;
 const blink=time?Math.max(reflex,1-Math.abs(cycle-.34)*8,.18*e.hurt):0;
 const tension=Math.min(1,Math.max(e.hurt*1.52,e.fear,state.firing?.38:0));
 // A nearby ship draws the eyes away from their idle scan. Keep a small
 // range of neck travel for the pressure seal, especially under recoil.
 const target=state.attention,focus=time&&target?target.strength*(1-.6*reflex):0;
 const x=focus?target.x*focus:0,y=focus?target.y*focus:0;
 const turn=steer*(1-.32*focus);
 const scan=time?Math.tanh(10*Math.sin(time*1.17+phase))*.75+steer*1.8:0;
 const glance=scan*(1-focus)+x*1.13,glanceY=y*.6;
 const yaw=base+(state.look||0)+(.1+.05*e.fear)*Math.sin(time*.7+phase)*(1-.8*focus)
   +turn+x*(open?.21:.145);
 // Project a nod onto both camera axes so the side view still looks up.
 const nod=y*(open?.105:.064);
 const pitch=.025+.038*Math.sin(time*1.3+phase)+e.hurt*.11-.15*recoil-nod*Math.cos(yaw);
 const bank=-turn*.38+Math.sin(time*.93+phase)*.021+recoil*(p.marks[6]>.5?.053:-.053)+nod*Math.sin(yaw);
 const breath=time&&mode!=='portrait'&&suitsPilot(p)&&p.species!=='Optimus'
   ? .78*Math.sin(time*1.54+phase):0;
 return {base,yaw,pitch,steer,bank,blink,tension,glance,glanceY,recoil,breath};
}
function rgb(col){
 const v=parseInt(col.slice(1),16);
 return [(v>>16)/255,((v>>8)&255)/255,(v&255)/255];
}
function pack(mesh){
 const sums=new Map(),normals=[],data=new Float32Array(mesh.length*39);
 for(const f of mesh){
   if(f.n){normals.push(f.n);continue;}
   const [a,b,c]=f.v,x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=c[0]-a[0],v=c[1]-a[1],w=c[2]-a[2];
   const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u,len=Math.hypot(nx,ny,nz)||1;
   const group=f.col+(f.material||'');
   let vertices=sums.get(group);
   if(!vertices){vertices=new Map();sums.set(group,vertices);}
   const ns=f.v.map(p=>{
     // Each axis occupies an independent bin, at 0.05 model units.
     const key=(Math.round(p[0]*20)*16384+Math.round(p[1]*20))*16384+Math.round(p[2]*20);
     let s=vertices.get(key);
     if(!s){s=[0,0,0];vertices.set(key,s);}
     s[0]+=nx/len;s[1]+=ny/len;s[2]+=nz/len;return s;
   });
   normals.push(ns);
 }
 let i=0;
 const colors=new Map();
 for(let j=0;j<mesh.length;j++){
   const f=mesh[j];
   let col=colors.get(f.col);
   if(!col){col=rgb(f.col);colors.set(f.col,col);}
   for(let k=0;k<3;k++){
     const n=normals[j][k],len=Math.hypot(...n)||1;
     data.set(f.v[k],i);data[i+3]=n[0]/len;data[i+4]=n[1]/len;data[i+5]=n[2]/len;
     data.set(col,i+6);data[i+9]=material[f.material]??material.skin;
     data[i+10]=f.eyeY?f.eyeY[k]-f.v[k][1]:0;
     data[i+11]=f.brow?1:f.iris?-1:0;data[i+12]=f.mouth?f.mouth[k]:0;i+=13;
   }
 }
 return data;
}

const suitsPilot=p=>![1,2,4,8,17,21,23,24,25,26,27].includes(p.race);
// Choose flight gear from the posting as well as the crew's fleet.
// The same ship always gets the same face in the card, cockpit and results.
const bridgeSpecies=[7,11,12,15];
const hasFace=p=>!!root.PilotFace&&((p.race===27&&p.species==='Human')||[3,6,9,10,14,18,19].includes(p.race)||
  (p.bridgeDuty!==false&&bridgeSpecies.includes(p.race)));
function buildPilot(p){
 if(!suitsPilot(p)){
   const all=root.PilotXeno(p);
   return {head:hasFace(p)?root.PilotFace(p):all.filter(f=>f.joint==='head'),body:all.filter(f=>f.joint==='body')};
 }
 const open=hasFace(p);
 const base=open?root.PilotFace(p):root.PilotHelmet(p);
 const fittings=open&&bridgeSpecies.includes(p.race)?root.OfficerFittings?.(p):root.PilotHeadgear?.(p,open);
 return {head:base.concat(fittings||[]),body:root.PilotSuit(p,open)};
}
let renderer;
function paint(canvas,p,state,time,mode){
 if(!root.PilotCanopy||(suitsPilot(p)?!root.PilotHelmet||!root.PilotSuit:!root.PilotXeno))return false;
 if(renderer===undefined){
   try{renderer=makeRenderer();}catch(err){console.warn('Crew lighting unavailable',err);renderer=null;}
 }
 if(!renderer)return false;
 const riding=mode==='cockpit'&&state.pull!=null;
 const layer=riding&&!state.pull?null:renderer(p,state,time,mode);
 if(!layer&&!riding)return false;
 const comms=mode==='portrait',portrait=canvas.clientHeight>canvas.clientWidth;
 const width=comms?520:Math.min(1100,Math.max(390,Math.round((canvas.clientWidth||1100)*Math.min(1.6,root.devicePixelRatio||1))));
 const height=comms?300:Math.round(width*(canvas.clientHeight||660)/(canvas.clientWidth||1100));
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
 const ctx=canvas.getContext('2d');
 if(!ctx)return false;
 ctx.clearRect(0,0,width,height);
 ctx.save();root.PilotCanopy(ctx,width,height,p,state,time,mode);ctx.restore();
 if(riding){
   if(layer){
     const t=state.pull,scale=Math.min(width*(portrait?.0035:.00185),height*.0033)*(1.32-.32*t);
     const x=width*(-.34+.54*t),y=height*(1.07-.36*t);
     ctx.drawImage(layer,x-160*scale,y-100*scale,320*scale,320*scale);
   }
   return true;
 }
 const x=width*(comms?.49:portrait?.36:.25),y=height*(comms?.43:portrait?.62:.56);
 const scale=(comms?1.64:Math.min(width*(portrait?.0052:.0022),height*.00365))*
  (suitsPilot(p)?1:.9);
 ctx.drawImage(layer,x-160*scale,y-100*scale,320*scale,320*scale);
 return true;
}
if(typeof module==='object'&&module.exports){
  module.exports={buildPilot,pack,pilotMotion};return;
}
if(!crew)return;
const fallback={draw:crew.draw,drawInterior:crew.drawInterior};
crew.draw=function(canvas,p,state={},time=0){
 if(!paint(canvas,p,state,time,'portrait'))fallback.draw(canvas,p,state,time);
};
crew.drawInterior=function(canvas,p,state={},time=0,mode='captain'){
 if(!paint(canvas,p,state,time,mode))fallback.drawInterior(canvas,p,state,time,mode);
};
})(globalThis);
