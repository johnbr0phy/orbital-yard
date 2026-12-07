import * as THREE from './assets/three/three.module.js';

export const STRIDE=16;
export const TIERS=Object.freeze([
  Object.freeze({name:'Low',hulls:600,shots:650,blasts:80,ratio:.7}),
  Object.freeze({name:'Balanced',hulls:1400,shots:1200,blasts:150,ratio:1}),
  Object.freeze({name:'High',hulls:2600,shots:2200,blasts:240,ratio:1.25})
]);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function angleMix(a,b,t){return a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;}
// +X is the ship's forward direction. Rotation preserves all three body axes.
export function shipMatrix(out,at,x,y,z,yaw,pitch,roll,length){
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
  const fx=cy*cp,fy=sp,fz=sy*cp,ux=-cy*sp,uy=cp,uz=-sy*sp,rx=-sy,rz=cy;
  out[at]=fx*length;out[at+1]=fy*length;out[at+2]=fz*length;out[at+3]=0;
  out[at+4]=(ux*cr+rx*sr)*length;out[at+5]=uy*cr*length;out[at+6]=(uz*cr+rz*sr)*length;out[at+7]=0;
  out[at+8]=(rx*cr-ux*sr)*length;out[at+9]=-uy*sr*length;out[at+10]=(rz*cr-uz*sr)*length;out[at+11]=0;
  out[at+12]=x;out[at+13]=y;out[at+14]=z;out[at+15]=1;
}

// CPU view selection is linear in population, with a strict geometry budget.
// Pass persistent output arrays: this loop creates no objects or vectors per ship.
export function selectShips(frame,view,radii,tier,out){
  const a=frame.previous||frame.current,b=frame.current,t=clamp(frame.alpha??1,0,1),n=frame.count;
  const e=view.eye,r=view.right,u=view.up,f=view.forward,tan=view.tan,aspect=view.aspect;
  const sidePad=Math.hypot(1,tan*aspect),upPad=Math.hypot(1,tan);
  let hulls=0,points=0,culled=0,alive=0,engines=0;
  out.counts.fill(0);
  // Interleave factions and visit capitals/frigates before fighters. Large
  // silhouettes retain geometry when a crowded overview reaches its budget.
  const perFleet=n/23;
  for(let k=0;k<n;k++){
    const i=Number.isInteger(perFleet)?(k%23)*perFleet+perFleet-1-Math.floor(k/23):k,o=i*STRIDE;
    if(b[o+10]<.5)continue;alive++;
    const x=a[o]+(b[o]-a[o])*t,y=a[o+1]+(b[o+1]-a[o+1])*t,z=a[o+2]+(b[o+2]-a[o+2])*t;
    const dx=x-e[0],dy=y-e[1],dz=z-e[2],depth=dx*f[0]+dy*f[1]+dz*f[2];
    const key=Math.round(b[o+8])*3+Math.round(b[o+9]),length=b[o+6],radius=(radii[key]||.7)*length;
    const side=dx*r[0]+dy*r[1]+dz*r[2],up=dx*u[0]+dy*u[1]+dz*u[2];
    if(depth+radius<1||depth-radius>100000||Math.abs(side)>depth*tan*aspect+radius*sidePad||Math.abs(up)>depth*tan+radius*upPad){culled++;continue;}
    const pix=radius*view.height/Math.max(1,depth*tan),detailed=pix>4&&hulls<tier.hulls,thrust=b[o+11]>.08&&pix>2&&engines<tier.hulls;
    let py=0,pp=0;
    if(detailed||thrust){py=angleMix(a[o+3],b[o+3],t);pp=angleMix(a[o+4],b[o+4],t);}
    if(detailed){
      const idx=out.counts[key]++;
      shipMatrix(out.matrices[key],idx*16,x,y,z,py,pp,angleMix(a[o+5],b[o+5],t),length);hulls++;
    }else{
      const p=points*3;out.positions[p]=x;out.positions[p+1]=y;out.positions[p+2]=z;
      out.fleets[points]=b[o+8];out.sizes[points]=clamp(pix*.8,1.15,4.5);points++;
    }
    if(thrust){
      const p=engines*3,cp=Math.cos(pp),back=length*.43;
      out.engines[p]=x-Math.cos(py)*cp*back;out.engines[p+1]=y-Math.sin(pp)*back;out.engines[p+2]=z-Math.sin(py)*cp*back;
      out.burn[engines]=clamp(pix*.09*(.35+b[o+11]),1.5,13);engines++;
    }
  }
  out.hulls=hulls;out.points=points;out.culled=culled;out.alive=alive;out.engineCount=engines;
  return out;
}

