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
  // have a city and elevated transit lines in place of the tidal inlet.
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
    const ground=Math.min(1750,Math.max(0,h*b.rough))*mask;
    if(bay.material>=4&&r<12400)
      return Math.max(ground,district(s,bay).clearance(dot(p,bay.right),dot(p,bay.toward)));
    return ground;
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

  const WAR_LIGHT=`
uniform vec4 plumes[5];
vec3 siegeLight(vec3 p,vec3 n){
  vec3 reflection=reflect(normalize(p),n),lit=vec3(0.);
  for(int i=0;i<5;i++){
    float r=plumes[i].w;
    if(r<=0.)continue;
    vec3 delta=plumes[i].xyz-p;
    float d=max(length(delta),.01);
    vec3 l=delta/d;
    float diffuse=1.-smoothstep(0.,r,d);
    float glint=pow(max(0.,dot(l,reflection)),112.)*min(1.,r*1.9/d);
    vec3 light=i==4?vec3(.13,.75,1.):vec3(1.,.28,.056);
    lit+=light*(diffuse*(.17+.52*max(0.,dot(n,l)))+.55*glint);
  }
  return lit;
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
uniform vec4 bolt;
uniform vec3 strike;
uniform int material;
uniform float time, glowStrength, haze;
out vec4 color;
float noiseAt(vec3 q) { return texture(field,q/64.).r; }
${WAR_LIGHT}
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
    // Patchwork of maintenance decks underneath the inhabited districts.
    vec2 grid=vec2(dot(point,right),dot(point,toward));
    vec2 w=max(fwidth(grid),vec2(.9));
    vec2 line=abs(fract(grid/83.)-.5)*83.;
    vec2 lanes=(1.-smoothstep(vec2(.7),w+1.,line))*min(vec2(1.),2./w);
    float avenue=max(lanes.x,lanes.y)*smoothstep(.38,.61,grain);
    lit=mix(lowland,peak,.04+.18*grain)*(.1+.28*day*pebble);
    lit+=cityLight*(avenue*.25+smoothstep(.67,.81,pebble)*grain*.42);
    float mist=1.-exp(-distanceM*.00053);
    vec3 haze=mix(vec3(.12,.16,.27),vec3(.68,.38,.27),pow(glare,9.));
    haze+=vec3(1.,.55,.23)*pow(glare,62.)*.64;
    lit=mix(lit,haze,mist);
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
    if(bolt.w>0.){
      // Disturb the sky reflection with the same waves as the sunset.
      vec3 flashDir=normalize(bolt.xyz-rel);
      float reflection=clamp(dot(reflect(dir,normal),flashDir),0.,1.);
      lit+=vec3(.43,.67,1.)*bolt.w*(.77*pow(reflection,26.)+4.*pow(reflection,184.));
    }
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
  if(bolt.w>0.) {
    float hit=1.-smoothstep(20.,1770.,length(strike-rel));
    float lambert=max(0.,dot(n,normalize(bolt.xyz-rel)));
    lit+=vec3(.34,.63,1.)*bolt.w*(.11+hit*.87)*(.17+.83*lambert);
  }
  float mist=1.-exp(-distanceM*(.000052+.000030*sunset)*haze);
  if(plumes[0].w+plumes[1].w+plumes[4].w>0.)
    lit+=siegeLight(rel,h<0.?normalize(radial+.026*(grain-.5)*right):n);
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

  // A city is built once in metres in the landing frame. Each record is a
  // tapered section of a tower, a roof, a projecting gallery or a transit
  // span. Store the same footprints in neighbourhoods for the flight floor.
  function district(s,bay) {
    if(bay.district)return bay.district;
    const rand=U.random(Math.imul(s.i+1,0x1f2d335));
    const machine=bay.material===5, foundry=s.def.biome==='forge';
    const data=[],lights=[],cells=new Map();
    const cell=(i,j)=>i+256*j;
    // Finish: 0 glass, 1 infrastructure, 2 illuminated belt, 3 mast, 4 rail.
    function section(x,y,z,h,a,b,t,angle,corner,finish,seed) {
      const c=Math.cos(angle),d=Math.sin(angle),top=z+h;
      data.push(x,y,z,top,a,b,t,corner,c,d,finish,seed);
      const extent=Math.max(1,t);
      const w=(Math.abs(c)*a+Math.abs(d)*b)*extent+45;
      const l=(Math.abs(c)*b+Math.abs(d)*a)*extent+45;
      const bounds={x,y,c,d,a:a*extent,b:b*extent,top};
      for(let i=Math.floor((x-w)/128);i<=Math.floor((x+w)/128);i++)
      for(let j=Math.floor((y-l)/128);j<=Math.floor((y+l)/128);j++) {
        const key=cell(i,j);
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(bounds);
      }
    }
    function clearance(x,y) {
      const list=cells.get(cell(Math.floor(x/128),Math.floor(y/128)));
      let top=0;
      if(list)for(const v of list) {
        const dx=x-v.x,dy=y-v.y;
        const u=Math.abs(dx*v.c+dy*v.d)-v.a;
        const w=Math.abs(dy*v.c-dx*v.d)-v.b;
        top=Math.max(top,v.top*(1-ramp(4,43,Math.max(u,w))));
      }
      return top;
    }

    function tower(x,y,r,h,kind,hero=false) {
      const seed=rand(), angle=rand()*1.75, deep=.67+rand()*.43;
      const corner=machine?.91:kind===1||kind===3?.415:.62+rand()*.23;
      function stage(z,d,w,t=1,f=0,angleOffset=0) {
        section(x,y,z*h,d*h,r*w,r*w*deep,t,angle+angleOffset,corner,f,seed);
      }
      function belt(z,w) {stage(z,.013,w,1,2);}
      // Wide inhabited podium, a recessed foot and a separate crown.
      stage(-.06,.31,1.16,.89,1);
      if(kind===0) {
        stage(.24,.51,.93,.72);
        stage(.735,.17,.58,.82);
        stage(.90,.1,.37,.48,1);
        belt(.725,.74);
        if(hero)for(let i=0;i<4;i++) {
          const a=i*Math.PI*.5+angle;
          section(x+Math.cos(a)*r*.66,y+Math.sin(a)*r*.66,0,h*(.66+.13*(i%2)),
            r*.28,r*.24,.4,angle,.77,1,seed);
        }
      } else if(kind===1) {
        // Observation decks flare out from a narrow central shaft.
        stage(.20,.57,.68,.52);
        stage(.67,.1,.40,2.25,1);
        stage(.77,.085,1.03,.95);
        belt(.846,1.04);
        stage(.859,.047,1.1,.64,1);
        stage(.906,.094,.56,.22);
        if(hero)belt(.47,.66);
      } else if(kind===2) {
        // Bundled vertical shafts, each ending at a different height.
        stage(.19,.81,.54,.83);
        for(let i=0;i<3;i++) {
          const a=i*2.0944+angle;
          section(x+Math.cos(a)*r*.53,y+Math.sin(a)*r*.53,0,h*(.59+.135*i),
            .43*r,.32*r,machine?1:.7,a,.79,i===0?1:0,rand());
        }
        belt(.93,.5);
      } else {
        stage(.18,.46,.8,.92);
        stage(.64,.02,.95,1,2);
        stage(.66,.22,.79,.88);
        stage(.88,.063,.72,.81,1);
        stage(.943,.057,.59,.24,1);
        if(hero)for(let i=0;i<3;i++)belt(.26+.098*i,.87);
      }
      if(hero||rand()<.24) {
        const mast=h*(.08+.11*rand());
        section(x,y,h-3,mast+3,r*.043,r*.043,.24,angle,.5,3,seed);
        lights.push([x,y,h+mast,rand()]);
        if(hero)stage(.991,.039,.14,.56,1);
      }
    }

    // Architectural accents placed along the camera's winding approach.
    // A break in the high-rise district admits the low sun between spires.
    const anchors=[
      [-153,345,52,405,2],[240,388,56,229,1],[-214,708,67,321,1],
      [430,960,85,438,0],[-426,1240,112,517,3],[740,1370,90,349,1],
      [-308,2010,105,655,1],[615,2570,134,828,2],[-985,2290,121,753,1],
      [-248,-290,70,413,1],[119,-500,56,310,0],[-514,-682,78,456,3],
      [280,-928,95,534,2],[-733,-1500,122,528,0],[520,-1770,103,681,1]
    ];
    for(const [x,y,w,h,kind] of anchors)
      tower(x,y,w,h,machine?(kind%2)*2:foundry?(kind+2)%4:kind,true);
    // Break up city blocks with a loose, uneven halo of secondary towers.
    for(let i=-15;i<=15;i++)for(let j=-23;j<=23;j++) {
      const x=(i+rand()*.85)*173,y=(j+rand()*.85)*173;
      const range=Math.hypot(x,y);
      if(range>4350 || rand()<.17)continue;
      const r=29+rand()*41;
      if(anchors.some(([a,b,w])=>Math.hypot(a-x,b-y)<w+r+25))continue;
      const inner=range<2050;
      const lane=Math.abs(x-.14*y);
      if(inner&&lane<r+128+.00009*y*y)continue;
      const sunGap=y>0&&Math.abs(x)<y*.103+r;
      const high=rand()**3;
      let h=95+rand()*131+high*(120+range*.18);
      if(sunGap)h=Math.min(204,h*.42);
      if(y>0&&x>0&&x<y*.32)h*=.72;
      if(y<0&&inner&&lane<480)h=Math.min(h,280);
      if(inner&&rand()<.68) tower(x,y,r,h,Math.floor(rand()*4));
      else {
        const theta=rand()*2,w=r*(.6+rand()*.41),t=machine?1:.51+rand()*.45;
        section(x,y,-4,h+4,r,w,t,theta,machine?.87:.41+rand()*.37,0,rand());
        if(h>310)section(x,y,h-3,h*.14,r*t*.72,w*t*.72,.55,theta,.55,1,rand());
      }
    }

    // In the foreground the flight threads between the high buildings,
    // above closely packed lower levels, tracks and maintenance platforms.
    for(let i=-12;i<=12;i++)for(let j=-22;j<=22;j++) {
      const x=(i+rand()*.42)*72,y=(j+rand()*.42)*72;
      const r=18+rand()*17,h=14+rand()**2*74;
      const angle=(i%4===0?.23:-.16)+rand()*.12;
      section(x,y,-4,h+4,r,33,1,angle,.73,1,rand());
      if(rand()<.34)section(x,y,h-1,10+rand()*27,r*.47,17,.85,angle,.53,0,rand());
    }
    for(const [x,y,angle,z] of [[0,268,.23,77],[0,766,-.31,119],[0,1340,.24,95],
          [0,-360,-.23,103],[0,-897,.15,116],[-315,0,1.76,82],[398,0,1.42,104]]) {
      section(x,y,z,12,1200,14,.998,angle,.996,4,rand());
      section(x,y,z-9,10,1200,9,1,angle,.996,1,rand());
      for(let i=-6;i<=6;i++) {
        const q=i*186+75;
        section(x+q*Math.cos(angle),y+q*Math.sin(angle),-3,z,15,13,.62,angle,.6,1,rand());
      }
    }
    // Beyond the landing district only the silhouettes of large arcologies
    // remain visible through haze. Keep a valley open toward the sunrise.
    for(let i=0;i<670;i++) {
      const az=rand()*Math.PI*2,d=4400+rand()*7220;
      const x=d*Math.cos(az),y=d*Math.sin(az),w=79+rand()*140;
      if(y>0&&Math.abs(x)<d*.07+w)continue;
      const h=Math.min(1750,445+Math.pow(rand(),1.8)*d*.186);
      section(x,y,-45,h+45,w,w*.79,.72,az,.54,0,rand());
      if(h>860)section(x,y,h-3,14+h*.11,w*.55,w*.38,.37,az,.5,1,rand());
    }
    // Low waterfront blocks close the far side of the central basin.
    for(let i=0;i<128;i++){
      const x=rand()*1340-670,y=2310+rand()*1990,h=105+rand()*161;
      section(x,y,-3,h,31+rand()*74,62,.88,rand()*1.5,.72,0,rand());
    }
    return bay.district={data:new Float32Array(data),lights,clearance};
  }

  // The siege belongs to the current battle only. Establish each site once
  // on a physical roof, a ridge or a beach. Emitter positions stay fixed as
  // the player turns, reverses the flight or takes control over the coast.
  function batteries(s,bay) {
    if(bay.front)return bay.front;
    const urban=bay.material>=4;
    const roofs=urban?district(s,bay).data:null;
    function site(x,y,size) {
      let h=-1;
      if(roofs){
        let tx=x,ty=y,best=Infinity;
        // Centre small fires on actual decks, avoiding narrow aerials.
        for(let i=0;i<roofs.length;i+=12) {
          if(roofs[i+4]>185 || roofs[i+4]<9 || roofs[i+10]===3)continue;
          const d=(roofs[i]-x)**2+(roofs[i+1]-y)**2;
          if(d>best || (d===best&&roofs[i+3]<=h))continue;
          best=d;tx=roofs[i];ty=roofs[i+1];h=roofs[i+3];
        }
        x=tx;y=ty;
      } else {
        const axis=mul(bay.up,s.R);
        const probe=(u,v)=>height(s,norm(add(axis,add(mul(bay.right,u),mul(bay.toward,v)))));
        // Search outward if a different coastline puts a battery underwater.
        for(let k=0;k<46;k++){
          const d=Math.floor((k+1)/2)*83;
          const u=x+(k%2?1:-1)*d;
          if(Math.abs(u)<.09*y)continue;
          h=probe(u,y);
          if(h>9){x=u;break;}
        }
        if(h<9)return null;
      }
      const pos=add(mul(bay.up,h-(x*x+y*y)/(2*s.R)),add(mul(bay.right,x),mul(bay.toward,y)));
      return {pos,size,x,y};
    }
    // The closest fire is low in the street canyon and the distant columns
    // rise against the sky. A ridge-top battery covers the gap between them.
    const fire=urban?[[-214,708,13],[302,1480,21],[625,2570,35],[-297,2240,32]]:
      [[-285,631,13],[880,1660,24],[-495,2120,26],[-540,3860,39]];
    const guns=urban?[[540,2130,2.5],[-162,1080,1.33],[225,1250,1.63],[-270,1720,2.1]]:
      [[-312,1160,1.5],[912,1490,1.9],[-298,2490,2.4],[1040,1930,2.1]];
    return bay.front={fire:fire.map(p=>site(...p)).filter(Boolean),guns:guns.map(p=>site(...p)).filter(Boolean)};
  }

  function siege(splats,state,bay,relative,alt,hotspots) {
    hotspots.fill(0);
    if(!state.war||!splats||alt>4700)return;
    const {system:s,eye,warTime=0,quality,reduced}=state;
    const t=warTime,low=quality==='low',port=sub(mul(bay.up,s.R),relative);
    const cover=(1-ramp(2300,4700,alt))*(1-ramp(4300,7350,len(port)));
    if(cover<=0)return;
    const {up,right,toward}=bay,front=batteries(s,bay);
    const ember=[12,1.36,.053],flame=[5.8,.34,.012],white=[15,6,.97];
    const offset=(p,x,y,z)=>add(p,add(mul(right,x),add(mul(toward,y),mul(up,z))));
    function puff(p,w,h,col,k,noise) {
      splats.add(p,mul(right,w),mul(toward,w),mul(up,h),col,k*cover,noise);
    }
    for(let i=0;i<front.fire.length;i++){
      const {pos,size:r}=front.fire[i],rel=add(port,pos),origin=add(eye,rel);
      const k=ramp(r*4,r*14,len(rel));
      const flicker=reduced?.87:.92+.12*Math.sin(13*t+i*17)+.07*Math.sin(24*t+3*i);
      hotspots.set([...add(rel,mul(up,r)),r*6.2*k*cover*flicker],i*4);
      if(k<.01||dot(rel,state.forward)<0)continue;
      // Fresh soot carries orange light up from the fire, cooling to dark
      // charcoal as the plume rises and expands downwind.
      const count=low?18:31;
      for(let j=0;j<count;j++){
        const seed=j*4.618+i*6.63;
        const u=(j/count+t*.093)%1;
        const x=(4.6+2.4*Math.sin(i*2.56))*u*u+Math.sin(seed+u*4)*(.34+1.16*u);
        const y=.67*Math.sin(seed*7)+.94*u;
        const z=.68+u*(9.7+2.7*Math.cos(i*4.31))+.54*Math.cos(seed*.31);
        const smoke=offset(origin,x*r,y*r,z*r);
        const width=r*(.54+1.43*u)*(.87+.23*Math.cos(seed+3*u));
        const firelight=Math.exp(-u*14)*flicker;
        const soot=[.012+.055*u+firelight*.63,.012+.046*u+firelight*.073,.021+.061*u+firelight*.007];
        puff(smoke,width,width*1.23,soot,k*(low?.68:.51)*(1-ramp(.54,1,u)),j/count);
      }
      puff(origin,2.35*r,1.84*r,flame,.29*k*flicker);
      for(let j=0;j<(low?10:17);j++){
        const a=j*7.91+i*.43,u=(j*.417+t*(.74+.26*Math.sin(a)))%1;
        const p=offset(origin,r*(Math.sin(a)*1.04+u*.44),r*Math.cos(4*a)*.77,r*(.13+(2.4+Math.cos(a*6))*u));
        const w=r*(.3-.19*u);
        puff(p,w,w*2.49,u<.32?white:u<.65?ember:flame,k*flicker*(1-u*u),j*.04);
      }
      for(let j=0;j<(low?6:17);j++){
        const a=j*2.4+i,u=(j*.618+t*.55)%1;
        const p=offset(origin,r*Math.cos(a)*2.6*u,r*Math.sin(a)*2.6*u,r*(7*u-4*u*u));
        puff(p,.036*r,.09*r,ember,k*(1-u));
      }
    }
    // Layered armoured emplacements make the source of each shot visible
    // even during cooldown. The bore tracks that battery's next firing angle.
    if(!front.guns.length)return;
    const cadence=.59,beat=t+.14,index=Math.floor(beat/cadence);
    const aim=(x,n)=>norm(offset([0,0,0],-Math.sign(x)*(.79+.34*Math.sin(n*19.7)),
      .37+.38*Math.sin(n*7),1));
    for(let i=0;i<front.guns.length;i++){
      const {pos,size:r,x}=front.guns[i],base=add(eye,add(port,pos));
      const n=index+(i-index%front.guns.length+front.guns.length)%front.guns.length;
      const barrel=aim(x,n);
      for(let j=0;j<4;j++)puff(add(base,mul(up,j*2*r)),(10-j*1.9)*r,2.6*r,[.016,.021,.036],.98);
      const hub=add(base,mul(up,6*r));
      for(const side of [-1,1]){
        const mount=add(hub,mul(toward,side*2.1*r));
        splats.add(add(mount,mul(barrel,5*r)),mul(right,1.3*r),mul(toward,1.1*r),mul(barrel,4.8*r),
          [.029,.052,.077],cover);
        puff(add(mount,mul(barrel,10.5*r)),.82*r,.82*r,[.26,2.1,5.8],.9);
      }
    }
    if(reduced)return;
    // A staggered volley. Each thin core and its surrounding ionised air
    // are split into short, depth-sorted lengths to pass behind buildings.
    const age=beat-index*cadence;
    const {pos,size:r,x}=front.guns[index%front.guns.length];
    const dir=aim(x,index);
    const rel=add(add(port,pos),add(mul(up,6*r),mul(dir,10.5*r))),start=add(eye,rel);
    const strength=cover*ramp(0,.048,age)*(1-ramp(.22,.355,age));
    if(strength<=0||dot(rel,state.forward)<0)return;
    const side=norm(cross(dir,toward)),depth=cross(side,dir);
    const core=[4.2,12,16],halo=[.022,1.82,5.6];
    hotspots.set([...rel,r*93*strength],16);
    const tip=Math.min(3400,age*16900),base=Math.max(0,(age-.23)*16900);
    const n=Math.ceil((tip-base)/96),segment=(tip-base)/n;
    const long=mul(dir,.51*segment);
    for(let j=0;j<n;j++){
      const p=add(start,mul(dir,base+(j+.5)*segment));
      splats.add(p,long,mul(side,r*4.4),mul(depth,r*4.4),halo,.23*strength);
      splats.add(p,long,mul(side,r),mul(depth,r),core,.97*strength);
    }
    puff(start,5*r,5*r,core,.93*strength);
    puff(start,21*r,18*r,halo,.44*strength);
  }

  // One indexed octagonal shell serves everything from rounded towers to
  // long chamfered spans. The top and bottom caps also keep flybys solid.
  const CITY_VS=`#version 300 es
