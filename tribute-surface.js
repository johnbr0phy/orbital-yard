/* Near-ground detail for Tribute. The globe and cities stay in the cosmos
   pass. These concentric rings resolve the last few kilometres, from a metre
   under the camera to hundreds of metres at the horizon. Heights, vegetation
   and the flight floor all sample the same planet-fixed, periodic noise. */
window.TributeSurface = (() => {
  "use strict";
  const U = window.ArmadaUniverse;
  const {add, sub, mul, dot, cross, norm, len} = U.v;
  const mix = (a,b,t) => a + (b-a)*t;
  const smooth = t => t*t*(3-2*t);
  const ramp = (a,b,x) => smooth(Math.max(0,Math.min(1,(x-a)/(b-a))));
  const ports = new WeakMap();
  // Surface materials shared by the near-ground shaders. Industrial worlds
  // have a landing strip and a skyline in place of the tidal inlet.
  const materials={desert:1,mars:1,lava:2,hive:2,dead:2,ice:3,city:4,forge:4,machine:5};

  // Search the sunset arc near the battle pole for a bay clear of city meshes.
  function coast(s) {
    if (ports.has(s)) return ports.get(s);
    const pole = norm(sub([0,1,0],mul(s.sunDir,s.sunDir[1])));
    const side = cross(s.sunDir,pole);
    let score = -Infinity, up;
    for (let i=-17; i<=17; ++i) {
      const theta=i*.01, p=add(mul(pole,Math.cos(theta)),mul(side,Math.sin(theta)));
      const dir=add(mul(p,Math.cos(.06)),mul(s.sunDir,Math.sin(.06)));
      const free=Math.min(...s.cities.map(c=>len(sub(c.dir,dir))*s.R-c.core*1.7));
      const fit=Math.min(free,24000)-Math.abs(i)*270;
      if (fit>score) { score=fit; up=dir; }
    }
    const right=norm(cross(s.sunDir,up)), toward=cross(up,right);
    const rand=U.random(Math.imul(s.i+1,0xcabf25)), kind=s.def.biome;
    const material=materials[kind]||0;
    // The channel width, sinuosity, side of approach and headland change
    // with the world seed. Preserve the original jungle moon fly-through.
    const shape=s.i===6?[1,182,1,1]:
      [rand()<.5?-1:1,230+rand()*(kind==='ocean'?1200:390),.48+rand()*1.56,.52+rand()*1.14];
    const island=s.i===6?[1120,1750,410,.66]:
      [940+rand()*760,1000+rand()*1960,rand()<.4?-500:245+rand()*370,.31+rand()*.78];
    if(s.i===10){shape.splice(0,4,-1,325,.64,1.26);island.splice(0,4,1440,2500,620,.31);}
    const bay={up,right,toward,material,shape,island};
    ports.set(s,bay);
    return bay;
  }

  const random = U.random(0x43525354);
  const grid = Uint8Array.from({length:64**3},()=>random()*256);
  const cell=(i,j,k)=>grid[(i&63)+((j&63)<<6)+((k&63)<<12)]/255;
  function layer(x,y,z) {
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z),u=smooth(x-i),v=smooth(y-j);
    const slice=h=>mix(mix(cell(i,j,h),cell(i+1,j,h),u),mix(cell(i,j+1,h),cell(i+1,j+1,h),u),v);
    return mix(slice(k),slice(k+1),smooth(z-k))-.5;
  }

  // CPU counterpart to terrain() below, in metres above mean sea level.
  function height(s,dir) {
    const p=mul(dir,s.R), bay=coast(s), b=s.biome;
    const n=f=>layer(p[0]*f+s.seed,p[1]*f+s.seed,p[2]*f+s.seed);
    const a=n(.00012),d=n(.00057),e=n(.0016),f=n(.0055),g=n(.018);
    let h=(.48-b.level)*1200+1450*a+560*d+220*e+68*f+15*g;
    const r=len(sub(dir,bay.up))*s.R;
    if (r<9500) {
      const [side,width,bend,lift]=bay.shape,[dx,dy,size,squash]=bay.island;
      const x=dot(p,bay.right)*side,y=dot(p,bay.toward);
      const bank=-x-width+65*Math.sin(y*bend*.006)+42*Math.sin(y*bend*.0125)+85*e+28*f;
      const cove=size-Math.hypot((x-dx)*.94,(y-dy)*squash)+220*e;
      const shore=Math.max(bank,cove);
      const ridge=(95+240*d+340*e+98*f+14*g)*ramp(0,650,shore);
      h=mix((.225*shore+ridge+10*g)*lift,h,ramp(3100,9500,r));
      if(bay.material>=4)h=mix(0,h,ramp(5100,9500,r));
    }
    if(bay.material===1) {
      const phase=dot(p,bay.toward)*.028+dot(p,bay.right)*.013+4.6*e+5*d+1.1*f;
      h=Math.max(h,4+(17+10*f)*(1-Math.cos(phase))+10*(.5+e));
    }
    let mask=1;
    for (const c of s.cities) mask=Math.min(mask,ramp(1.25,1.7,len(sub(p,mul(c.dir,s.R)))/c.core));
    if(bay.material>=4&&r<5000) {
      const x=dot(p,bay.right)*.01, y=dot(p,bay.toward)*.01;
      const i=Math.round(x),j=Math.round(y);
      if(Math.abs(i)>=3&&Math.abs(i)<=22&&Math.abs(j)<=40) {
        const t=.5+.5*Math.sin(i*1.781+j*1.167+s.seed);
        const roof=35+220*t**3;
        return roof*(1-ramp(.39,.5,Math.max(Math.abs(x-i),Math.abs(y-j))));
      }
    }
    return Math.min(1750,Math.max(0,h*b.rough))*mask;
  }

  const VS=`#version 300 es
precision highp float;
precision highp sampler3D;
layout(location=0) in vec3 ring;
uniform mat4 vp;
uniform sampler3D field;
uniform vec3 up, east, north, port, right, toward;
uniform float radius, altitude, seed, seaLevel, rough, spread;
uniform vec4 shape, island;
uniform int material;
uniform vec4 cities[16];
uniform int count;
out vec3 rel;
out vec3 point;
out vec3 slope;
out float h;
out float opacity;

float sampleAt(vec3 p, float f) {
  vec3 q=p*f+seed, u=fract(q);
  return textureLod(field,(floor(q)+u*u*(3.-2.*u)+.5)/64.,0.).r-.5;
}
float terrain(vec3 p) {
  float a=sampleAt(p,.00012), d=sampleAt(p,.00057), e=sampleAt(p,.0016);
  float f=sampleAt(p,.0055), g=sampleAt(p,.018);
  float h0=(.48-seaLevel)*1200.+1450.*a+560.*d+220.*e+68.*f+15.*g;
  float r=length(p-port);
  if (r<9500.) {
    float x=dot(p,right)*shape.x, y=dot(p,toward);
    float bank=-x-shape.y+65.*sin(y*shape.z*.006)+42.*sin(y*shape.z*.0125)+85.*e+28.*f;
    float cove=island.z-length((vec2(x,y)-island.xy)*vec2(.94,island.w))+220.*e;
    float shore=max(bank,cove);
    float ridge=(95.+240.*d+340.*e+98.*f+14.*g)*smoothstep(0.,650.,shore);
    h0=mix((.225*shore+ridge+10.*g)*shape.w,h0,smoothstep(3100.,9500.,r));
    if(material>=4)h0=mix(0.,h0,smoothstep(5100.,9500.,r));
  }
  if(material==1) {
    float phase=dot(p,toward)*.028+dot(p,right)*.013+4.6*e+5.*d+1.1*f;
    h0=max(h0,4.+(17.+10.*f)*(1.-cos(phase))+10.*(.5+e));
  }
  return h0*rough;
}
void main() {
  float r=spread*(exp(ring.z*log(1.+48000./spread))-1.);
  // Use the exact sagitta in the camera tangent plane. Subtracting two
  // planet radii directly makes fine detail jitter as the eye moves.
  float sag=r*r/(radius+sqrt(radius*radius-r*r));
  vec3 off=(ring.x*east+ring.y*north)*r-up*sag;
  point=up*radius+off;
  float mask=1.;
  for(int i=0;i<16;i++){
    if(i>=count)break;
    mask=min(mask,smoothstep(1.25,1.7,length(point-cities[i].xyz)/cities[i].w));
  }
  opacity=mask*(1.-smoothstep(24500.,47800.,r))*(1.-smoothstep(6700.,21500.,altitude));
  h=terrain(point);
  float stepM=8.+r*.006;
  slope=point/radius-mask*((terrain(point+east*stepM)-h)*east+
                            (terrain(point+north*stepM)-h)*north)/stepM;
  rel=off-up*altitude+point/radius*(.55+clamp(h,0.,1750.)*mask);
  gl_Position=vp*vec4(rel,1.);
  // The existing sea and the detailed ocean coincide. Bias a few depth
  // units toward the eye so their different tessellations do not shimmer.
  gl_Position.z-=gl_Position.w*3.58e-7;
}`;

  const FS=`#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
in vec3 rel;
in vec3 point;
in vec3 slope;
in float h;
in float opacity;
uniform sampler3D field;
uniform vec3 water, lowland, highland, peak, glow, sky, sun, light;
uniform vec3 right,toward,cityLight;
uniform int material;
uniform float time, glowStrength, haze;
out vec4 color;
float noiseAt(vec3 q) { return texture(field,q/64.).r; }
void main() {
  vec3 radial=normalize(point), dir=normalize(rel);
  vec3 n=normalize(slope);
  float distanceM=length(rel);
  float elevation=dot(radial,sun);
  float day=smoothstep(-.07,.1,elevation);
  float sunset=1.-smoothstep(.055,.325,elevation);
  vec3 sunColor=light*mix(vec3(1.),vec3(1.,.54,.25),sunset);
  float glare=max(0.,dot(dir,sun));
  float grain=noiseAt(point*.029);
  float pebble=noiseAt(point*.23);
  float grass=noiseAt(point*.81);
  float coast=1.-smoothstep(-55.,1.,h);
  vec3 horizon=mix(mix(vec3(.34,.47,.61),sky,.15),vec3(.49,.24,.19),sunset);
  horizon+=sunColor*pow(glare,11.)*(.3+sunset*.84);
  horizon=horizon*day+sky*.025;
  vec3 lit;

  if(material==1) {
    // Wind-etched slip faces on the sheltered sides of the dunes.
    float stripe=dot(point,toward)*2.7+dot(point,right)*1.2+grain*7.;
    float ripple=sin(stripe)*(1.-smoothstep(.1,3.,fwidth(stripe)));
    float direct=clamp(.125+dot(n,sun)*1.25,0.,1.);
    vec3 sand=mix(lowland,peak,.21+.44*grain+.16*pebble+.08*ripple);
    vec3 ambient=vec3(.49,.39,.36)*(.72+.45*grain+.27*pebble);
    lit=sand*(ambient+sunColor*direct*1.48)*(.12+.88*day);
    lit+=sunColor*day*.085*smoothstep(0.,.52,dot(n,sun));
  }else if(material==2&&h<0.) {
    // Hot channels between drifting rafts of basalt. The palette follows
    // the local mineral glow, from magma to the hive's green pools.
    float plates=noiseAt(point*.019+time*vec3(.018,-.012,.027));
    float cracks=abs(plates+.16*(pebble-.5)+.34*(grain-.5)-.5);
    float heat=(1.-smoothstep(.015,.095,cracks))*(.48+grain);
    float rim=1.-smoothstep(0.,6.,-h);
    lit=water*(.2+1.48*grass)+glow*(.05+.22*plates+.64*rim+heat*1.23);
    lit+=glow*glow*heat*heat*.75;
  }else if(material==3&&h<0.) {
    float fissure=abs(noiseAt(point*.009)+.055*pebble+.18*grain-.62);
    float frost=smoothstep(.001,.018,fissure);
    float shine=pow(max(0.,dot(reflect(dir,radial),sun)),110.);
    lit=mix(vec3(.045,.14,.28),mix(lowland,peak,.36+grain*.45),frost);
    lit*=vec3(.37,.53,.70)*(.54+pebble*.18+grass*.28)*(.25+day);
    lit+=sunColor*(.12+shine*.82)*(.15+grain)*day+glow*(1.-frost)*.48;
  }else if(material>=4) {
    vec2 grid=vec2(dot(point,right),dot(point,toward));
    vec2 w=max(fwidth(grid),vec2(.9));
    vec2 line=abs(fract(grid/100.)-.5)*100.;
    vec2 lanes=(1.-smoothstep(vec2(1.),w+2.,line))*min(vec2(1.),3./w);
    float avenue=max(lanes.x,lanes.y)*(1.-.8*smoothstep(4100.,8500.,length(grid)));
    float runway=1.-smoothstep(1.,3.+w.x,abs(abs(grid.x)-115.));
    runway*=1.-smoothstep(3250.,4150.,abs(grid.y));
    float blink=.33+.67*smoothstep(-.25,.75,cos(grid.y*.09-time*2.7));
    lit=mix(lowland,peak,.04+.18*grain)*(.26+.4*day*pebble);
    lit+=cityLight*(avenue*(.19+grain*.4)+runway*blink);
    lit+=sunColor*.26*pow(glare,18.)*day;
  }else if(h<0.) {
    // Three differently travelling wave trains. Angular glints survive
    // oblique viewing and become a continuous reflection in the distance.
    vec3 motion=vec3(.34,.25,-.2)*time;
    float wave=noiseAt(point*.074+motion)-.5;
    float chop=noiseAt(point.zxy*.31-motion.yzx*1.9)-.5;
    float swell=noiseAt(point*.016-motion*.53)-.5;
    float ripple=wave*.14+chop*.25+swell*.055;
    vec3 tangent=normalize(cross(radial,abs(radial.y)>.9?vec3(.8,0.,.6):vec3(0.,1.,0.)));
    vec3 normal=normalize(radial+tangent*ripple+cross(radial,tangent)*(.11*swell-.16*wave+.06*chop));
    float fresnel=pow(1.-clamp(dot(-dir,normal),0.,1.),4.);
    float reflection=clamp(dot(reflect(dir,normal),sun),0.,1.);
    vec3 shallows=mix(vec3(.036,.39,.38),water.gbr,.32);
    vec3 base=mix(water,shallows,(1.-coast)*.8);
    base*=.16+day*(.78+1.3*swell);
    vec3 reflected=mix(sky*.23,horizon,.29+.35*fresnel);
    lit=mix(base,reflected,.18+.61*fresnel+.76*ripple);
    // Narrow hot highlights over a much broader amber path.
    lit+=sunColor*day*(pow(reflection,740.)*3.8+pow(reflection,72.)*.35);
    float foam=1.-smoothstep(.25,2.8,abs(h+2.1+5.*wave+4.*swell+sin(time*1.64)));
    lit+=vec3(.66,.82,.88)*foam*(.2+.65*pebble)*day;
  } else {
    float cliff=smoothstep(.035,.36,1.-dot(n,radial));
    float wet=smoothstep(0.,9.,h);
    vec3 soil=mix(lowland,highland,smoothstep(65.,500.,h+grain*118.));
    soil=mix(soil,peak,clamp(cliff*.76+smoothstep(570.,1150.,h),0.,1.));
    soil=mix(vec3(.44,.34,.245),soil,smoothstep(2.,16.,h+grain*6.));
    float strata=.5+.5*sin(h*.44+grain*4.);
    soil*=.34+.52*pebble+.48*grain+.30*grass+.16*strata*cliff;
    float diffuse=clamp(dot(n,sun)*1.65+.07,0.,1.)*day;
    vec3 ambient=(.29*sky+.15)*(.18+day*.82);
    lit=soil*(ambient+sunColor*diffuse*1.53)*(.64+.36*wet);
    float seam=abs(pebble-.54+.12*grain);
    lit+=glow*glowStrength*smoothstep(.62,.84,grain)*(1.-smoothstep(.01,.08,seam))*1.9;
  }
  float mist=1.-exp(-distanceM*(.000052+.000030*sunset)*haze);
  if(opacity<.001)discard;
  color=vec4(mix(lit,horizon,mist),opacity);
}`;

  function buildProgram(gl,vertex=VS,fragment=FS) {
    const program=gl.createProgram();
    try {
      for (const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
        const shader=gl.createShader(kind);
        gl.shaderSource(shader,src);
        gl.compileShader(shader);
        gl.attachShader(program,shader);
        gl.deleteShader(shader);
        if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
      return program;
    } catch (e) { gl.deleteProgram(program); throw e; }
  }

  function rings(gl,rows,cols) {
    const vertex=new Float32Array((rows+1)*cols*3), idx=new Uint16Array(rows*cols*6);
    for(let i=0,k=0,n=0;i<=rows;i++) for(let j=0;j<cols;j++){
      const phase=j*Math.PI*2/cols;
      vertex[k++]=Math.cos(phase);vertex[k++]=Math.sin(phase);vertex[k++]=i/rows;
      if(i===rows)continue;
      const a=i*cols+j,b=i*cols+(j+1)%cols;
      idx[n++]=a;idx[n++]=a+cols;idx[n++]=b;
      idx[n++]=b;idx[n++]=a+cols;idx[n++]=b+cols;
    }
    const vao=gl.createVertexArray(), v=gl.createBuffer(), e=gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,v);
    gl.bufferData(gl.ARRAY_BUFFER,vertex,gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,12,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,e);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,idx,gl.STATIC_DRAW);
    return {vao,count:idx.length,dispose(){gl.deleteVertexArray(vao);gl.deleteBuffer(v);gl.deleteBuffer(e);}};
  }

  // An industrial approach has a clear lane between rows of towers. The
  // building floor used by height() above follows the same footprint grid.
  const BLOCK_VS=`#version 300 es
uniform mat4 vp;
uniform vec3 origin, up, right, toward;
uniform float seed, radius, machine;
out vec2 uv;
out float rangeM;
flat out vec2 facade;
const int order[6]=int[6](0,1,2,2,1,3);
const vec2 corner[4]=vec2[4](vec2(-1,-1),vec2(-1,1),vec2(1,1),vec2(1,-1));
void main(){
  int col=gl_InstanceID%40,face=gl_VertexID/6;
  float i=float(col<20?col-22:col-17),j=float(gl_InstanceID/40-40);
  float t=.5+.5*sin(i*1.781+j*1.167+seed);
  float height=35.+220.*t*t*t;
  float width=21.+16.*fract(i*.759+j*.39+seed);
  int k=order[gl_VertexID%6];
  vec2 q=vec2(k&1,k>>1);
  vec2 plan=face==4?q*2.-1.:mix(corner[face&3],corner[(face+1)&3],q.x);
  float level=face==4?1.:q.y;
  vec2 foot=vec2(i,j)*100.+plan*width*(1.-level*.19*(1.-machine));
  float rise=mix(-4.,height,level)-dot(foot,foot)/(2.*radius);
  vec3 p=origin+right*foot.x+toward*foot.y+up*rise;
  rangeM=length(p);
  uv=q*vec2(width*2.,face==4?width*2.:height);
  facade=vec2(float(face),t);
  gl_Position=vp*vec4(p,1.);
  gl_Position.z-=gl_Position.w*3.58e-7;
}`;
  const BLOCK_FS=`#version 300 es
precision highp float;
in vec2 uv;
in float rangeM;
flat in vec2 facade;
uniform vec3 lamp,metal;
uniform float cameraFade, machine;
out vec4 color;
void main(){
  float face=facade.x,t=facade.y;
  vec2 cell=uv/vec2(5.,6.),pix=fwidth(cell);
  vec2 pane=abs(fract(cell)-.5);
  float windowMask=(1.-smoothstep(.21,.37,pane.x))*(1.-smoothstep(.11,.31,pane.y));
  float lights=fract(sin(dot(floor(cell),vec2(19.78,31.57))+t)*4375.21);
  float occupied=windowMask*smoothstep(.52,.66,lights);
  occupied=mix(occupied,.082,smoothstep(.45,1.2,max(pix.x,pix.y)));
  vec3 base=metal*(.18+.23*t);
  vec3 side=base*(face==1.?1.34:.64)+lamp*occupied*(.27+.65*t);
  float strip=1.-smoothstep(.02,.06,abs(fract(uv.x/16.)-.5));
  side+=lamp*strip*.18*machine;
  vec3 roof=metal*vec3(.91,.58,.34)*(1.+t*.49);
  vec3 lit=face==4.?roof:side;
  float haze=1.-exp(-rangeM*.00029);
  lit=mix(lit,vec3(.49,.28,.21),haze);
  color=vec4(lit,cameraFade*(1.-smoothstep(3000.,6200.,rangeM)));
}`;

  // Depth-writing silhouettes anchor soft leaf and bioluminescence splats.
  // One instanced strip carries the trunk and crown of each plant.
  const PLANT_VS=`#version 300 es
layout(location=0) in vec4 root;
layout(location=1) in vec4 shade;
layout(location=2) in vec4 accent;
uniform mat4 vp;
uniform vec3 up;
out vec2 shape;
flat out vec4 pigment;
flat out vec4 tip;
void main(){
  vec3 axis=normalize(cross(root.xyz,up)+vec3(.0001));
  vec3 normal=mix(up,normalize(cross(axis,root.xyz)),.36);
  shape=vec2(float(gl_VertexID&1)-.5,float(gl_VertexID>>1)*1.36-.26);
  vec3 p=root.xyz+root.w*(shape.x*axis+shape.y*normal);
  gl_Position=vp*vec4(p,1.);
  gl_Position.z-=gl_Position.w*3.58e-7;
  pigment=shade;
  tip=accent;
}`;
  const PLANT_FS=`#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D field;
in vec2 shape;
flat in vec4 pigment;
flat in vec4 tip;
out vec4 color;
void main(){
  float seed=pigment.w, y=shape.y, x=shape.x;
  float leaves=texture(field,vec3(shape*.93,seed)).r;
  float clump=texture(field,vec3(shape*.18,seed)).r;
  x+=.033*sin(seed*29.+y*4.);
  float radius=.21+.125*seed;
  vec3 col;
  if(tip.w>0.){
    float edge=(clump*.54+leaves*.46-.51)*.46;
    float crown=length(vec2(x,(y-.715)*1.02))-radius-edge;
    if(crown>0.&&abs(x)>.027-.019*y)discard;
    if(crown>0.&&y>.72)discard;
    float light=.21+.82*leaves+.63*clump;
    col=(crown>0.)?vec3(.045,.029,.023):pigment.rgb*light;
    col+=tip.rgb*max(0.,leaves+.57*clump-.91)*smoothstep(.56,1.,y);
    col+=vec3(.11,.055,.016)*max(0.,.77-abs(x)*1.4)*smoothstep(.79,1.,y);
  }else{
    float edge=abs(x)-radius*.48*(1.-y);
    if(edge>0.||y>1.)discard;
    col=pigment.rgb*(x>0.?.43:.88);
    col+=tip.rgb*(.23+.77*leaves)*smoothstep(.55,.92,y);
  }
  color=vec4(col,abs(tip.w));
}`;

  // Plant in stable, jittered cells of a cube face. Visiting another cell
  // schedules only the new perimeter of tiles. Keep the cache local to a view.
  function groves() {
    const tiles=new Map(), tileSize=120;
    let world=null, face=-1;
    function grow(s,k,sign,tx,ty) {
      const list=[], b=s.biome;
      const rand=U.random(Math.imul(tx,0x4bf485)+Math.imul(ty,0x2c1b3c6d)+s.i);
      for (let j=0;j<8;j++) for (let i=0;i<8;i++) {
        const raw=[0,0,0];
        raw[k]=sign;
        raw[(k+1)%3]=(tx*8+i+rand())*15/s.R;
        raw[(k+2)%3]=(ty*8+j+rand())*15/s.R;
        // A tile projects to a smaller area near the face corners.
        const scale=1/len(raw);
        if(rand()>scale**3)continue;
        const dir=mul(raw,scale), base=height(s,dir);
        if (base<7||base>690) continue;
        const pos=mul(dir,s.R+base);
        const cluster=layer(pos[0]*.006,pos[1]*.006,pos[2]*.006);
        if(rand()>.60+cluster*1.15)continue;
        const size=10+rand()*18+cluster*6, spread=.13+rand()*.12;
        const tint=.72+rand()*.7;
        const kind=s.def.biome;
        const forest=kind==='jungle'||kind==='terra'||kind==='ocean';
        const vivid=forest?rand()<.10:b.glowAmt>0;
        const accent=forest?(rand()<.76?[.04,.66,.78]:[1,.13,.22]):b.glow;
        const light=.12+.52*ramp(-.06,.24,dot(s.sunDir,dir));
        const pigment=forest?b.l1:b.l3;
        const crown=pigment.map((c,a)=>c*tint*light*(a===1?.91:1.22));
        const cap=vivid?mul(accent,.51+rand()*.69):crown.map((c,a)=>c*(a===0?1.8:1.3));
        list.push({pos,dir,size,spread,crown,cap,forest,vivid});
      }
      return list;
    }
    return (data,splats,s,center,eye,forward,up,alt,quality) => {
      if (alt>1270 || coast(s).material===1 || coast(s).material>=4)return 0;
      const k=Math.abs(up[0])>Math.abs(up[1])?0:1;
      const axis=Math.abs(up[k])>Math.abs(up[2])?k:2;
      const sign=Math.sign(up[axis]), id=axis*2+(sign>0?1:0);
      if (s!==world||id!==face) { tiles.clear();world=s;face=id; }
      const scale=s.R/(Math.abs(up[axis])*tileSize);
      const x0=Math.floor(up[(axis+1)%3]*scale),y0=Math.floor(up[(axis+2)%3]*scale);
      const [east,north]=U.tangent(up), radius=quality==='low'?410:quality==='high'?860:630;
      // Project the visible radius onto the face. Near cube corners the
      // slope of the projection grows as the inverse squared cosine.
      const n=Math.ceil(1.4*radius/(tileSize*up[axis]**2));
      const near=sub(eye,center), budget=quality==='low'?1250:quality==='high'?5700:3000;
      const ground=mul(up,s.R), vertical=dot(forward,up);
      const maxRise=Math.max(0,vertical)*730;
      // Stream the inner tiles first. The outer belt settles over a few
      // frames after a jump instead of blocking the camera for a whole patch.
      let used=0, count=0, pending=quality==='low'?14:24;
      for (const [key,t] of tiles) if (Math.abs(t.x-x0)>n || Math.abs(t.y-y0)>n) tiles.delete(key);
      // Inside-out order prioritises the silhouettes of nearby crowns.
      for(let ring=0;ring<=n;ring++)for(let j=-ring;j<=ring;j++)
      for(let i=-ring;i<=ring;i+=Math.abs(j)===ring?1:2*ring){
        const x=x0+i,y=y0+j,key=x+','+y;
        let tile=tiles.get(key);
        if(!tile){
          const v=[0,0,0];
          v[axis]=sign*s.R;
          v[(axis+1)%3]=(x+.5)*tileSize;
          v[(axis+2)%3]=(y+.5)*tileSize;
          tile={x,y,p:mul(norm(v),s.R)};
          tiles.set(key,tile);
        }
        // Skip whole tiles behind the camera or outside the fade distance
        // before paying for the terrain samples of their individual plants.
        if(len(sub(tile.p,ground))>1.4*radius+90 ||
           dot(sub(tile.p,near),forward)+maxRise < -135)continue;
        if(!tile.plants){
          if(pending===0)continue;
          pending--;
          tile.plants=grow(s,axis,sign,x,y);
          tile.fade=ring<3?1:.18;
        }
        tile.fade=Math.min(1,tile.fade+.19);
        for (const t of tile.plants) {
          const delta=sub(t.pos,near), depth=dot(delta,forward);
          if(depth<-40)continue;
          const distance=len(delta);
          if(distance>radius*1.4||depth<.44*distance-40)continue;
          const visibility=tile.fade*(1-ramp(radius*.65,radius*1.4,distance));
          const h=t.size, w=h*t.spread;
          if(count*12>=data.length)return count;
          const off=count++*12;
          data.set(delta,off);data[off+3]=h;
          data.set(t.crown,off+4);data[off+7]=t.spread*4;
          data.set(t.cap,off+8);data[off+11]=t.forest?visibility:-visibility;
          if(splats&&used<budget) {
            const pos=add(t.pos,center);
            const crown=add(pos,mul(t.dir,h*.75));
            splats.add(crown,mul(east,w*.94),mul(t.dir,h*.14),mul(north,w*.94),t.crown,.26*visibility,
              quality==='high'?4*t.spread:undefined);
            used++;
            if(t.vivid&&used<budget) {
              const bud=add(pos,mul(t.dir,h*.89));
              splats.add(bud,mul(east,w*.6),mul(t.dir,h*.08),mul(north,w*.6),t.cap,.42*visibility);
              used++;
            }
          }
        }
      }
      return count;
    };
  }

  function create(gl) {
    const program=buildProgram(gl), u={};
    for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++) {
      const name=gl.getActiveUniform(program,i).name;
      u[name.split('[')[0]]=gl.getUniformLocation(program,name);
    }
    const previousVAO=gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    const previousBuffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    const fine=rings(gl,200,288), coarse=rings(gl,116,160);
    const plant=buildProgram(gl,PLANT_VS,PLANT_FS), instances=new Float32Array(6400*12);
    const plantVP=gl.getUniformLocation(plant,"vp"), plantUp=gl.getUniformLocation(plant,"up");
    const strip=gl.createVertexArray(), stream=gl.createBuffer();
    gl.bindVertexArray(strip);
    gl.bindBuffer(gl.ARRAY_BUFFER,stream);
    gl.bufferData(gl.ARRAY_BUFFER,instances.byteLength,gl.DYNAMIC_DRAW);
    for(let i=0;i<3;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,4,gl.FLOAT,false,48,i*16);
      gl.vertexAttribDivisor(i,1);
    }
    gl.bindVertexArray(previousVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER,previousBuffer);
    const previousTexture=gl.getParameter(gl.TEXTURE_BINDING_3D);
    const texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D,texture);
    gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,64,64,64,0,gl.RED,gl.UNSIGNED_BYTE,grid);
    gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_3D);
    gl.bindTexture(gl.TEXTURE_3D,previousTexture);

    let last=null;
    let blocks=null;
    function skyline(s,bay,vp,relative,alt) {
      const origin=sub(mul(bay.up,s.R),relative);
      if(alt>=4000||len(origin)>=10000)return;
      if(!blocks) {
        const p=buildProgram(gl,BLOCK_VS,BLOCK_FS);
        blocks={p};
        for(const key of ['vp','origin','up','right','toward','seed','radius','machine','lamp','metal','cameraFade'])
          blocks[key]=gl.getUniformLocation(p,key);
      }
      const b=blocks;
      gl.useProgram(b.p);
      gl.uniformMatrix4fv(b.vp,false,vp);
      gl.uniform3fv(b.origin,origin);
      gl.uniform3fv(b.up,bay.up);
      gl.uniform3fv(b.right,bay.right);
      gl.uniform3fv(b.toward,bay.toward);
      gl.uniform1f(b.seed,s.seed);
      gl.uniform1f(b.radius,s.R);
      gl.uniform1f(b.machine,bay.material===5?1:0);
      gl.uniform3fv(b.lamp,s.def.light);
      gl.uniform3fv(b.metal,s.def.arch.col);
      gl.uniform1f(b.cameraFade,1-ramp(2700,4000,alt));
      gl.bindVertexArray(null);
      gl.drawArraysInstanced(gl.TRIANGLES,0,30,40*81);
    }
    const cities=new Float32Array(16*4), vegetation=groves();
    function draw(splats,{system:s,center,eye,vp,forward,time,quality}) {
      if(!s||s.biome.gas)return;
      const relative=sub(eye,center), alt=len(relative)-s.R;
      if (alt>=21500||alt<=0) return;
      const up=norm(relative), [east,north]=U.tangent(up), bay=coast(s);
      const vao=gl.getParameter(gl.VERTEX_ARRAY_BINDING), shader=gl.getParameter(gl.CURRENT_PROGRAM);
      const buffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
      const active=gl.getParameter(gl.ACTIVE_TEXTURE);
      gl.activeTexture(gl.TEXTURE0);
      const old=gl.getParameter(gl.TEXTURE_BINDING_3D), func=gl.getParameter(gl.DEPTH_FUNC);
      const blend=gl.isEnabled(gl.BLEND);
      const factors=[gl.BLEND_SRC_RGB,gl.BLEND_DST_RGB,gl.BLEND_SRC_ALPHA,gl.BLEND_DST_ALPHA].map(k=>gl.getParameter(k));
      try {
        gl.bindTexture(gl.TEXTURE_3D,texture);
        gl.useProgram(program);
        gl.uniform1i(u.field,0);
        gl.uniformMatrix4fv(u.vp,false,vp);
        gl.uniform3fv(u.up,up);
        gl.uniform3fv(u.east,east);
        gl.uniform3fv(u.north,north);
        gl.uniform1f(u.altitude,alt);
        gl.uniform1f(u.spread,Math.max(24,alt*.55));
        gl.uniform1f(u.time,time);
        if (s!==last) {
          const b=s.biome;
          gl.uniform3fv(u.port,mul(bay.up,s.R));
          gl.uniform3fv(u.right,bay.right);
          gl.uniform3fv(u.toward,bay.toward);
          gl.uniform4fv(u.shape,bay.shape);
          gl.uniform4fv(u.island,bay.island);
          gl.uniform1i(u.material,bay.material);
          gl.uniform3fv(u.cityLight,s.def.light);
          gl.uniform1f(u.radius,s.R);
          gl.uniform1f(u.seed,s.seed);
          gl.uniform1f(u.seaLevel,b.level);
          gl.uniform1f(u.rough,b.rough);
          gl.uniform3fv(u.water,b.sea);
          gl.uniform3fv(u.lowland,b.l1);
          gl.uniform3fv(u.highland,b.l2);
          gl.uniform3fv(u.peak,b.l3);
          gl.uniform3fv(u.glow,b.glow);
          gl.uniform1f(u.glowStrength,b.glowAmt);
          gl.uniform3fv(u.sky,b.atmo);
          gl.uniform1f(u.haze,b.atmoK);
          gl.uniform3fv(u.sun,s.sunDir);
          gl.uniform3fv(u.light,s.sunCol);
          for(let i=0;i<s.cities.length;i++) {
            const city=s.cities[i];
            cities.set(mul(city.dir,s.R),4*i);
            cities[4*i+3]=city.core;
          }
          gl.uniform4fv(u.cities,cities);
          gl.uniform1i(u.count,s.cities.length);
          last=s;
        }
        const mesh=quality==='low'||alt>6000?coarse:fine;
        gl.bindVertexArray(mesh.vao);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        gl.depthFunc(gl.LEQUAL);
        gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
        if(bay.material>=4)skyline(s,bay,vp,relative,alt);
        const plants=vegetation(instances,splats,s,center,eye,forward,up,alt,quality);
        if (plants) {
          gl.useProgram(plant);
          gl.uniformMatrix4fv(plantVP,false,vp);
          gl.uniform3fv(plantUp,up);
          gl.bindVertexArray(strip);
          gl.bindBuffer(gl.ARRAY_BUFFER,stream);
          gl.bufferSubData(gl.ARRAY_BUFFER,0,instances,0,plants*12);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,plants);
        }
      } finally {
        gl.bindTexture(gl.TEXTURE_3D,old);
        gl.activeTexture(active);
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.useProgram(shader);
        gl.depthFunc(func);
        if(!blend)gl.disable(gl.BLEND);
        gl.blendFuncSeparate(...factors);
      }
    }
    function dispose() {
      fine.dispose();coarse.dispose();
      gl.deleteBuffer(stream);gl.deleteVertexArray(strip);gl.deleteProgram(plant);
      if(blocks)gl.deleteProgram(blocks.p);
      gl.deleteTexture(texture);gl.deleteProgram(program);
    }
    return {draw,dispose};
  }

  return {create,height,landing:s=>coast(s).up.slice()};
})();