function makePool(max){return Array.from({length:max},()=>({active:false,from:[0,0,0],to:[0,0,0]}));}
function tint(fleets,id){return fleets[id]?.beam||fleets[id]?.color||[.6,.75,1];}
// A single batch holds the flash, secondary ruptures and glowing fragments.
// Death events already include the lost hull's velocity, dimensions and fleet.
const MAX_BREAKUP_SPRITES=7;
export function createBreakupBatch(fleets){
  const capacity=TIERS[TIERS.length-1].blasts,sprites=capacity*MAX_BREAKUP_SPRITES;
  const slots=Array.from({length:capacity},()=>({active:false,from:[0,0,0],velocity:[0,0,0],parts:new Float32Array(MAX_BREAKUP_SPRITES*6)}));
  const batch={positions:new Float32Array(sprites*3),sizes:new Float32Array(sprites),colors:new Float32Array(sprites*3),shapes:new Float32Array(sprites*3),count:0,explosions:0};
  let cursor=0;
  function add(event){
    if(!event.from)return;
    const kind=clamp(event.kind|0,0,2);
    // Keep a live capital rupture on screen when a wave of fighters dies.
    let victim=cursor;
    for(let n=0;n<slots.length;n++){
      const i=(cursor+n)%slots.length,s=slots[i];
      if(!s.active||event.time>=s.time+s.duration){victim=i;break;}
      if(s.kind<slots[victim].kind||s.kind===slots[victim].kind&&s.time<slots[victim].time)victim=i;
    }
    const s=slots[victim];
    if(s.active&&event.time<s.time+s.duration&&s.kind>kind)return;
    cursor=(victim+1)%slots.length;s.active=true;s.kind=kind;s.time=event.time;
    s.duration=clamp(event.duration||(kind===2?3:1.4),.5,4);
    s.size=clamp(event.size||30,8,900);s.color=tint(fleets,event.fleet);
    for(let d=0;d<3;d++){s.from[d]=event.from[d];s.velocity[d]=event.velocity?.[d]||0;}
    const seed=(event.target??event.source??0)*1.731,speed=Math.hypot(...s.velocity);
    const fx=speed?s.velocity[0]/speed:Math.cos(seed),fy=speed?s.velocity[1]/speed:0,fz=speed?s.velocity[2]/speed:Math.sin(seed);
    const flat=Math.hypot(fx,fz),rx=flat?-fz/flat:1,rz=flat?fx/flat:0;
    const ux=fy*rz,uy=fz*rx-fx*rz,uz=-fy*rx;
    s.n=kind===2?7:kind===1?6:4;
    for(let j=1;j<s.n;j++){
      const i=j*6,secondary=j<=kind,phase=seed+j*2.39996;
      // Magazine ruptures travel from stern to bow. Detached fragments fan
      // out from different points on the keel, retaining the wreck's drift.
      const along=secondary?(j===1?-.33:.36):Math.sin(phase*1.83)*.38;
      s.parts[i]=fx*along;s.parts[i+1]=fy*along;s.parts[i+2]=fz*along;
      const longitudinal=secondary?0:Math.cos(phase*1.37)*.45;
      const radial=secondary?0:.35+.08*j,side=Math.cos(phase)*radial,up=Math.sin(phase)*radial;
      s.parts[i+3]=fx*longitudinal+rx*side+ux*up;
      s.parts[i+4]=fy*longitudinal+uy*up;
      s.parts[i+5]=fz*longitudinal+rz*side+uz*up;
    }
  }
  function write(time,view,tier,inView){
    let count=0,explosions=0;
    // When the tier fills up, a capital near the Action camera still gets
    // all of its sprites before the smaller, shorter bursts.
    for(let kind=2;kind>=0;kind--)for(const s of slots){
      if(!s.active||s.kind!==kind)continue;
      const age=time-s.time;
      if(age>=s.duration){s.active=false;continue;}
      if(age<0||explosions>=tier.blasts)continue;
      const cx=s.from[0]+s.velocity[0]*age,cy=s.from[1]+s.velocity[1]*age,cz=s.from[2]+s.velocity[2]*age;
      if(!inView(cx,cy,cz,s.size*(1+age)))continue;
      explosions++;
      const distance=Math.max(30,Math.hypot(cx-view.eye[0],cy-view.eye[1],cz-view.eye[2]));
      const pixels=s.size*view.height/(distance*view.tan);
      for(let j=0;j<s.n;j++){
        const core=j<=kind,delay=core&&j>0?(j===1?.18:.36)*s.duration:0,elapsed=age-delay;
        if(elapsed<0)continue;
        const life=elapsed/(s.duration-delay),fade=1-life;
        const i=j*6,o=count*3,x=s.parts[i+3],y=s.parts[i+4],z=s.parts[i+5];
        batch.positions[o]=cx+(s.parts[i]+x*elapsed)*s.size;
        batch.positions[o+1]=cy+(s.parts[i+1]+y*elapsed)*s.size;
        batch.positions[o+2]=cz+(s.parts[i+2]+z*elapsed)*s.size;
        if(core){
          const scale=j===0?1:.55;
          batch.sizes[count]=clamp(pixels*scale*(.55+1.2*Math.sqrt(life)),2,j===0?110:58);
          batch.shapes[o+2]=j===0?-(life+.001):-(2+life);
        }else{
          batch.sizes[count]=clamp(pixels*(.14+.18*fade),1.5,32);
          batch.shapes[o+2]=1;
        }
        // Project the fragment trajectory (or the secondary vent's keel)
        // onto the image plane to orient the point sprite without geometry.
        const ax=core?s.parts[i]:x,ay=core?s.parts[i+1]:y,az=core?s.parts[i+2]:z;
        const sx=ax*view.right[0]+ay*view.right[1]+az*view.right[2],sy=-(ax*view.up[0]+ay*view.up[1]+az*view.up[2]);
        const projected=Math.hypot(sx,sy);
        batch.shapes[o]=projected?sx/projected:1;batch.shapes[o+1]=projected?sy/projected:0;
        // The initial incandescent flash cools into the destroyed fleet's colour.
        const hot=Math.exp(-elapsed*(core?7:3)),intensity=fade*(core?1.25:1.6);
        batch.colors[o]=(s.color[0]*(1-hot)+1.5*hot)*intensity;
        batch.colors[o+1]=(s.color[1]*(1-hot)+1.17*hot)*intensity;
        batch.colors[o+2]=(s.color[2]*(1-hot)+.79*hot)*intensity;
        count++;
      }
    }
    batch.count=count;batch.explosions=explosions;return batch;
  }
  return Object.assign(batch,{add,write,reset(){for(const s of slots)s.active=false;cursor=0;batch.count=batch.explosions=0;}});
}