layout(location=0) in vec4 position;
layout(location=1) in vec4 shape;
layout(location=2) in vec4 style;
uniform mat4 vp;
uniform vec3 origin, up, right, toward;
uniform float radius;
out vec2 uv;
out vec3 ray;
out vec3 normal;
out vec2 elevation;
flat out vec3 finish;
const vec2 corner[8]=vec2[8](vec2(1,-1),vec2(1,1),vec2(1,1),vec2(-1,1),
  vec2(-1,1),vec2(-1,-1),vec2(-1,-1),vec2(1,-1));
vec2 outline(int i){
  return corner[i]*((i&2)==0?vec2(1,shape.w):vec2(shape.w,1));
}
vec2 rotate(vec2 p){return mat2(style.x,style.y,-style.y,style.x)*p;}
void main(){
  int id=gl_VertexID,face=id<32?id/4:id%8;
  vec2 p0=outline(face),p1=outline((face+1)%8);
  float level=id>=32?float(id/40):float(id%4/2);
  float t=id>=32?0.:float(id&1);
  vec2 local=mix(p0,p1,t);
  vec2 v=shape.xy*local;
  vec2 foot=position.xy+rotate(v*mix(1.,shape.z,level));
  float h=mix(position.z,position.w,level);
  float height=position.w-position.z;
  vec2 edge=(p1-p0)*shape.xy;
  vec2 n=normalize(vec2(edge.y,-edge.x));
  n=normalize(mix(n,normalize(local/shape.xy),.79*(1.-smoothstep(.42,.74,shape.w))));
  float drop=dot(foot,foot)/max(1.,2.*radius);
  ray=origin+right*foot.x+toward*foot.y+up*(h-drop);
  vec2 dir=rotate(n);
  normal=right*dir.x+toward*dir.y+up*dot(n,v)*(1.-shape.z)/height;
  uv=vec2(t*length(edge),level*height);
  elevation=vec2(h,level);
  finish=vec3(style.zw,0.);
  if(id>=32){
    normal=up*(2.*level-1.);
    uv=v;
    finish.z=2.*level-1.;
  }
  gl_Position=vp*vec4(ray,1.);
  gl_Position.z-=gl_Position.w*3.58e-7;
}`;
  const CITY_FS=`#version 300 es