function uploadPrefix(attribute,count){
  attribute.clearUpdateRanges();
  if(count>0){attribute.addUpdateRange(0,count);attribute.needsUpdate=true;}
}

function createGL({canvas,models,fleets}){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance',preserveDrawingBuffer:false});
  if(!gl)throw new Error('WebGL2 unavailable');
  const renderer=new THREE.WebGLRenderer({canvas,context:gl,antialias:false,powerPreference:'high-performance'});
  renderer.setClearColor(0x030710);renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(52,1,2,100000);
  scene.add(new THREE.HemisphereLight(0xc2d7ff,0x141624,2));
  const key=new THREE.DirectionalLight(0xffecd4,2.8);key.position.set(1,2,1);scene.add(key);
  const meshes=[],radii=new Float32Array(69),counts=new Uint16Array(69),matrices=[];
  for(const m of models.models){
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(m.positions,3));
    geometry.setIndex(m.indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
    const c=tint(fleets,m.fleet),color=new THREE.Color().setRGB(.31+c[0]*.28,.34+c[1]*.28,.4+c[2]*.28);
    const mat=new THREE.MeshLambertMaterial({color,emissive:new THREE.Color().setRGB(c[0]*.018,c[1]*.018,c[2]*.018),flatShading:true,side:THREE.DoubleSide});
    const mesh=new THREE.InstancedMesh(geometry,mat,600);mesh.count=0;mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(mesh);
    const id=m.fleet*3+m.kind;meshes[id]=mesh;radii[id]=geometry.boundingSphere.radius;matrices[id]=mesh.instanceMatrix.array;
  }
  if(meshes.length!==69||meshes.some(m=>!m))throw new Error('Incomplete fleet model pack');
  const maxShips=13800;
  const out={counts,matrices,positions:new Float32Array(maxShips*3),sizes:new Float32Array(maxShips),fleets:new Uint8Array(maxShips),engines:new Float32Array(2600*3),burn:new Float32Array(2600)};
  const spriteVertex=`attribute float pointSize;attribute vec3 tint;varying vec3 vTint;uniform float pixelRatio;
#ifdef BREAKUP
    attribute vec3 shape;varying vec3 vShape;
#endif
    void main(){
#ifdef BREAKUP
      vShape=shape;
#endif
      vTint=tint;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_PointSize=pointSize*pixelRatio;
    }`;
  const spriteFragment=`precision highp float;varying vec3 vTint;uniform float softness;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float a=pow(1.-d,softness);gl_FragColor=vec4(vTint,a);}`;
  const breakupFragment=`precision highp float;
    varying vec3 vTint,vShape;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;float d=length(p);if(d>1.)discard;
      float a;
      if(vShape.z< -1.5){
        float age=-vShape.z-2.,along=dot(p,vShape.xy),across=dot(p,vec2(-vShape.y,vShape.x));
        float vent=exp(-3.*along*along-36.*across*across);
        a=exp(-5.*d*d)*.55+vent*(.3+.7*exp(-age*5.));
      }else if(vShape.z<0.){
        float age=-vShape.z,edge=.18+.7*min(1.,age*2.4);
        float ring=1.-smoothstep(.015,.10,abs(d-edge));
        a=exp(-5.*d*d)*(.46+.54*exp(-age*6.))+ring*.48*(1.-smoothstep(.15,.66,age));
      }else{
        vec2 axis=vShape.xy;float along=dot(p,axis),across=dot(p,vec2(-axis.y,axis.x));
        float wake=exp(-18.*across*across)*smoothstep(-1.,.45,along)*(1.-smoothstep(.45,.95,along));
        a=wake*(.45+.55*smoothstep(-.3,.55,along));
      }
      gl_FragColor=vec4(vTint,a*(1.-smoothstep(.85,1.,d)));
    }`;
  function points(cap,positions,sizes,softness,breakup=null){
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('pointSize',new THREE.BufferAttribute(sizes,1).setUsage(THREE.DynamicDrawUsage));
    if(breakup)geo.setAttribute('shape',new THREE.BufferAttribute(breakup.shapes,3).setUsage(THREE.DynamicDrawUsage));
    const colors=breakup?.colors||new Float32Array(cap*3);geo.setAttribute('tint',new THREE.BufferAttribute(colors,3).setUsage(THREE.DynamicDrawUsage));
    const mat=new THREE.ShaderMaterial({defines:breakup?{BREAKUP:1}:{},vertexShader:spriteVertex,fragmentShader:breakup?breakupFragment:spriteFragment,uniforms:{pixelRatio:{value:1},softness:{value:softness}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
    const mesh=new THREE.Points(geo,mat);mesh.frustumCulled=false;geo.setDrawRange(0,0);scene.add(mesh);return {geo,mat,mesh,colors};
  }
  const distant=points(maxShips,out.positions,out.sizes,1.4),engines=points(2600,out.engines,out.burn,1.2);
  for(let i=0;i<engines.colors.length;i+=3){engines.colors[i]=.28;engines.colors[i+1]=.58;engines.colors[i+2]=1.3;}
  const breakups=createBreakupBatch(fleets);
  const blastsDraw=points(breakups.sizes.length,breakups.positions,breakups.sizes,1.7,breakups);
  const shots=makePool(2200);let shotCursor=0;
  const beamGeo=new THREE.InstancedBufferGeometry();beamGeo.setAttribute('position',new THREE.Float32BufferAttribute([0,-1,0,1,-1,0,0,1,0,1,1,0],3));beamGeo.setIndex([0,1,2,2,1,3]);
  const starts=new Float32Array(2200*3),ends=new Float32Array(2200*3),inks=new Float32Array(2200*3),widths=new Float32Array(2200);
  for(const [name,data,size] of [['start',starts,3],['end',ends,3],['ink',inks,3],['width',widths,1]])beamGeo.setAttribute(name,new THREE.InstancedBufferAttribute(data,size).setUsage(THREE.DynamicDrawUsage));
  const beamMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,
    vertexShader:`attribute vec3 start,end,ink;attribute float width;varying vec3 vInk;varying float edge;void main(){vec3 delta=end-start;vec3 side=cross(delta,cameraPosition-start);side/=max(.001,length(side));vec3 p=mix(start,end,position.x)+side*position.y*width;vInk=ink;edge=position.y;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader:`precision highp float;varying vec3 vInk;varying float edge;void main(){float a=pow(max(0.,1.-abs(edge)),.7);gl_FragColor=vec4(mix(vInk,vec3(1.8),pow(a,6.)*.5),a);}`});
  const beamMesh=new THREE.Mesh(beamGeo,beamMaterial);beamMesh.frustumCulled=false;beamGeo.instanceCount=0;scene.add(beamMesh);
  // Static stars and a shaded planet give scale without a postprocessing pass.
  const starGeo=new THREE.BufferGeometry(),stars=new Float32Array(2200*3);let seed=314159;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  for(let i=0;i<2200;i++){const z=random()*2-1,a=random()*Math.PI*2,r=36000+random()*16000,q=Math.sqrt(1-z*z);stars.set([Math.cos(a)*q*r,z*r,Math.sin(a)*q*r],i*3);}
  starGeo.setAttribute('position',new THREE.BufferAttribute(stars,3));const starMat=new THREE.PointsMaterial({size:13,color:0x8799bb,transparent:true,opacity:.64,depthWrite:false});scene.add(new THREE.Points(starGeo,starMat));
  const planetGeo=new THREE.SphereGeometry(5600,48,24),planetMat=new THREE.ShaderMaterial({vertexShader:`varying vec3 n,p;void main(){n=normalMatrix*normal;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`precision highp float;varying vec3 n,p;void main(){float light=max(.02,dot(normalize(n),normalize(vec3(-.7,.4,.4))));float bands=sin(p.y*.0013+sin(p.x*.0009)*1.7)*.5+.5;vec3 c=mix(vec3(.025,.045,.085),vec3(.08,.16,.22),bands);float rim=pow(1.-abs(normalize(n).z),4.);gl_FragColor=vec4(c*light+vec3(.04,.16,.3)*rim*.45,1.);}`});
  const planet=new THREE.Mesh(planetGeo,planetMat);planet.position.set(-14000,-11000,-19000);scene.add(planet);
  let tierId=1,width=1,height=1,ratio=1,lastStats={},disposed=false;
  const eye=[0,0,0],right=[0,0,0],up=[0,0,0],forward=[0,0,0],view={eye,right,up,forward,tan:Math.tan(26*Math.PI/180),aspect:1,height:1};
  function resize(){
    width=Math.max(1,canvas.clientWidth||globalThis.innerWidth||1280);height=Math.max(1,canvas.clientHeight||globalThis.innerHeight||720);
    ratio=Math.min(globalThis.devicePixelRatio||1,TIERS[tierId].ratio);renderer.setPixelRatio(ratio);renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();
    for(const p of [distant,engines,blastsDraw])p.mat.uniforms.pixelRatio.value=ratio;
  }
  function addEvents(events){
    for(const e of events||[]){
      if(e.type==='death'){breakups.add(e);continue;}
      if(e.type!=='shot'||!e.from||!e.to)continue;
      const slot=shots[shotCursor];shotCursor=(shotCursor+1)%shots.length;
      slot.active=true;slot.from[0]=e.from[0];slot.from[1]=e.from[1];slot.from[2]=e.from[2];slot.to[0]=e.to[0];slot.to[1]=e.to[1];slot.to[2]=e.to[2];
      slot.time=e.time;slot.duration=clamp(e.duration||.45,.08,4);slot.fleet=e.fleet;slot.weapon=e.weapon;
    }
  }
  function inView(x,y,z,pad=0){
    const dx=x-eye[0],dy=y-eye[1],dz=z-eye[2],d=dx*forward[0]+dy*forward[1]+dz*forward[2];
    return d+pad>1&&Math.abs(dx*right[0]+dy*right[1]+dz*right[2])<d*view.tan*view.aspect+pad&&Math.abs(dx*up[0]+dy*up[1]+dz*up[2])<d*view.tan+pad;
  }
  function effects(time){
    const tier=TIERS[tierId];let count=0;
    for(const s of shots){if(!s.active)continue;const age=time-s.time;if(age>s.duration+.12){s.active=false;continue;}if(age<0||count>=tier.shots)continue;
      const beam=s.weapon==='beam',q=clamp(age/s.duration,0,1),tail=beam?0:Math.max(0,q-Math.min(.22,.045/s.duration));
      const head=beam?1:q,x=s.from[0]+(s.to[0]-s.from[0])*head,y=s.from[1]+(s.to[1]-s.from[1])*head,z=s.from[2]+(s.to[2]-s.from[2])*head;
      if(!inView(x,y,z,140)&&!inView(...s.from,140))continue;
      const at=count*3,c=tint(fleets,s.fleet);for(let d=0;d<3;d++){starts[at+d]=s.from[d]+(s.to[d]-s.from[d])*tail;ends[at+d]=s.from[d]+(s.to[d]-s.from[d])*head;inks[at+d]=c[d]*1.5;}
      widths[count]=(s.weapon==='artillery'?4:beam?2.4:1.6);count++;
    }
    beamGeo.instanceCount=count;for(const name of ['start','end','ink','width']){const a=beamGeo.attributes[name];uploadPrefix(a,count*a.itemSize);}
    breakups.write(time,view,tier,inView);
    blastsDraw.geo.setDrawRange(0,breakups.count);
    for(const a of Object.values(blastsDraw.geo.attributes))uploadPrefix(a,breakups.count*a.itemSize);
    return {shots:count,explosions:breakups.explosions,fragments:breakups.count};
  }
  function render(frame){
    if(disposed||!frame.current)return;
    if(canvas.clientWidth!==width||canvas.clientHeight!==height)resize();
    camera.position.fromArray(frame.eye);camera.up.set(0,1,0);camera.lookAt(...frame.target);camera.updateMatrixWorld();
    const m=camera.matrixWorld.elements;for(let d=0;d<3;d++){eye[d]=frame.eye[d];right[d]=m[d];up[d]=m[4+d];forward[d]=-m[8+d];}
    view.aspect=width/height;view.height=height;
    selectShips(frame,view,radii,TIERS[tierId],out);
    for(let i=0;i<69;i++){meshes[i].count=counts[i];uploadPrefix(meshes[i].instanceMatrix,counts[i]*16);}
    for(let i=0;i<out.points;i++){const c=tint(fleets,out.fleets[i]),p=i*3;distant.colors[p]=c[0]*.7+.12;distant.colors[p+1]=c[1]*.7+.12;distant.colors[p+2]=c[2]*.7+.12;}
    distant.geo.setDrawRange(0,out.points);engines.geo.setDrawRange(0,out.engineCount);
    for(const a of Object.values(distant.geo.attributes))uploadPrefix(a,out.points*a.itemSize);
    for(const name of ['position','pointSize']){const a=engines.geo.attributes[name];uploadPrefix(a,out.engineCount*a.itemSize);}
    const fx=effects(frame.time);renderer.render(scene,camera);
    lastStats={type:'WebGL2',tier:TIERS[tierId].name,pixelRatio:ratio,hulls:out.hulls,points:out.points,culled:out.culled,alive:out.alive,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,...fx};
  }
  resize();
  return {render,addEvents,resize,setTier(id){id=clamp(Math.round(id),0,2);if(id!==tierId){tierId=id;resize();}},stats:()=>lastStats,
    reset(){for(const s of shots)s.active=false;shotCursor=0;breakups.reset();},
    dispose(){disposed=true;scene.traverse(o=>{o.geometry?.dispose();if(o.material)for(const m of [].concat(o.material))m.dispose();});renderer.dispose();}};
}

// A transparent fallback for devices without WebGL2. It is labelled as a map,
// retains the real full simulation and uses the same camera and event stream.
function createMap({canvas,fleets}){
  // A failed WebGL renderer may have claimed the canvas context.
  const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('A graphics context could not be created');
  let width=1,height=1,stats={},events=[],tier=1;
  function resize(){width=canvas.clientWidth||1280;height=canvas.clientHeight||720;canvas.width=width;canvas.height=height;}
  resize();
  function render(frame){
    if(canvas.clientWidth!==width||canvas.clientHeight!==height)resize();
    ctx.fillStyle='#040a14';ctx.fillRect(0,0,width,height);
    const b=frame.current,a=frame.previous||b,t=clamp(frame.alpha??1,0,1),scale=Math.min(width,height)/Math.max(2000,Math.hypot(...frame.eye.map((v,i)=>v-frame.target[i]))*1.3);
    let alive=0,visible=0;
    for(let f=0;f<fleets.length;f++){
      const c=tint(fleets,f);ctx.fillStyle=`rgb(${c.map(x=>Math.round(x*210+35)).join(',')})`;ctx.beginPath();
      for(let i=f*600;i<Math.min(frame.count,(f+1)*600);i++){const o=i*16;if(b[o+10]<.5)continue;alive++;
        const x=(a[o]+(b[o]-a[o])*t-frame.target[0])*scale+width*.5,y=(a[o+2]+(b[o+2]-a[o+2])*t-frame.target[2])*scale+height*.5;
        if(x<0||x>width||y<0||y>height)continue;const size=clamp(b[o+6]*scale*.25,1,5);ctx.rect(x,y,size,size*.65);visible++;
      }ctx.fill();
    }
    events=events.filter(e=>frame.time-e.time<(e.duration||(e.type==='death'?1.4:.3)));
    for(const e of events){const age=frame.time-e.time;if(age<0)continue;const c=tint(fleets,e.fleet),x=(e.from[0]-frame.target[0])*scale+width*.5,y=(e.from[2]-frame.target[2])*scale+height*.5;
      if(e.type==='death'){
        const life=age/(e.duration||1.4),cx=x+(e.velocity?.[0]||0)*age*scale,cy=y+(e.velocity?.[2]||0)*age*scale;
        const radius=clamp((e.size||30)*scale*(.42+life),2,55);
        ctx.strokeStyle=`rgba(${c.map(v=>Math.round(v*255)).join(',')},${1-life})`;
        ctx.beginPath();ctx.arc(cx,cy,radius,0,Math.PI*2);ctx.stroke();
        ctx.fillStyle=`rgba(255,216,166,${Math.exp(-age*3)*(1-life)})`;
        ctx.beginPath();ctx.arc(cx,cy,Math.max(1,radius*.46),0,Math.PI*2);ctx.fill();
      }
      else{ctx.strokeStyle=`rgba(${c.map(v=>Math.round(v*255)).join(',')},.65)`;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo((e.to[0]-frame.target[0])*scale+width*.5,(e.to[2]-frame.target[2])*scale+height*.5);ctx.stroke();}
    }
    stats={type:'Canvas map',tier:TIERS[tier].name,alive,hulls:0,points:visible,drawCalls:0,triangles:0,shots:events.length};
  }
  return {render,resize,addEvents(es){events.push(...es);if(events.length>900)events.splice(0,events.length-900);},reset(){events=[];},setTier(i){tier=clamp(i,0,2);},stats:()=>stats,dispose(){events=[];}};
}

export function createWarRenderer(options){
  // Probe before choosing a context, so the Canvas fallback can use this element.
  const probe=document.createElement('canvas');const supported=!!probe.getContext('webgl2');
  if(supported){probe.getContext('webgl2').getExtension('WEBGL_lose_context')?.loseContext();return createGL(options);}
  return createMap(options);
}