precision highp float;
in vec2 uv;
in vec3 ray;
in vec3 normal;
in vec2 elevation;
flat in vec3 finish;
uniform vec3 up, sun, lamp, metal;
uniform vec4 bolt;
uniform float cameraFade, machine, time;
out vec4 color;
${WAR_LIGHT}
float hash(vec2 p){
  vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));
  v+=dot(v,v.yxz+33.33);
  return fract((v.x+v.y)*v.z);
}
// Analytic footprint filtering keeps lit bands and window rows stable
// when an entire apartment or a whole block shrinks below a pixel.
float stripe(float coord,float width,float pixel){
  float d=abs(fract(coord)-.5);
  float line=1.-smoothstep(width-.5*pixel,width+.5*pixel,d);
  return mix(line,2.*width,smoothstep(.35,1.,pixel));
}
void main(){
  float seed=finish.y,kind=finish.x,cap=finish.z;
  float altitude=elevation.x,level=elevation.y,range=length(ray);
  vec3 dir=ray/range,n=normalize(normal);
  float glare=max(0.,dot(dir,sun));
  vec3 reflected=reflect(dir,n);
  float horizon=dot(reflected,up);
  float spec=max(0.,dot(reflected,sun));
  float light=max(0.,dot(sun,n));
  float occlusion=.32+.68*smoothstep(4.,235.,altitude);
  float air=.7+.3*smoothstep(.01,.44,level);
  float fresnel=pow(1.-abs(clamp(dot(n,dir),-1.,1.)),3.);
  vec3 copper=vec3(1.,.48,.21);
  vec3 dusk=mix(vec3(.22,.32,.50),vec3(.11,.36,.31),machine);
  vec3 glass=mix(vec3(.025,.042,.071),dusk,.33+.53*smoothstep(-.12,.57,horizon));
  glass+=copper*(.12*pow(spec,3.)+.8*pow(spec,36.)+3.4*pow(spec,240.));
  vec3 alloy=mix(vec3(.042,.064,.105),metal*(.28+.41*seed),.58);
  alloy*=vec3(.54,.65,.91)+copper*light*2.2;
  vec3 lampColor=mix(vec3(1.,.51,.21),vec3(.26,.67,1.),smoothstep(.36,.69,seed));
  lampColor=mix(lampColor,lamp,.21+.6*machine);
  vec3 accent=mix(vec3(.14,.69,1.),vec3(1.,.26,.07),step(.57,seed));
  accent=mix(accent,lamp,.14+.83*machine);

  vec2 metric=max(fwidth(uv),vec2(.005));
  vec2 unit=mix(vec2(2.3,3.6),vec2(3.8,5.1),seed);
  vec2 cell=uv/unit,pixel=metric/unit;
  float px=max(pixel.x,pixel.y);
  float w=stripe(cell.x,.37,pixel.x)*stripe(cell.y,.19,pixel.y);
  float strips=stripe(cell.y/8.,.044,pixel.y/8.);
  float ribs=stripe(cell.x/4.+.5,.034,pixel.x/4.);
  float wing=hash(floor(cell/vec2(4.,6.))+seed*31.);
  float rooms=hash(floor(cell)+seed*197.);
  float floorLight=hash(vec2(floor(cell.y),seed*7.));
  float apartment=smoothstep(.41,.85,rooms*.34+wing*.45+.33*floorLight);
  apartment=mix(apartment,.04+.41*wing,smoothstep(.4,1.15,px));
  apartment=mix(apartment,.24,smoothstep(1.3,3.,px));
  vec3 finishCol=mix(alloy,glass,(.16+.63*w+.11*wing)*(1.-.62*ribs));
  vec3 bulbs=lampColor*w*apartment*(.65+seed*1.4)*(1.-ribs);
  if(kind==1.){
    // Service panels, maintenance hatches and glowing ducts.
    float vent=stripe(cell.x/2.,.31,pixel.x/2.)*stripe(cell.y*2.,.21,pixel.y*2.);
    finishCol=mix(alloy,glass,.11+.15*wing+.09*vent);
    bulbs*=.46;
    bulbs+=accent*.26*strips*smoothstep(.63,.92,wing);
  }
  finishCol*=1.-.56*strips-.26*ribs;
  finishCol+=glass*(.096+fresnel*.33);
  if(kind==2.) {
    bulbs=accent*(.34+1.86*smoothstep(.45,.57,level))*(1.-.46*ribs);
    finishCol*=.5;
  } else if(kind==3.) {
    bulbs=vec3(2.,.052,.018)*smoothstep(.9,.95,level);
  } else if(kind==4.) {
    float train=stripe((uv.x+time*121.)/376.,.16,metric.x/376.);
    bulbs=accent*(.15+.93*strips)+lampColor*w*(.71+1.21*train);
  }
  if(abs(cap)>.5){
    float panel=hash(floor(uv/9.)+seed);
    float tracks=stripe(uv.x/9.,.035,metric.x/9.)+stripe(uv.y/9.,.035,metric.y/9.);
    finishCol=(alloy+glass*.37)*(.44+panel*.47-.21*tracks);
    bulbs=lampColor*tracks*.28*smoothstep(.79,.92,panel);
    if(kind==4.){
      float rail=stripe(uv.y/12.,.047,metric.y/12.);
      float train=stripe((uv.x+time*113.)/205.,.11,metric.x/205.);
      bulbs=accent*rail*(.47+train*2.4);
      finishCol*=.62;
    }
  }
  vec3 lit=finishCol*air*occlusion+bulbs;
  if(plumes[0].w+plumes[1].w+plumes[4].w>0.)lit+=siegeLight(ray,n);
  if(bolt.w>0.) {
    vec3 fromCloud=normalize(bolt.xyz-ray);
    float specular=pow(max(0.,dot(reflected,fromCloud)),24.);
    lit+=vec3(.38,.6,1.)*bolt.w*(.04+.33*max(0.,dot(n,fromCloud))+specular*.83)*occlusion;
  }
  // Blue shadows in the canyons, warm sun through the distant towers.
  float low=1.-smoothstep(18.,315.,altitude);
  float haze=1.-exp(-range*(.00035+.00028*low));
  vec3 fog=mix(dusk*.57,vec3(.84,.42,.29),pow(glare,9.));
  fog+=vec3(1.,.55,.23)*pow(glare,62.)*1.13;
  fog=mix(fog,vec3(.154,.19,.33),low*.31);
  color=vec4(mix(lit,fog,haze),cameraFade);
}`;

  function createDistrictRenderer(gl) {
    const p=buildProgram(gl,CITY_VS,CITY_FS),u={};
    u.plumes=gl.getUniformLocation(p,"plumes[0]");
    for(const key of ['vp','origin','up','right','toward','sun','radius','machine','lamp','metal','cameraFade','time','bolt'])
      u[key]=gl.getUniformLocation(p,key);
    const vao=gl.createVertexArray(),v=gl.createBuffer(),e=gl.createBuffer();
    const indices=[];
    for(let i=0;i<8;i++){
      const k=4*i;
      indices.push(k,k+1,k+2,k+2,k+1,k+3);
      if(i>0&&i<7)indices.push(32,33+i,32+i,40,40+i,41+i);
    }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,e);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint8Array(indices),gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER,v);
    for(let i=0;i<3;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,4,gl.FLOAT,false,48,i*16);
      gl.vertexAttribDivisor(i,1);
    }
    let world=null;
    function draw(s,bay,vp,relative,alt,time,splats,eye,bolt,hotspots) {
      const origin=sub(mul(bay.up,s.R),relative);
      const fade=(1-ramp(4900,8800,alt))*(1-ramp(6200,12400,len(origin)));
      if(fade<=0)return;
      const city=district(s,bay);
      gl.bindVertexArray(vao);
      if(world!==s){
        gl.bindBuffer(gl.ARRAY_BUFFER,v);
        gl.bufferData(gl.ARRAY_BUFFER,city.data,gl.STATIC_DRAW);
        world=s;
      }
      gl.useProgram(p);
      gl.uniformMatrix4fv(u.vp,false,vp);
      gl.uniform3fv(u.origin,origin);
      gl.uniform3fv(u.up,bay.up);
      gl.uniform3fv(u.right,bay.right);
      gl.uniform3fv(u.toward,bay.toward);
      gl.uniform3fv(u.sun,s.sunDir);
      gl.uniform1f(u.radius,s.R);
      gl.uniform1f(u.machine,bay.material===5?1:0);
      gl.uniform3fv(u.lamp,s.def.light);
      gl.uniform3fv(u.metal,s.def.arch.col);
      gl.uniform1f(u.cameraFade,fade);
      gl.uniform1f(u.time,time);
      gl.uniform4fv(u.bolt,bolt);
      gl.uniform4fv(u.plumes,hotspots);
      gl.drawElementsInstanced(gl.TRIANGLES,indices.length,gl.UNSIGNED_BYTE,0,city.data.length/12);
      if(!splats||alt>3400)return;
      const base=add(eye,origin),alpha=fade*(1-ramp(1400,3400,alt));
      const at=(x,y,z)=>add(base,add(mul(bay.up,z-(x*x+y*y)/(2*s.R)),add(mul(bay.right,x),mul(bay.toward,y))));
      const glow=(pos,w,h,d,col,k)=>splats.add(pos,mul(bay.right,w),mul(bay.up,h),mul(bay.toward,d),col,k*alpha);
      for(const [x,y,z,seed] of city.lights){
        const pos=at(x,y,z+2),pulse=.17+.8*ramp(.54,1,Math.cos(4*time+25*seed));
        glow(pos,2,2,2,[6,.026,.012],pulse);
        glow(pos,10,6,8,[3,.015,.004],.26*pulse);
      }
      // Cross-town traffic runs on stacked air lanes, behind the main ship.
      for(let lane=0;lane<12;lane++) {
        const sign=lane%2?1:-1;
        const z=[134,147,225,256,93,112][lane%6];
        const y=(lane<8?256+lane*156:-214-(lane-8)*201);
        const col=sign>0?[2.4,.23,.076]:[.56,1.55,3.8];
        for(let i=0;i<15;i++) {
          const x=sign*((i*93+57*Math.sin(i*77+lane*13)+time*(71+lane*2)+2200)%1480-740);
          const pos=at(x,y+.23*x,z+9*Math.sin(lane+x*.003));
          const fade=ramp(67,225,len(sub(pos,eye)));
          glow(pos,2.65,.76,.81,col,.86*fade);
          glow(add(pos,mul(bay.right,-sign*5)),6,.52,.62,col,.29*fade);
        }
      }
    }
    return {draw,dispose(){
      gl.deleteProgram(p);gl.deleteVertexArray(vao);gl.deleteBuffer(v);gl.deleteBuffer(e);
    }};
  }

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
uniform float flash;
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
  color=vec4(col+flash*vec3(.038,.088,.17)*(.51+leaves),abs(tip.w));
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
    const plantFlash=gl.getUniformLocation(plant,"flash");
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
    let skyline=null;
    const cities=new Float32Array(16*4), vegetation=groves();
    const hotspots=new Float32Array(5*4);
    function draw(splats,state) {
      const {system:s,center,eye,vp,forward,time,quality,flash=0,lightning}=state;
      if(!s||s.biome.gas)return;
      const relative=sub(eye,center), alt=len(relative)-s.R;
      if (alt>=21500||alt<=0) return;
      const up=norm(relative), [east,north]=U.tangent(up), bay=coast(s);
      const light=lightning?.position?sub(lightning.position,eye):add(mul(forward,4000),mul(up,3200));
      const strike=lightning?.ground?sub(lightning.ground,eye):sub(mul(forward,4000),mul(up,alt));
      const bolt=[...light,flash];
      siege(splats,state,bay,relative,alt,hotspots);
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
        gl.uniform4fv(u.bolt,bolt);
        gl.uniform4fv(u.plumes,hotspots);
        gl.uniform3fv(u.strike,strike);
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
        if(bay.material>=4&&alt<8800) {
          if(!skyline)skyline=createDistrictRenderer(gl);
          skyline.draw(s,bay,vp,relative,alt,time,splats,eye,bolt,hotspots);
        }
        const plants=vegetation(instances,splats,s,center,eye,forward,up,alt,quality);
        if (plants) {
          gl.useProgram(plant);
          gl.uniformMatrix4fv(plantVP,false,vp);
          gl.uniform3fv(plantUp,up);
          gl.uniform1f(plantFlash,flash);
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
      if(skyline)skyline.dispose();
      gl.deleteTexture(texture);gl.deleteProgram(program);
    }
    return {draw,dispose};
  }

  return {create,height,landing:s=>coast(s).up.slice(),batteries:s=>batteries(s,coast(s))};
})();
